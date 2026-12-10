import { GameStateSnapshot, TIRE_SPECS, WeatherType } from './types';

export type ToastKind = 'normal' | 'warn' | 'onsen';

const WEATHER_LABELS: Record<WeatherType, string> = {
  clear: '☀ 晴れ（走りやすい）',
  rain: '☂ 小雨（すべりやすい）',
  fog: '☁ 朝霧（視界に注意）',
};

export interface HudCallbacks {
  onStart: () => void;
  onRestart: () => void;
  onUpgradeTire: () => void;
  onToggleMute: () => void;
}

export class CozyHud {
  private uiLayer = document.getElementById('ui-layer')!;
  private titleScreen = document.getElementById('title-screen')!;
  private gameoverScreen = document.getElementById('gameover-screen')!;
  private gameoverReason = document.getElementById('gameover-reason')!;

  private fuelBar = document.getElementById('fuel-bar')!;
  private energyBar = document.getElementById('energy-bar')!;
  private speedVal = document.getElementById('speed-val')!;
  private distVal = document.getElementById('dist-val')!;
  private weatherPill = document.getElementById('weather-pill')!;
  private areaBadge = document.getElementById('area-badge')!;
  private toastBanner = document.getElementById('toast-banner')!;
  private acornVal = document.getElementById('acorn-val')!;
  private scoreVal = document.getElementById('score-val')!;

  private muteBtn = document.getElementById('mute-btn') as HTMLButtonElement;
  private upgradeBtn = document.getElementById('upgrade-btn') as HTMLButtonElement;
  private upgradeTitle = document.getElementById('upgrade-title')!;
  private upgradeSub = document.getElementById('upgrade-sub')!;

  private sumScore = document.getElementById('sum-score')!;
  private sumHigh = document.getElementById('sum-high')!;
  private sumAcorns = document.getElementById('sum-acorns')!;
  private sumDist = document.getElementById('sum-dist')!;

  private startBtn = document.getElementById('start-btn') as HTMLButtonElement;
  private restartBtn = document.getElementById('restart-btn') as HTMLButtonElement;

  private toastTimer = 0;

  constructor(callbacks: HudCallbacks) {
    this.startBtn.addEventListener('click', () => callbacks.onStart());
    this.restartBtn.addEventListener('click', () => callbacks.onRestart());
    this.upgradeBtn.addEventListener('click', () => callbacks.onUpgradeTire());
    this.muteBtn.addEventListener('click', () => callbacks.onToggleMute());
  }

  public showToast(message: string, kind: ToastKind = 'normal', duration = 3.2): void {
    this.toastBanner.textContent = message;
    this.toastBanner.classList.remove('warn', 'onsen');
    if (kind === 'warn') this.toastBanner.classList.add('warn');
    if (kind === 'onsen') this.toastBanner.classList.add('onsen');
    this.toastBanner.classList.add('visible');
    this.toastTimer = duration;
  }

  public updateToast(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastBanner.classList.remove('visible');
      }
    }
  }

  public setMutedIcon(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
  }

  public showGameOver(reasonJa: string, state: GameStateSnapshot): void {
    this.gameoverReason.textContent = reasonJa;
    this.sumScore.textContent = String(state.score);
    this.sumHigh.textContent = String(state.highScore);
    this.sumAcorns.textContent = `${state.player.totalAcorns} 個`;
    this.sumDist.textContent = `${state.player.distanceKm.toFixed(1)} km`;
    this.gameoverScreen.classList.remove('hidden');
  }

  public sync(state: GameStateSnapshot): void {
    const isTitle = state.screen === 'title';
    const isGameOver = state.screen === 'gameover';

    this.titleScreen.classList.toggle('hidden', !isTitle);
    this.uiLayer.classList.toggle('title-mode', isTitle);
    if (!isGameOver) {
      this.gameoverScreen.classList.add('hidden');
    }

    const p = state.player;
    const fuelPct = Math.max(0, Math.min(100, p.fuel));
    const energyPct = Math.max(0, Math.min(100, p.energy));

    this.fuelBar.style.width = `${fuelPct.toFixed(1)}%`;
    this.fuelBar.classList.toggle('low', fuelPct < 24);
    this.energyBar.style.width = `${energyPct.toFixed(1)}%`;
    this.energyBar.classList.toggle('low', energyPct < 24);

    this.speedVal.textContent = String(p.speedKmh);
    this.distVal.textContent = `${p.distanceKm.toFixed(1)} km`;
    this.weatherPill.textContent = WEATHER_LABELS[state.weather];
    this.areaBadge.textContent = p.areaName;
    this.acornVal.textContent = String(p.acorns);
    this.scoreVal.textContent = String(state.score);

    // Tire upgrade button
    const currentSpec = TIRE_SPECS[p.tireLevel - 1] ?? TIRE_SPECS[0];
    const nextSpec = TIRE_SPECS[p.tireLevel];
    if (nextSpec) {
      const canBuy = p.acorns >= nextSpec.cost;
      this.upgradeTitle.textContent = `タイヤ Lv.${p.tireLevel} → ${nextSpec.nameJa} (🌰${nextSpec.cost})`;
      this.upgradeSub.textContent = canBuy
        ? 'クリック / [U] で強化できます！'
        : `雨・水たまりのすべり軽減（あと🌰${nextSpec.cost - p.acorns}）`;
      this.upgradeBtn.disabled = !canBuy;
      this.upgradeBtn.classList.toggle('ready', canBuy);
    } else {
      this.upgradeTitle.textContent = `タイヤ Lv.${currentSpec.level} ${currentSpec.nameJa}`;
      this.upgradeSub.textContent = '雨でも水たまりでもバッチリ！';
      this.upgradeBtn.disabled = true;
      this.upgradeBtn.classList.remove('ready');
    }
  }
}
