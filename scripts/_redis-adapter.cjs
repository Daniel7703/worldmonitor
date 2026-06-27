/**
 * Cloud-agnostic Redis adapter for WorldMonitor relay services.
 *
 * Three modes (auto-detected from environment variables):
 *
 * 1. Upstash REST  — UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (HTTPS)
 * 2. Standard Redis — REDIS_URL (redis://host:port or rediss://host:port)
 * 3. In-memory      — fallback when neither is configured (local testing only)
 *
 * Exports the same function signatures used by ais-relay.cjs:
 *   get(key), set(key, value, ttl), expire(key, ttl), del(key),
 *   mget(keys), lpush(key, value), setNx(key, value, ttl)
 *
 * Usage:
 *   const redis = require('./_redis-adapter.cjs');
 *   await redis.set('key', { data: 1 }, 300);
 *   const val = await redis.get('key');
 */

const https = require('https');
const net = require('net');
const { URL } = require('url');

const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL || '';
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REDIS_URL = process.env.REDIS_URL || '';

const MODE = UPSTASH_URL && UPSTASH_TOKEN && UPSTASH_URL.startsWith('https://')
  ? 'upstash'
  : REDIS_URL
    ? 'redis'
    : 'memory';

const _mem = new Map();
const _memTtl = new Map();

function _memCleanup(key) {
  const ttl = _memTtl.get(key);
  if (ttl && Date.now() > ttl) { _mem.delete(key); _memTtl.delete(key); return true; }
  return false;
}

function _memGet(key) {
  if (_memCleanup(key)) return null;
  return _mem.has(key) ? _mem.get(key) : null;
}

function _memSet(key, value, ttlSeconds) {
  _mem.set(key, value);
  if (ttlSeconds > 0) _memTtl.set(key, Date.now() + ttlSeconds * 1000);
  else _memTtl.delete(key);
  return true;
}

function _upstashRequest(path, body) {
  return new Promise((resolve) => {
    const url = new URL(path, UPSTASH_URL);
    const req = https.request(url, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${UPSTASH_TOKEN}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      timeout: 5000,
    }, (resp) => {
      if (resp.statusCode < 200 || resp.statusCode >= 300) { resp.resume(); return resolve(null); }
      let data = '';
      resp.on('data', (chunk) => { data += chunk; });
      resp.on('end', () => { try { resolve(JSON.parse(data)); } catch { resolve(null); } });
    });
    req.on('error', () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.end(body);
  });
}

function _encodeResp(arr) {
  return '*' + arr.length + '\r\n' + arr.map(v =>
    '$' + Buffer.byteLength(String(v)) + '\r\n' + v + '\r\n'
  ).join('');
}

function _parseResp(buf) {
  if (!buf || buf.length === 0) return { value: null, rest: buf };
  const type = buf[0];
  if (type === 43) { const i = buf.indexOf('\r\n', 2); return { value: buf.slice(1, i).toString(), rest: buf.slice(i + 2) }; }
  if (type === 45) { const i = buf.indexOf('\r\n', 2); return { value: { error: buf.slice(1, i).toString() }, rest: buf.slice(i + 2) }; }
  if (type === 58) { const i = buf.indexOf('\r\n', 2); return { value: parseInt(buf.slice(1, i).toString(), 10), rest: buf.slice(i + 2) }; }
  if (type === 36) {
    const i = buf.indexOf('\r\n', 2);
    const len = parseInt(buf.slice(1, i).toString(), 10);
    if (len < 0) return { value: null, rest: buf.slice(i + 2) };
    const s = i + 2; const e = s + len;
    if (buf.length < e + 2) return { value: null, rest: buf };
    return { value: buf.slice(s, e).toString(), rest: buf.slice(e + 2) };
  }
  if (type === 42) {
    const i = buf.indexOf('\r\n', 2);
    const count = parseInt(buf.slice(1, i).toString(), 10);
    if (count < 0) return { value: null, rest: buf.slice(i + 2) };
    let rest = buf.slice(i + 2);
    const arr = [];
    for (let i2 = 0; i2 < count; i2++) {
      const r = _parseResp(rest);
      arr.push(r.value);
      rest = r.rest;
      if (!rest || rest.length === 0) break;
    }
    return { value: arr, rest };
  }
  return { value: null, rest: buf };
}

let _redisSock = null;

