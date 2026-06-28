const STORAGE_KEY = 'wm-source-panel-map';
const CHANGE_EVENT = 'source-panel-map-changed';

type SourcePanelMap = Record<string, string>;

function readStorage(): SourcePanelMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SourcePanelMap) : {};
  } catch {
    return {};
  }
}

function writeStorage(map: SourcePanelMap): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function getSourcePanelOverride(sourceName: string): string | undefined {
  return readStorage()[sourceName];
}

export function setSourcePanelOverride(sourceName: string, panelId: string): void {
  const map = readStorage();
  map[sourceName] = panelId;
  writeStorage(map);
}

export function removeSourcePanelOverride(sourceName: string): void {
  const map = readStorage();
  delete map[sourceName];
  writeStorage(map);
}

export function getAllSourcePanelOverrides(): SourcePanelMap {
  return readStorage();
}

export function subscribeSourcePanelMapChange(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}
