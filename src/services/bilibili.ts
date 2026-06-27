import { toApiUrl } from '@/services/runtime';

export interface BilibiliLiveInfo {
  isLive: boolean;
  title: string;
  hlsUrl: string | null;
}

const cache = new Map<string, { info: BilibiliLiveInfo; expires: number }>();
const CACHE_TTL = 5 * 60 * 1000;

export async function fetchBilibiliLive(roomId: string): Promise<BilibiliLiveInfo> {
  const cached = cache.get(roomId);
  if (cached && cached.expires > Date.now()) return cached.info;

  try {
    const res = await fetch(toApiUrl(`/api/bilibili/live?room_id=${encodeURIComponent(roomId)}`));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const info: BilibiliLiveInfo = {
      isLive: data.isLive ?? false,
      title: data.title ?? '',
      hlsUrl: data.hlsUrl ?? null,
    };
    cache.set(roomId, { info, expires: Date.now() + CACHE_TTL });
    return info;
  } catch (error) {
    console.warn(`[Bilibili] Failed to fetch live info for room ${roomId}:`, error);
    return { isLive: false, title: '', hlsUrl: null };
  }
}