function _redisConnect() {
  return new Promise((resolve, reject) => {
    const u = new URL(REDIS_URL);
    const sock = net.createConnection({ host: u.hostname, port: parseInt(u.port || '6379', 10) }, () => {
      const pass = u.password;
      if (pass) {
        _redisSendRaw(sock, ['AUTH', pass]).then(() => resolve(sock)).catch(reject);
      } else { resolve(sock); }
    });
    sock.setNoDelay(true);
    sock.setTimeout(10000);
    sock.on('error', (e) => { _redisSock = null; reject(e); });
    sock.on('close', () => { _redisSock = null; });
    sock.on('timeout', () => { sock.destroy(); _redisSock = null; reject(new Error('Redis timeout')); });
  });
}

function _redisSendRaw(sock, cmd) {
  return new Promise((resolve, reject) => {
    const encoded = _encodeResp(cmd.map(String));
    let buf = Buffer.alloc(0);
    const handler = (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      const { value, rest } = _parseResp(buf);
      if (value !== null || rest.length === buf.length) {
        sock.off('data', handler);
        if (value && value.error) reject(new Error(value.error));
        else resolve(value);
      }
    };
    sock.on('data', handler);
    sock.write(encoded);
    setTimeout(() => { sock.off('data', handler); reject(new Error('Redis cmd timeout')); }, 5000);
  });
}

async function _redisCmd(cmd) {
  if (!_redisSock) _redisSock = await _redisConnect();
  return _redisSendRaw(_redisSock, cmd);
}

async function get(key) {
  if (MODE === 'memory') return _memGet(key);
  if (MODE === 'upstash') {
    const r = await _upstashRequest(`/get/${encodeURIComponent(key)}`);
    if (!r?.result) return null;
    try { return JSON.parse(r.result); } catch { return r.result; }
  }
  const r = await _redisCmd(['GET', key]);
  if (!r) return null;
  try { return JSON.parse(r); } catch { return r; }
}

async function set(key, value, ttlSeconds) {
  if (MODE === 'memory') return _memSet(key, value, ttlSeconds);
  if (MODE === 'upstash') {
    const r = await _upstashRequest('/', JSON.stringify(['SET', key, JSON.stringify(value), 'EX', String(ttlSeconds)]));
    return r?.result === 'OK';
  }
  await _redisCmd(['SET', key, JSON.stringify(value), 'EX', String(ttlSeconds)]);
  return true;
}

async function expire(key, ttlSeconds) {
  if (MODE === 'memory') { if (!_mem.has(key)) return false; _memTtl.set(key, Date.now() + ttlSeconds * 1000); return true; }
  if (MODE === 'upstash') { const r = await _upstashRequest('/', JSON.stringify(['EXPIRE', key, String(ttlSeconds)])); return r?.result === 1; }
  return (await _redisCmd(['EXPIRE', key, String(ttlSeconds)])) === 1;
}

async function del(key) {
  if (MODE === 'memory') { _mem.delete(key); _memTtl.delete(key); return true; }
  if (MODE === 'upstash') { const r = await _upstashRequest('/', JSON.stringify(['DEL', key])); return r?.result >= 1; }
  return (await _redisCmd(['DEL', key])) >= 1;
}

async function mget(keys) {
  if (!keys || keys.length === 0) return [];
  if (MODE === 'memory') return keys.map(k => _memGet(k));
  if (MODE === 'upstash') {
    const r = await _upstashRequest('/pipeline', JSON.stringify(keys.flatMap(k => ['GET', k])));
    if (!Array.isArray(r)) return [];
    return r.map(i => { const v = i?.result; if (!v) return null; try { return JSON.parse(v); } catch { return v; } });
  }
  const r = await _redisCmd(['MGET', ...keys]);
  return (r || []).map(v => { if (!v) return null; try { return JSON.parse(v); } catch { return v; } });
}

async function lpush(key, value) {
  if (MODE === 'memory') { if (!_mem.has(key)) _mem.set(key, []); const a = _mem.get(key); if (Array.isArray(a)) a.unshift(value); return true; }
  if (MODE === 'upstash') { const r = await _upstashRequest('/', JSON.stringify(['LPUSH', key, JSON.stringify(value)])); return r?.result >= 1; }
  await _redisCmd(['LPUSH', key, JSON.stringify(value)]);
  return true;
}

async function setNx(key, value, ttlSeconds) {
  if (MODE === 'memory') { if (_memGet(key) !== null) return null; _memSet(key, value, ttlSeconds); return 'OK'; }
  if (MODE === 'upstash') { const r = await _upstashRequest('/', JSON.stringify(['SET', key, JSON.stringify(value), 'NX', 'EX', String(ttlSeconds)])); return r?.result ?? null; }
  return _redisCmd(['SET', key, JSON.stringify(value), 'NX', 'EX', String(ttlSeconds)]);
}

module.exports = { MODE, get, set, expire, del, mget, lpush, setNx, UPSTASH_ENABLED: MODE === 'upstash' };
