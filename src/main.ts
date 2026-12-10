import * as THREE from 'three';
import { AudioManager } from './audio';
import { CubMotorcycle, DriveInput } from './bike';
import { CozyHud } from './hud';
import { loadSaveData, persistSaveData, registerAutoSave, setTouchControls } from './platform';
import { ScenicRoad } from './road';
import { OncomingTrafficSystem } from './traffic';
import { GameScreen, GameStateSnapshot, SaveData, TIRE_SPECS, WeatherType } from './types';
import { WeatherSystem } from './weather';
import { ScenicWorld } from './world';

class PawsOnThePathGame {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private timer = new THREE.Timer();

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;

  private road!: ScenicRoad;
  private world!: ScenicWorld;
  private traffic!: OncomingTrafficSystem;
  private weather!: WeatherSystem;
  private bike!: CubMotorcycle;
  private audio = new AudioManager();
  private hud: CozyHud;

  private keys = new Set<string>();
  private screen: GameScreen = 'title';
  private paused = false;
  private elapsed = 0;

  private score = 0;
  private acorns = 0;
  private totalAcorns = 0;
  private undeliveredAcorns = 0;
  private lastAreaName = '木漏れ日の森';
  private activeSpotToastCooldown = 0;
  private bellCooldown = 0;
  private saveData: SaveData = { schemaVersion: 1, highScore: 0, bestDistanceKm: 0, muted: false };

  private cameraPos = new THREE.Vector3();
  private cameraLook = new THREE.Vector3();
  private cameraYawOffset = 0;
  private cameraPitchOffset = 0;
  private isDraggingCamera = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private cameraReturnDelay = 0;
  private ready = false;

  constructor() {
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(56, window.innerWidth / Math.max(1, window.innerHeight), 0.2, 420);

    // Warm outdoor lighting
    this.hemiLight = new THREE.HemisphereLight(0xbce3f7, 0x7d8f58, 1.55);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d0, 3.1);
    this.sunLight.position.set(28, 42, 22);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 120;
    const d = 28;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hud = new CozyHud({
      onStart: () => this.startGame(),
      onRestart: () => this.startGame(),
      onUpgradeTire: () => this.tryUpgradeTire(),
      onToggleMute: () => this.toggleMute(),
    });

