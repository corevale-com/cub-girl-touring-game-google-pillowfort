import * as THREE from 'three';
import { WeatherType } from './types';

interface WeatherVisuals {
  sky: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  roadRoughness: number;
}

const WEATHER_PRESETS: Record<WeatherType, WeatherVisuals> = {
  clear: {
    sky: new THREE.Color(0x9bd2e8),
    fogColor: new THREE.Color(0xd9ebd8),
    fogDensity: 0.0038,
    sunColor: new THREE.Color(0xfff1d0),
    sunIntensity: 3.1,
    hemiSky: new THREE.Color(0xbce3f7),
    hemiGround: new THREE.Color(0x7d8f58),
    hemiIntensity: 1.55,
    roadRoughness: 0.85,
  },
  rain: {
    sky: new THREE.Color(0x7c93a3),
    fogColor: new THREE.Color(0x92a6b3),
    fogDensity: 0.0085,
    sunColor: new THREE.Color(0xd2e1f0),
    sunIntensity: 1.45,
    hemiSky: new THREE.Color(0x9fb6c7),
    hemiGround: new THREE.Color(0x5a6852),
    hemiIntensity: 1.35,
    roadRoughness: 0.34,
  },
  fog: {
    sky: new THREE.Color(0xd8e0d8),
    fogColor: new THREE.Color(0xdde6de),
    fogDensity: 0.0225,
    sunColor: new THREE.Color(0xf7ead2),
    sunIntensity: 1.65,
    hemiSky: new THREE.Color(0xdce6df),
    hemiGround: new THREE.Color(0x7e8a72),
    hemiIntensity: 1.45,
    roadRoughness: 0.70,
  },
};

const WEATHER_SEQUENCE: WeatherType[] = ['clear', 'rain', 'clear', 'fog'];

export class WeatherSystem {
  public current: WeatherType = 'clear';
  public wetness = 0; // 0 = dry, 1 = soaked
  private cycleIdx = 0;
  private timer = 0;
  private readonly phaseDuration = 36; // seconds per weather phase

  private scene: THREE.Scene;
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private fog: THREE.FogExp2;
  private roadMat: THREE.MeshStandardMaterial;

  private rainLines: THREE.LineSegments;
  private rainMat: THREE.LineBasicMaterial;
  private rainPositions: Float32Array;
  private readonly rainCount = 520;
  private rainOpacity = 0;

  private onChange?: (weather: WeatherType) => void;

  constructor(
    scene: THREE.Scene,
    sun: THREE.DirectionalLight,
    hemi: THREE.HemisphereLight,
    roadMat: THREE.MeshStandardMaterial,
    onChange?: (weather: WeatherType) => void,
  ) {
    this.scene = scene;
    this.sun = sun;
    this.hemi = hemi;
    this.roadMat = roadMat;
    this.onChange = onChange;

    const preset = WEATHER_PRESETS.clear;
    this.scene.background = preset.sky.clone();
    this.fog = new THREE.FogExp2(preset.fogColor.getHex(), preset.fogDensity);
    this.scene.fog = this.fog;

    // Slender falling rain streaks surrounding the player
    const geo = new THREE.BufferGeometry();
    this.rainPositions = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 22;
      const rz = (Math.random() - 0.5) * 44;
      const idx = i * 6;
      this.rainPositions[idx] = rx;
      this.rainPositions[idx + 1] = ry;
      this.rainPositions[idx + 2] = rz;
      this.rainPositions[idx + 3] = rx - 0.08;
      this.rainPositions[idx + 4] = ry - 0.85;
      this.rainPositions[idx + 5] = rz;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: 0xdbeeff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(geo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }

  public reset(): void {
    this.cycleIdx = 0;
    this.timer = 0;
    this.setWeather('clear', true);
  }

  public setWeather(weather: WeatherType, immediate = false): void {
    const changed = this.current !== weather;
    this.current = weather;
    this.timer = 0;
    if (immediate) {
      const p = WEATHER_PRESETS[weather];
      (this.scene.background as THREE.Color).copy(p.sky);
      this.fog.color.copy(p.fogColor);
      this.fog.density = p.fogDensity;
      this.sun.color.copy(p.sunColor);
      this.sun.intensity = p.sunIntensity;
      this.hemi.color.copy(p.hemiSky);
      this.hemi.groundColor.copy(p.hemiGround);
      this.hemi.intensity = p.hemiIntensity;
      this.roadMat.roughness = p.roadRoughness;
      this.wetness = weather === 'rain' ? 1 : 0;
      this.rainOpacity = weather === 'rain' ? 0.55 : 0;
      this.rainMat.opacity = this.rainOpacity;
    }
    if (changed && this.onChange) {
      this.onChange(weather);
    }
  }

  public update(dt: number, focusPos: THREE.Vector3, autoCycle: boolean): void {
    if (autoCycle) {
      this.timer += dt;
      if (this.timer >= this.phaseDuration) {
        this.timer = 0;
        this.cycleIdx = (this.cycleIdx + 1) % WEATHER_SEQUENCE.length;
        this.setWeather(WEATHER_SEQUENCE[this.cycleIdx]);
      }
    }

    const target = WEATHER_PRESETS[this.current];
    const rate = Math.min(1, dt * 0.85);

    (this.scene.background as THREE.Color).lerp(target.sky, rate);
    this.fog.color.lerp(target.fogColor, rate);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, target.fogDensity, rate);
    this.sun.color.lerp(target.sunColor, rate);
    this.sun.intensity = THREE.MathUtils.lerp(this.sun.intensity, target.sunIntensity, rate);
    this.hemi.color.lerp(target.hemiSky, rate);
    this.hemi.groundColor.lerp(target.hemiGround, rate);
    this.hemi.intensity = THREE.MathUtils.lerp(this.hemi.intensity, target.hemiIntensity, rate);
    this.roadMat.roughness = THREE.MathUtils.lerp(this.roadMat.roughness, target.roadRoughness, rate);

    const targetWet = this.current === 'rain' ? 1.0 : 0.0;
    this.wetness = THREE.MathUtils.lerp(this.wetness, targetWet, dt * 0.45);

    const targetRainOp = this.current === 'rain' ? 0.55 : 0.0;
    this.rainOpacity = THREE.MathUtils.lerp(this.rainOpacity, targetRainOp, dt * 1.4);
    this.rainMat.opacity = this.rainOpacity;
    this.rainLines.visible = this.rainOpacity > 0.02;

    if (this.rainLines.visible) {
      this.rainLines.position.set(focusPos.x, focusPos.y, focusPos.z);
      const posAttr = this.rainLines.geometry.attributes.position as THREE.BufferAttribute;
      const drop = 28 * dt;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        let y = this.rainPositions[idx + 1] - drop;
        if (y < -1) {
          y = 20 + Math.random() * 4;
        }
        this.rainPositions[idx + 1] = y;
        this.rainPositions[idx + 4] = y - 0.85;
      }
      posAttr.needsUpdate = true;
    }
  }
}
