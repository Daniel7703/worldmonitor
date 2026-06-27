// HLS Proxy: fetches HLS manifests and segments from upstream servers,
// adds CORS headers, and rewrites relative segment URLs in manifests to
// route through this proxy. Enables playback of HTTP/non-CORS HLS streams
// from HTTPS pages.
//
// Two modes:
//   1. Manifest (.m3u8): rewrite segment URLs to /api/hls-proxy?url=... and return with CORS
//   2. Segment (.ts/.aac/.mp4): pass through binary data with CORS headers

import { getCorsHeaders, isDisallowedOrigin } from './_cors.js';
import { jsonResponse } from './_json-response.js';
import { captureSilentError } from './_sentry-edge.js';

export const config = { runtime: 'edge' };

const FETCH_HEADERS = Object.freeze({
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': '*/*',
});

const MANIFEST_TIMEOUT_MS = 12_000;
const SEGMENT_TIMEOUT_MS = 20_000;

function isManifestUrl(url) {
  return /\.m3u8?(\?|#|$)/i.test(url);
}

function isManifestContentType(contentType) {
  if (!contentType) return false;
  const ct = contentType.toLowerCase();
  return ct.includes('mpegurl') || ct.includes('vnd.apple.mpegurl') || ct.includes('x-mpegurl');
}

// Rewrite relative segment URLs in a manifest to absolute proxy URLs.
// Lines that don't start with '#' are segment or sub-playlist URLs.
function rewriteManifest(content, originalUrl) {
  let basePath;
  try {
    const parsed = new URL(originalUrl);
    const href = parsed.href;
    basePath = href.substring(0, href.lastIndexOf('/') + 1);
  } catch {
    return content;
  }

  return content.split('\n').map(line => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;

    let absoluteUrl;
    if (/^https?:\/\//i.test(trimmed)) {
      absoluteUrl = trimmed;
    } else {
      try {
        absoluteUrl = new URL(trimmed, basePath).href;
      } catch {
        return line;
      }
    }

    return `/api/hls-proxy?url=${encodeURIComponent(absoluteUrl)}`;
  }).join('\n');
}

async function fetchWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers: FETCH_HEADERS, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timeout);
  }
}

export default async function handler(req, ctx) {
  const corsHeaders = getCorsHeaders(req, 'GET, OPTIONS');

  if (isDisallowedOrigin(req)) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, corsHeaders);
  }

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders);
  }

  const requestUrl = new URL(req.url);
  const targetUrl = requestUrl.searchParams.get('url');

  if (!targetUrl) {
    return jsonResponse({ error: 'Missing url parameter' }, 400, corsHeaders);
  }

  if (!/^https?:\/\//i.test(targetUrl)) {
    return jsonResponse({ error: 'Only http(s) URLs are allowed' }, 400, corsHeaders);
  }

  try {
    new URL(targetUrl);
  } catch {
    return jsonResponse({ error: 'Invalid url parameter' }, 400, corsHeaders);
  }

  const isManifest = isManifestUrl(targetUrl);
  const timeoutMs = isManifest ? MANIFEST_TIMEOUT_MS : SEGMENT_TIMEOUT_MS;

  try {
    const response = await fetchWithTimeout(targetUrl, timeoutMs);

    if (!response.ok) {
      return jsonResponse({ error: `Upstream returned ${response.status}` }, response.status === 0 ? 502 : response.status, corsHeaders);
    }

    const contentType = response.headers.get('content-type') || '';
    const isM3u8 = isManifest || isManifestContentType(contentType);

    if (isM3u8) {
      const text = await response.text();
      const rewritten = rewriteManifest(text, targetUrl);
      return new Response(rewritten, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Cache-Control': 'public, max-age=3, s-maxage=3, stale-while-revalidate=5',
        },
      });
    }

    // Binary segment: pass through with CORS headers
    const body = await response.arrayBuffer();
    const segType = contentType || 'video/mp2t';
    return new Response(body, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': segType,
        'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    const isTimeout = error.name === 'AbortError';
    if (!isTimeout) {
      captureSilentError(error, { tags: { route: 'api/hls-proxy', step: 'fetch', url: targetUrl }, ctx });
    }
    console.error('[HLS Proxy] Error:', targetUrl, error.message);
    return jsonResponse({
      error: isTimeout ? 'Upstream timeout' : 'Failed to fetch stream',
      url: targetUrl,
    }, isTimeout ? 504 : 502, corsHeaders);
  }
}
