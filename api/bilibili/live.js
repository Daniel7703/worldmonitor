// Bilibili Live Stream Detection API
// Calls Bilibili's public API to check if a room is live and get the HLS stream URL.
// The HLS URL is then proxied through /api/hls-proxy for CORS-safe playback in the browser.

import { getCorsHeaders, isDisallowedOrigin } from '../_cors.js';
import { jsonResponse } from '../_json-response.js';

export const config = { runtime: 'edge' };

const BILIBILI_HEADERS = Object.freeze({
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'application/json, text/plain, */*',
  'Referer': 'https://live.bilibili.com/',
  'Origin': 'https://live.bilibili.com',
});

const CACHE_TTL = 120;

function extractHlsUrl(data) {
  const playurl = data?.data?.playurl_info?.playurl;
  if (!playurl?.stream) return null;

  for (const stream of playurl.stream) {
    if (stream.protocol_name !== 'http_hls') continue;
    for (const fmt of stream.format ?? []) {
      for (const codec of fmt.codec ?? []) {
        const urlInfo = codec.url_info?.[0];
        if (urlInfo?.host && codec.base_url) {
          return urlInfo.host + codec.base_url + (urlInfo.extra ?? '');
        }
      }
    }
  }
  return null;
}

export default async function handler(request) {
  const cors = getCorsHeaders(request);
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (isDisallowedOrigin(request)) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, cors);
  }

  const url = new URL(request.url);
  const roomId = url.searchParams.get('room_id');
  if (!roomId) {
    return jsonResponse({ error: 'Missing room_id parameter' }, 400, cors);
  }

  try {
    const infoRes = await fetch(
      `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${encodeURIComponent(roomId)}`,
      { headers: BILIBILI_HEADERS },
    );

    if (!infoRes.ok) {
      return jsonResponse({ error: `Bilibili API returned ${infoRes.status}` }, 502, cors);
    }

    const infoData = await infoRes.json();
    if (infoData.code !== 0) {
      return jsonResponse({ error: infoData.message || 'Bilibili API error' }, 502, cors);
    }

    const { live_status, title, uname } = infoData.data;
    const isLive = live_status === 1;

    if (!isLive) {
      return jsonResponse({
        isLive: false,
        title: title ?? '',
        uname: uname ?? '',
        hlsUrl: null,
      }, 200, {
        ...cors,
        'Content-Type': 'application/json',
        'Cache-Control': `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`,
      });
    }

    const playRes = await fetch(
      `https://api.live.bilibili.com/xlive/web-room/v2/index/getRoomPlayInfo?room_id=${encodeURIComponent(roomId)}&protocol=0,1&format=0,1,2&codec=0,1&qn=0&platform=web`,
      { headers: BILIBILI_HEADERS },
    );

    let hlsUrl = null;
    if (playRes.ok) {
      const playData = await playRes.json();
      hlsUrl = extractHlsUrl(playData);
    }

    return jsonResponse({
      isLive: true,
      title: title ?? '',
      uname: uname ?? '',
      hlsUrl,
    }, 200, {
      ...cors,
      'Content-Type': 'application/json',
      'Cache-Control': `public, max-age=${CACHE_TTL}, s-maxage=${CACHE_TTL}`,
    });
  } catch (error) {
    console.error('[Bilibili Live] Error:', roomId, error.message);
    return jsonResponse({
      error: 'Failed to fetch Bilibili live info',
      isLive: false,
      hlsUrl: null,
    }, 502, cors);
  }
}
