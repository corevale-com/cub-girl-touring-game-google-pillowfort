import { SaveData } from './types';

const SAVE_KEY = 'paws_on_the_path_save_v1';

const DEFAULT_SAVE: SaveData = {
  schemaVersion: 1,
  highScore: 0,
  bestDistanceKm: 0,
  muted: false,
};

const memoryFallback = new Map<string, string>();

function readLocalFallback(): SaveData | null {
  try {
    const raw = window.localStorage?.getItem(SAVE_KEY) ?? memoryFallback.get(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as SaveData;
  } catch {
    const raw = memoryFallback.get(SAVE_KEY);
    return raw ? (JSON.parse(raw) as SaveData) : null;
  }
}

function writeLocalFallback(data: SaveData): void {
  const serialized = JSON.stringify(data);
  memoryFallback.set(SAVE_KEY, serialized);
  try {
    window.localStorage?.setItem(SAVE_KEY, serialized);
  } catch {
    // Sandboxed iframe — keep in memory fallback
  }
}

function hydrateSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SAVE };
  }
  const obj = raw as Partial<SaveData>;
  return {
    schemaVersion: 1,
    highScore: Number.isFinite(obj.highScore) ? Math.max(0, Number(obj.highScore)) : 0,
    bestDistanceKm: Number.isFinite(obj.bestDistanceKm) ? Math.max(0, Number(obj.bestDistanceKm)) : 0,
    muted: Boolean(obj.muted),
  };
}

export async function loadSaveData(): Promise<SaveData> {
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      const result = await Promise.race([
        storage.get<SaveData>(SAVE_KEY),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 600)),
      ]);
      return hydrateSave(result);
    } catch {
      return { ...DEFAULT_SAVE };
    }
  }
  return hydrateSave(readLocalFallback());
}

export async function persistSaveData(data: SaveData): Promise<void> {
  const clean = hydrateSave(data);
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      await storage.set(SAVE_KEY, clean);
      return;
    } catch {
      // Fallback safely
    }
  }
  writeLocalFallback(clean);
}

export function registerAutoSave(getter: () => SaveData): () => void {
  const storage = window.pillowfort?.storage;
  if (storage?.onAutoSave) {
    return storage.onAutoSave(() => ({ [SAVE_KEY]: hydrateSave(getter()) }), {
      intervalMs: 12000,
    });
  }
  return () => {};
}

export function setTouchControls(active: boolean): void {
  if (!active) {
    window.pillowfort?.gamepad?.setControls(null);
    return;
  }
  window.pillowfort?.gamepad?.setControls({
    dpad: 'arrows',
    a: { label: 'ベル', key: 'Space' },
    b: { label: '強化', key: 'U' },
  });
}
