import type { Feed } from '@/types';

const STORAGE_KEY = 'wm-source-overrides';
const CHANGE_EVENT = 'source-overrides-changed';

type OverrideMap = Record<string, { url: string }>;

function readStorage(): OverrideMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as OverrideMap) : {};
  } catch {
    return {};
  }
}

function writeStorage(overrides: OverrideMap): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function getSourceOverride(name: string): { url: string } | undefined {
  return readStorage()[name];
}

export function setSourceOverride(name: string, url: string): void {
  const overrides = readStorage();
  overrides[name] = { url };
  writeStorage(overrides);
}

export function removeSourceOverride(name: string): void {
  const overrides = readStorage();
  delete overrides[name];
  writeStorage(overrides);
}

export function getAllSourceOverrides(): OverrideMap {
  return readStorage();
}

export function applyFeedOverride(feed: Feed): Feed {
  const override = getSourceOverride(feed.name);
  if (override) {
    return { ...feed, url: override.url };
  }
  return feed;
}

export function applyFeedListOverrides(feeds: Feed[]): Feed[] {
  const overrides = readStorage();
  if (Object.keys(overrides).length === 0) return feeds;
  return feeds.map((f) => {
    const ov = overrides[f.name];
    return ov ? { ...f, url: ov.url } : f;
  });
}

export function subscribeSourceOverridesChange(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}
