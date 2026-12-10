export type GameScreen = 'title' | 'playing' | 'gameover';

export type WeatherType = 'clear' | 'rain' | 'fog';

export interface TireSpec {
  level: number;
  nameJa: string;
  nextNameJa: string;
  cost: number;
  wetGrip: number;
  puddleDrag: number;
  speedBonus: number;
  rimColor: number;
  tireColor: number;
}

export const TIRE_SPECS: TireSpec[] = [
  {
    level: 1,
    nameJa: 'ノーマルタイヤ',
    nextNameJa: 'レインタイヤ',
    cost: 0,
    wetGrip: 0.62,
    puddleDrag: 0.42,
    speedBonus: 1.0,
    rimColor: 0xd9d1bf,
    tireColor: 0x242428,
  },
  {
    level: 2,
    nameJa: 'レインタイヤ',
    nextNameJa: '全天候タイヤ',
    cost: 5,
    wetGrip: 0.86,
    puddleDrag: 0.18,
    speedBonus: 1.05,
    rimColor: 0x6ca9c9,
    tireColor: 0x1e252c,
  },
  {
    level: 3,
    nameJa: '全天候タイヤ',
    nextNameJa: '最大強化',
    cost: 12,
    wetGrip: 1.0,
    puddleDrag: 0.05,
    speedBonus: 1.13,
    rimColor: 0xe6b43c,
    tireColor: 0x29241e,
  },
];

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  speedKmh: number;
  heading: number;
  fuel: number;
  energy: number;
  tireLevel: number;
  acorns: number;
  totalAcorns: number;
  distanceKm: number;
  areaName: string;
}

export interface GameStateSnapshot {
  screen: GameScreen;
  score: number;
  highScore: number;
  lives: number;
  weather: WeatherType;
  paused: boolean;
  player: PlayerSnapshot;
  camera?: {
    yawOffset: number;
    pitchOffset: number;
    isDragging: boolean;
  };
  traffic?: {
    activeCount: number;
  };
}

export interface SaveData {
  schemaVersion: number;
  highScore: number;
  bestDistanceKm: number;
  muted: boolean;
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  setWeather(weather: WeatherType): void;
  warpToSpot(kind: 'onsen' | 'rest' | 'acorn' | 'hedgehog'): void;
  spawnOncomingCar(aheadMeters?: number, kindIndex?: number): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        onAutoSave(
          callback: (reason: string) => Record<string, unknown> | unknown | void,
          options?: { intervalMs?: number; key?: string },
        ): () => void;
      };
      gamepad?: {
        setControls(controls: Record<string, unknown> | null): void;
      };
    };
  }
}
