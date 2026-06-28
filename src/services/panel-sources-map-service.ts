const STORAGE_KEY = 'wm-panel-sources-map';
const CHANGE_EVENT = 'panel-sources-map-changed';

type PanelSourcesMap = Record<string, string[]>;

function readStorage(): PanelSourcesMap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PanelSourcesMap) : {};
  } catch {
    return {};
  }
}

function writeStorage(map: PanelSourcesMap): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function getPanelSources(panelId: string): string[] {
  return readStorage()[panelId] ?? [];
}

export function hasPanelSourcesOverride(panelId: string): boolean {
  return panelId in readStorage();
}

export function setPanelSources(panelId: string, sources: string[]): void {
  const map = readStorage();
  if (sources.length === 0) {
    delete map[panelId];
  } else {
    map[panelId] = sources;
  }
  writeStorage(map);
}

export function resetPanelSources(panelId: string): void {
  const map = readStorage();
  delete map[panelId];
  writeStorage(map);
}

export function getAllPanelSourcesOverrides(): PanelSourcesMap {
  return readStorage();
}

export function subscribePanelSourcesChange(callback: () => void): () => void {
  const handler = () => callback();
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}