    this.bindEvents();
    this.handleResize();
    this.initAsync();
  }

  private async initAsync(): Promise<void> {
    // Hydrate saved state without blocking initial boot
    loadSaveData().then((loaded) => {
      this.saveData = loaded;
      this.audio.setMuted(loaded.muted);
      this.hud.setMutedIcon(loaded.muted);
    });

    const texLoader = new THREE.TextureLoader();
    const [roadTex, grassTex] = await Promise.all([
      texLoader.loadAsync('assets/textures/road_albedo.png'),
      texLoader.loadAsync('assets/textures/grass_albedo.png'),
    ]);

    this.road = new ScenicRoad(roadTex, grassTex);
    this.scene.add(this.road.terrainMesh);
    this.scene.add(this.road.roadMesh);

    this.weather = new WeatherSystem(
      this.scene,
      this.sunLight,
      this.hemiLight,
      this.road.roadMaterial,
      (newWeather) => {
        if (this.screen !== 'playing') return;
        if (newWeather === 'rain') {
          this.hud.showToast('☂ 雨が降ってきました。水たまりに気をつけて！', 'normal', 3.6);
        } else if (newWeather === 'fog') {
          this.hud.showToast('☁ 霧が出てきました。ライトを点灯して安全運転！', 'normal', 3.6);
        } else {
          this.hud.showToast('☀ すっきり晴れました！気持ちいいツーリング日和！', 'normal', 3.0);
        }
      },
    );

    this.world = new ScenicWorld(this.road);
    this.traffic = new OncomingTrafficSystem(this.road);
    this.bike = new CubMotorcycle(this.road);
    await Promise.all([this.world.populate(), this.traffic.load(), this.bike.load()]);

    this.scene.add(this.world.group);
    this.scene.add(this.traffic.group);
    this.scene.add(this.bike.root);

    this.snapCameraBehindBike();
    this.ready = true;
    this.exposeWindowHandle();

    registerAutoSave(() => ({
      ...this.saveData,
      highScore: Math.max(this.saveData.highScore, this.score),
      bestDistanceKm: Math.max(this.saveData.bestDistanceKm, this.bike.distanceM / 1000),
      muted: this.audio.isMuted(),
    }));

    this.hud.sync(this.buildStateSnapshot());
    requestAnimationFrame((t) => this.loop(t));
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => this.handleResize());
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.paused = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.paused = false;
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (this.screen === 'playing') {
        if (e.code === 'Space') this.ringBell();
        if (e.code === 'KeyU') this.tryUpgradeTire();
      } else if (this.screen === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        this.startGame();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    // Left mouse button drag on the 3D canvas to orbit the camera viewpoint
    const endCameraDrag = (): void => {
      if (!this.isDraggingCamera) return;
      this.isDraggingCamera = false;
      this.canvas.classList.remove('dragging');
    };

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || this.screen !== 'playing' || !this.ready) return;
      this.isDraggingCamera = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.cameraReturnDelay = 1.6;
      this.canvas.classList.add('dragging');
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isDraggingCamera) return;
      if ((e.buttons & 1) === 0 || this.screen !== 'playing') {
        endCameraDrag();
        return;
      }
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;

      const yawSensitivity = 0.0065;
      const pitchSensitivity = 0.0045;
      this.cameraYawOffset -= dx * yawSensitivity;
      // Keep yaw offset normalized to [-PI, PI] for smooth shortest-path return
      this.cameraYawOffset =
        ((((this.cameraYawOffset + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      this.cameraPitchOffset = THREE.MathUtils.clamp(this.cameraPitchOffset + dy * pitchSensitivity, -0.24, 0.84);
      this.cameraReturnDelay = 1.6;
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        endCameraDrag();
      }
    });

    window.addEventListener('blur', endCameraDrag);
  }

  private handleResize(): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    // Slightly widen FOV on narrow portrait phones so the road & shoulders stay framed
    this.camera.fov = w < h ? 66 : 56;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private startGame(): void {
    this.audio.unlock();
    if (!this.ready) return;

    this.screen = 'playing';
    this.paused = false;
    this.score = 0;
    this.acorns = 0;
    this.totalAcorns = 0;
    this.undeliveredAcorns = 0;
    this.lastAreaName = '木漏れ日の森';
    this.activeSpotToastCooldown = 0;

    this.bike.resetToStart();
    this.world.resetEntities();
    this.traffic.reset();
    this.weather.reset();
    this.snapCameraBehindBike();
    setTouchControls(true);

    this.audio.playSfx('checkpoint', 0.6);
    this.hud.showToast('🛵 出発！左側を走って金のどんぐりを集めよう', 'normal', 3.4);
    this.hud.sync(this.buildStateSnapshot());
  }

  private toggleMute(): void {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.saveData.muted = next;
    this.hud.setMutedIcon(next);
    persistSaveData(this.saveData);
  }

  private tryUpgradeTire(): void {
    if (this.screen !== 'playing' || !this.ready) return;
    const nextSpec = TIRE_SPECS[this.bike.tireLevel];
    if (!nextSpec) return;
    if (this.acorns < nextSpec.cost) {
      this.hud.showToast(`🌰 金のどんぐりが あと${nextSpec.cost - this.acorns}個 必要です`, 'warn', 2.2);
      return;
    }
    this.acorns -= nextSpec.cost;
    this.bike.upgradeTires();
    this.score += 250;
    this.audio.playSfx('upgrade', 0.8);
    this.hud.showToast(`🛞 ${nextSpec.nameJa}に強化しました！雨道もラクラク！`, 'normal', 3.5);
    this.hud.sync(this.buildStateSnapshot());
  }

  private ringBell(): void {
    if (this.bellCooldown > 0) return;
    this.bellCooldown = 0.65;
    this.audio.playSfx('bell', 0.7);
    // Nearby hedgehogs politely pause so the cub can pass safely
    for (const h of this.world.hedgehogs) {
      const dist = h.mesh.position.distanceTo(this.bike.position);
      if (dist < 14) {
        h.pauseTimer = 3.2;
      }
    }
    // Nearby oncoming drivers give a friendly headlight flash
    this.traffic.flashNearbyHeadlights(this.bike.position);
  }

  private readDriveInput(): DriveInput {
    let throttle = 0;
    let steer = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;

    // Hardware gamepad support
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      if (Math.abs(pad.axes[0] ?? 0) > 0.18) {
        steer = THREE.MathUtils.clamp(pad.axes[0], -1, 1);
      }
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (rt > 0.1 || lt > 0.1) {
        throttle = rt - lt;
      } else if (Math.abs(pad.axes[1] ?? 0) > 0.18) {
        throttle = THREE.MathUtils.clamp(-pad.axes[1], -1, 1);
      }
      if (pad.buttons[0]?.pressed) this.ringBell();
      if (pad.buttons[3]?.pressed) this.tryUpgradeTire();
      break;
    }

    return {
      throttle: THREE.MathUtils.clamp(throttle, -1, 1),
      steer: THREE.MathUtils.clamp(steer, -1, 1),
    };
  }

  private stepSimulation(dt: number): void {
    if (!this.ready || this.paused) return;
    this.elapsed += dt;
    this.hud.updateToast(dt);
    if (this.bellCooldown > 0) this.bellCooldown -= dt;
    if (this.activeSpotToastCooldown > 0) this.activeSpotToastCooldown -= dt;

    const isPlaying = this.screen === 'playing';
    this.weather.update(dt, this.bike.position, isPlaying);
    this.world.update(dt, this.elapsed, this.weather.wetness);
    this.traffic.update(dt, this.elapsed, this.bike.position, this.weather.current, isPlaying);

    if (isPlaying) {
      // Check puddles
      let onPuddle = false;
      for (const pud of this.world.puddles) {
        const dx = this.bike.position.x - pud.position.x;
        const dz = this.bike.position.z - pud.position.z;
        if (dx * dx + dz * dz < pud.activeRadius * pud.activeRadius) {
          onPuddle = true;
          break;
        }
      }
      this.bike.inPuddle = onPuddle;

      const input = this.readDriveInput();
      this.bike.update(dt, this.elapsed, input, this.weather.current, this.weather.wetness, () => {
        this.audio.playSfx('splash', 0.45);
      });

      this.checkWorldInteractions(dt);
      this.updateChaseCamera(dt);

      // Check Game Over (out of fuel or energy and bike has come to a stop)
      if ((this.bike.fuel <= 0 || this.bike.energy <= 0) && Math.abs(this.bike.speed) < 0.35) {
        this.triggerGameOver(
          this.bike.fuel <= 0
            ? '燃料がからっぽになったので、道端でひと休みです。'
            : 'ちょっと疲れてしまったので、温泉を思い浮かべながらひと休みです。',
        );
      }
    } else if (this.screen === 'title') {
      // Gentle scenic orbit around the parked bear cub motorcycle
      const angle = this.elapsed * 0.28 + 0.55;
      const radius = 5.4;
      const targetPos = new THREE.Vector3(
        this.bike.position.x + Math.sin(angle) * radius,
        this.bike.position.y + 2.4,
        this.bike.position.z + Math.cos(angle) * radius,
      );
      this.camera.position.copy(targetPos);
      this.camera.lookAt(this.bike.position.x, this.bike.position.y + 1.05, this.bike.position.z);
    }

    // Move shadow-casting directional light to follow the bike tightly
    this.sunLight.position.set(
      this.bike.position.x + 24,
      this.bike.position.y + 38,
      this.bike.position.z + 20,
    );
    this.sunLight.target.position.copy(this.bike.position);

    this.audio.updateContinuous(Math.abs(this.bike.speed) / 16.5, this.weather.current, isPlaying);

    if (window.game) {
      window.game.state = this.buildStateSnapshot();
    }
    this.hud.sync(this.buildStateSnapshot());
  }

  private checkWorldInteractions(dt: number): void {
    const bp = this.bike.position;

    // 1. Collect Golden Acorns
    for (const a of this.world.acorns) {
      if (a.collected) continue;
      const dx = bp.x - a.position.x;
      const dz = bp.z - a.position.z;
      if (dx * dx + dz * dz < 2.2 * 2.2) {
        a.collected = true;
        a.respawnTimer = 65;
        a.mesh.visible = false;
        this.acorns += 1;
        this.totalAcorns += 1;
        this.undeliveredAcorns += 1;
        this.score += 100;
        this.audio.playSfx('acorn', 0.7);
      }
    }

    // 2. Wandering Hedgehogs collision
    for (const h of this.world.hedgehogs) {
      if (h.bumpCooldown > 0) continue;
      const dx = bp.x - h.mesh.position.x;
      const dz = bp.z - h.mesh.position.z;
      if (dx * dx + dz * dz < 1.35 * 1.35) {
        h.bumpCooldown = 2.0;
        h.pauseTimer = 2.0;
        this.bike.applyBumpBounce();
        this.audio.playSfx('bump', 0.7);
        this.hud.showToast('🦔 あっ！ハリネズミとごっつんこ！（Spaceのベルで止まってくれるよ）', 'warn', 3.0);
      }
    }

    // 2b. Oncoming Traffic collision (right-side opposing lane)
    const trafficHit = this.traffic.checkBikeCollision(bp, 0.68);
    if (trafficHit) {
      this.bike.applyTrafficBump(
        trafficHit.separationX,
        trafficHit.separationZ,
        trafficHit.normalX,
        trafficHit.normalZ,
      );
      this.audio.playSfx('bump', 0.75);
      this.audio.playSfx('horn', 0.55);
      this.hud.showToast('🚗 おっと！対向車とごっつんこ！左側車線を走ろう', 'warn', 3.2);
    }

    // 3. Rest Stops (fuel + acorn delivery) & Hot Springs (energy restore)
    for (const spot of this.world.spots) {
      const dx = bp.x - spot.zoneCenter.x;
      const dz = bp.z - spot.zoneCenter.z;
      if (dx * dx + dz * dz < spot.radius * spot.radius) {
        if (spot.kind === 'rest') {
          const prevFuel = this.bike.fuel;
          this.bike.fuel = Math.min(100, this.bike.fuel + 38 * dt);
          if (this.undeliveredAcorns > 0) {
            const bonus = this.undeliveredAcorns * 50;
            this.score += bonus;
            this.hud.showToast(
              `⛽ ${spot.nameJa}：給油＆どんぐり${this.undeliveredAcorns}個をお届け！（+${bonus}点）`,
              'normal',
              3.4,
            );
            this.undeliveredAcorns = 0;
            this.activeSpotToastCooldown = 3.6;
            this.audio.playSfx('checkpoint', 0.75);
          } else if (prevFuel < 96 && this.activeSpotToastCooldown <= 0) {
            this.hud.showToast(`⛽ ${spot.nameJa}で給油中… 燃料まんたんにしよう！`, 'normal', 2.4);
            this.activeSpotToastCooldown = 3.2;
            this.audio.playSfx('checkpoint', 0.5);
          }
        } else if (spot.kind === 'onsen') {
          const prevEnergy = this.bike.energy;
          this.bike.energy = Math.min(100, this.bike.energy + 42 * dt);
          if (prevEnergy < 96 && this.activeSpotToastCooldown <= 0) {
            this.hud.showToast(`♨ ${spot.nameJa}でぽかぽか回復中… いい湯だな〜`, 'onsen', 3.0);
            this.activeSpotToastCooldown = 3.6;
            this.audio.playSfx('onsen', 0.75);
          }
        }
      }
    }

    // 4. Scenic Area Checkpoints
    const nearest = this.road.getNearestSample(bp.x, bp.z);
    const areaName = this.road.getAreaNameAtT(nearest.sample.t);
    if (areaName !== this.lastAreaName) {
      this.lastAreaName = areaName;
      this.score += 150;
      this.audio.playSfx('checkpoint', 0.55);
      this.hud.showToast(`🪧 「${areaName}」に到着！（+150点）`, 'normal', 2.8);
    }
  }

  private triggerGameOver(reasonJa: string): void {
    this.screen = 'gameover';
    this.isDraggingCamera = false;
    this.canvas.classList.remove('dragging');
    setTouchControls(false);
    if (this.score > this.saveData.highScore) {
      this.saveData.highScore = this.score;
    }
    const km = this.bike.distanceM / 1000;
    if (km > this.saveData.bestDistanceKm) {
      this.saveData.bestDistanceKm = km;
    }
    persistSaveData(this.saveData);
    this.hud.showGameOver(reasonJa, this.buildStateSnapshot());
  }

  private snapCameraBehindBike(): void {
    this.cameraYawOffset = 0;
    this.cameraPitchOffset = 0;
    this.cameraReturnDelay = 0;
    this.isDraggingCamera = false;
    this.canvas.classList.remove('dragging');

    const forwardX = -Math.sin(this.bike.heading);
    const forwardZ = -Math.cos(this.bike.heading);
    this.cameraPos.set(
      this.bike.position.x - forwardX * 6.4,
      this.bike.position.y + 3.2,
      this.bike.position.z - forwardZ * 6.4,
    );
    this.cameraLook.set(
      this.bike.position.x + forwardX * 4.5,
      this.bike.position.y + 1.35,
      this.bike.position.z + forwardZ * 4.5,
    );
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);
  }

  private updateChaseCamera(dt: number): void {
    const forwardX = -Math.sin(this.bike.heading);
    const forwardZ = -Math.cos(this.bike.heading);
    const speedRatio = Math.min(1, Math.abs(this.bike.speed) / 16.5);
    const dist = 6.2 + speedRatio * 1.1;
    const height = 3.1 + speedRatio * 0.35;

    // When not dragging, wait briefly then gently ease camera back behind the bike while driving
    if (!this.isDraggingCamera) {
      if (this.cameraReturnDelay > 0) {
        this.cameraReturnDelay = Math.max(0, this.cameraReturnDelay - dt * (1 + speedRatio * 1.2));
      } else if (Math.abs(this.bike.speed) > 0.6) {
        const returnEase = 1 - Math.exp(-dt * (1.8 + speedRatio * 2.2));
        this.cameraYawOffset = THREE.MathUtils.lerp(this.cameraYawOffset, 0, returnEase);
        this.cameraPitchOffset = THREE.MathUtils.lerp(this.cameraPitchOffset, 0, returnEase);
        if (Math.abs(this.cameraYawOffset) < 0.002) this.cameraYawOffset = 0;
        if (Math.abs(this.cameraPitchOffset) < 0.002) this.cameraPitchOffset = 0;
      }
    }

    const pivotY = this.bike.position.y + 1.35;
    const baseHeightOffset = height - 1.35;
    const orbitRadius = Math.hypot(dist, baseHeightOffset);
    const defaultPitch = Math.atan2(baseHeightOffset, dist);

    const effectiveYaw = this.bike.heading + this.cameraYawOffset;
    const effectivePitch = THREE.MathUtils.clamp(defaultPitch + this.cameraPitchOffset, 0.04, 1.12);

    const horizDist = Math.cos(effectivePitch) * orbitRadius;
    const vertOffset = Math.sin(effectivePitch) * orbitRadius;
    const behindX = Math.sin(effectiveYaw);
    const behindZ = Math.cos(effectiveYaw);

    const desiredPos = new THREE.Vector3(
      this.bike.position.x + behindX * horizDist,
      pivotY + vertOffset,
      this.bike.position.z + behindZ * horizDist,
    );
    // Prevent camera from dipping below terrain
    const camGround = this.road.computeTerrainHeight(desiredPos.x, desiredPos.z);
    if (desiredPos.y < camGround + 1.2) {
      desiredPos.y = camGround + 1.2;
    }

    // Center focus on the motorcycle/rider when orbiting, and look further ahead in default chase view
    const orbitBlend = Math.min(1, Math.hypot(this.cameraYawOffset, this.cameraPitchOffset) / 0.35);
    const lookAhead = (4.5 + speedRatio * 2.5) * (1 - orbitBlend);
    const desiredLook = new THREE.Vector3(
      this.bike.position.x + forwardX * lookAhead,
      pivotY,
      this.bike.position.z + forwardZ * lookAhead,
    );

    const smoothRate = this.isDraggingCamera ? 18.0 : 6.5;
    const smooth = 1 - Math.exp(-dt * smoothRate);
    this.cameraPos.lerp(desiredPos, smooth);
    this.cameraLook.lerp(desiredLook, smooth);
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);
  }

  private buildStateSnapshot(): GameStateSnapshot {
    const p = this.bike
      ? {
          x: Number(this.bike.position.x.toFixed(2)),
          y: Number(this.bike.position.y.toFixed(2)),
          z: Number(this.bike.position.z.toFixed(2)),
          speedKmh: this.bike.getSpeedKmh(),
          heading: Number(this.bike.heading.toFixed(2)),
          fuel: Number(this.bike.fuel.toFixed(1)),
          energy: Number(this.bike.energy.toFixed(1)),
          tireLevel: this.bike.tireLevel,
          acorns: this.acorns,
          totalAcorns: this.totalAcorns,
          distanceKm: Number((this.bike.distanceM / 1000).toFixed(2)),
          areaName: this.lastAreaName,
        }
      : {
          x: 0,
          y: 0,
          z: 0,
          speedKmh: 0,
          heading: 0,
          fuel: 100,
          energy: 100,
          tireLevel: 1,
          acorns: 0,
          totalAcorns: 0,
          distanceKm: 0,
          areaName: '木漏れ日の森',
        };

    return {
      screen: this.screen,
      score: this.score,
      highScore: Math.max(this.saveData.highScore, this.score),
      lives: 1,
      weather: this.weather ? this.weather.current : 'clear',
      paused: this.paused,
      player: p,
      camera: {
        yawOffset: Number(this.cameraYawOffset.toFixed(3)),
        pitchOffset: Number(this.cameraPitchOffset.toFixed(3)),
        isDragging: this.isDraggingCamera,
      },
      traffic: {
        activeCount: this.traffic ? this.traffic.vehicles.length : 0,
      },
    };
  }

  private exposeWindowHandle(): void {
    window.game = {
      state: this.buildStateSnapshot(),
      sim: (seconds: number) => {
        const steps = Math.max(1, Math.round(seconds * 60));
        const fixedDt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          this.stepSimulation(Math.min(0.05, fixedDt));
        }
        this.renderer.render(this.scene, this.camera);
      },
      pause: () => {
        this.paused = true;
      },
      resume: () => {
        this.paused = false;
      },
      setWeather: (w: WeatherType) => {
        this.weather.setWeather(w, true);
        this.hud.sync(this.buildStateSnapshot());
      },
      warpToSpot: (kind: 'onsen' | 'rest' | 'acorn' | 'hedgehog') => {
        if (kind === 'onsen' || kind === 'rest') {
          const spot = this.world.spots.find((s) => s.kind === kind);
          if (spot) {
            const info = this.road.getPointOnRoad(spot.roadT, 0);
            this.bike.position.copy(spot.zoneCenter);
            this.bike.heading = Math.atan2(-info.tangent.x, -info.tangent.z);
            this.bike.speed = 0;
            this.snapCameraBehindBike();
          }
        } else if (kind === 'acorn') {
          const a = this.world.acorns.find((item) => !item.collected);
          if (a) {
            this.bike.position.copy(a.position);
            this.snapCameraBehindBike();
          }
        } else if (kind === 'hedgehog') {
          const h = this.world.hedgehogs[0];
          if (h) {
            this.bike.position.copy(h.mesh.position);
            this.snapCameraBehindBike();
          }
        }
        this.renderer.render(this.scene, this.camera);
      },
      spawnOncomingCar: (aheadMeters = 28, kindIndex?: number) => {
        const nearest = this.road.getNearestSample(this.bike.position.x, this.bike.position.z);
        this.traffic.spawnAheadOf(nearest.sample.t, aheadMeters, kindIndex);
        this.renderer.render(this.scene, this.camera);
      },
    };
  }

  private loop(time: number): void {
    requestAnimationFrame((t) => this.loop(t));
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    if (this.ready && !this.paused) {
      this.stepSimulation(dt);
      this.renderer.render(this.scene, this.camera);
    }
  }
}

new PawsOnThePathGame();
