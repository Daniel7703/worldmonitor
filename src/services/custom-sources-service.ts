import type { CustomSource, CustomSourceInput } from '@/types/custom-source';
import type { Feed } from '@/types';

const STORAGE_KEY = 'wm-custom-sources';
const CHANGE_EVENT = 'custom-sources-changed';

function readStorage(): CustomSource[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CustomSource[]) : [];
  } catch {
    return [];
  }
}

function writeStorage(sources: CustomSource[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sources));
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function getCustomSources(): CustomSource[] {
  return readStorage();
}

export function getEnabledCustomSources(): CustomSource[] {
  return readStorage().filter((s) => s.enabled);
}

export function addCustomSource(input: CustomSourceInput): CustomSource {
  const sources = readStorage();
  const source: CustomSource = {
    id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: input.name.trim(),
    url: input.url.trim(),
    type: input.type || 'custom',
    region: input.region,
    lang: input.lang,
    enabled: true,
    createdAt: Date.now(),
  };
  sources.push(source);
  writeStorage(sources);
  return source;
}

export function updateCustomSource(id: string, updates: Partial<CustomSourceInput>): void {
  const sources = readStorage();
  const idx = sources.findIndex((s) => s.id === id);
  if (idx >= 0) {
    const existing = sources[idx];
    if (existing) {
      sources[idx] = { ...existing, ...updates };
      writeStorage(sources);
    }
  }
}

export function removeCustomSource(id: string): void {
  const sources = readStorage().filter((s) => s.id !== id);
  writeStorage(sources);
}

export function setCustomSourceEnabled(id: string, enabled: boolean): void {
  const sources = readStorage();
  const idx = sources.findIndex((s) => s.id === id);
  if (idx >= 0) {
    const existing = sources[idx];
    if (existing) {
      sources[idx] = { ...existing, enabled };
      writeStorage(sources);
    }
  }
}

export function getCustomSourceNames(): string[] {
  return readStorage().map((s) => s.name);
}

export function getCustomSourcesAsFeeds(): Feed[] {
  return getEnabledCustomSources().map((s) => ({
    name: s.name,
    url: s.url,
    type: s.type,
    region: s.region,
    lang: s.lang,
  }));
}

export function subscribeCustomSourcesChange(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(CHANGE_EVENT, handler);
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) handler();
  });
  return () => {
    window.removeEventListener(CHANGE_EVENT, handler);
  };
}
