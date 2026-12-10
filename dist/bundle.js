// src/main.ts
import * as THREE6 from "three";

// src/audio.ts
var SFX_URLS = {
  acorn: "assets/audio/sfx_acorn.wav",
  onsen: "assets/audio/sfx_onsen.wav",
  upgrade: "assets/audio/sfx_upgrade.wav",
  bump: "assets/audio/sfx_bump.wav",
  bell: "assets/audio/sfx_bell.wav",
  checkpoint: "assets/audio/sfx_checkpoint.wav",
  splash: "assets/audio/sfx_splash.wav",
  horn: "assets/audio/sfx_horn.wav"
};
var AudioManager = class {
  ctx = null;
  masterGain = null;
  bgmAudio = null;
  sfxBuffers = /* @__PURE__ */ new Map();
  engineOsc = null;
  engineOsc2 = null;
  engineGain = null;
  rainGain = null;
  unlocked = false;
  muted = false;
  loadingStarted = false;
  isMuted() {
    return this.muted;
  }
  setMuted(mute) {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 1, this.ctx.currentTime, 0.05);
    }
    if (this.bgmAudio) {
      this.bgmAudio.volume = mute ? 0 : 0.28;
    }
  }
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
      this.setupProceduralBeds();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {
      });
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      this.loadSfxBuffers();
    }
    if (!this.bgmAudio) {
      const audio = new Audio("assets/audio/bgm_touring.mp3");
      audio.loop = true;
      audio.volume = this.muted ? 0 : 0.28;
      audio.play().catch(() => {
      });
      this.bgmAudio = audio;
    } else if (this.bgmAudio.paused) {
      this.bgmAudio.play().catch(() => {
      });
    }
    this.unlocked = true;
  }
  setupProceduralBeds() {
    if (!this.ctx || !this.masterGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 180;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = "triangle";
    this.engineOsc.frequency.value = 46;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = "sawtooth";
    this.engineOsc2.frequency.value = 92;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.25;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(subGain);
    subGain.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();
    this.engineOsc2.start();
    const bufLen = this.ctx.sampleRate * 2;
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.5;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = "bandpass";
    rainFilter.frequency.value = 950;
    rainFilter.Q.value = 0.7;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    noiseSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    noiseSrc.start();
  }
  async loadSfxBuffers() {
    if (!this.ctx) return;
    const entries = Object.entries(SFX_URLS);
    await Promise.all(
      entries.map(async ([name, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const arr = await res.arrayBuffer();
          if (!this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(arr);
          this.sfxBuffers.set(name, decoded);
        } catch {
        }
      })
    );
  }
  playSfx(name, volume = 0.65) {
    if (!this.unlocked || this.muted || !this.ctx || !this.masterGain) return;
    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.masterGain);
    src.start();
  }
  updateContinuous(speedRatio, weather, playing) {
    if (!this.unlocked || !this.ctx || !this.engineGain || !this.engineOsc || !this.engineOsc2 || !this.rainGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1.2, speedRatio));
    const targetEngineVol = playing ? 0.025 + clamped * 0.055 : 0;
    const baseFreq = 44 + clamped * 68;
    this.engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.08);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.06);
    const targetRainVol = weather === "rain" ? 0.085 : weather === "fog" ? 0.022 : 8e-3;
    this.rainGain.gain.setTargetAtTime(playing ? targetRainVol : 0, now, 0.35);
  }
};

// src/bike.ts
import * as THREE2 from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// src/road.ts
import * as THREE from "three";
var SCENIC_AREAS = [
  { t: 0, nameJa: "\u6728\u6F0F\u308C\u65E5\u306E\u68EE" },
  { t: 0.2, nameJa: "\u305B\u305B\u3089\u304E\u6E13\u8C37" },
  { t: 0.42, nameJa: "\u6E6F\u3051\u3080\u308A\u6E29\u6CC9\u90F7" },
  { t: 0.65, nameJa: "\u898B\u6674\u3089\u3057\u5CE0" },
  { t: 0.84, nameJa: "\u3069\u3093\u3050\u308A\u8336\u5C4B\u901A\u308A" }
];
var ROAD_WIDTH = 9;
var SHOULDER_LIMIT = 11.5;
var ScenicRoad = class {
  curve;
  samples = [];
  sampleCount = 480;
  totalLength;
  roadMesh;
  roadMaterial;
  terrainMesh;
  constructor(roadTex, grassTex) {
    const controlPoints = [
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(6, 1.4, -58),
      new THREE.Vector3(42, 3.4, -118),
      new THREE.Vector3(114, 5.8, -138),
      new THREE.Vector3(182, 4.4, -92),
      new THREE.Vector3(208, 2.4, -14),
      new THREE.Vector3(184, 1.8, 72),
      new THREE.Vector3(122, 4, 134),
      new THREE.Vector3(44, 7.2, 152),
      new THREE.Vector3(-42, 8.2, 138),
      new THREE.Vector3(-118, 6, 102),
      new THREE.Vector3(-164, 3.6, 44),
      new THREE.Vector3(-162, 2.2, -32),
      new THREE.Vector3(-116, 2.4, -84),
      new THREE.Vector3(-48, 1.6, -72),
      new THREE.Vector3(-8, 1.1, 46)
    ];
    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, "catmullrom", 0.5);
    this.totalLength = this.curve.getLength();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / this.sampleCount;
      const point = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      this.samples.push({ t, point, tangent, right });
    }
    roadTex.wrapS = THREE.ClampToEdgeWrapping;
    roadTex.wrapT = THREE.RepeatWrapping;
    roadTex.colorSpace = THREE.SRGBColorSpace;
    roadTex.anisotropy = 8;
    const roadGeo = this.buildRoadGeometry();
    this.roadMaterial = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.84,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2
    });
    this.roadMesh = new THREE.Mesh(roadGeo, this.roadMaterial);
    this.roadMesh.receiveShadow = true;
    grassTex.wrapS = THREE.RepeatWrapping;
    grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(42, 42);
    grassTex.colorSpace = THREE.SRGBColorSpace;
    grassTex.anisotropy = 8;
    const terrainGeo = this.buildTerrainGeometry();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0
    });
    this.terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    this.terrainMesh.receiveShadow = true;
  }
  buildRoadGeometry() {
    const segs = this.sampleCount;
    const halfW = ROAD_WIDTH * 0.5;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];
    const repeatV = this.totalLength / 10;
    for (let i = 0; i <= segs; i++) {
      const sample = this.samples[i % segs];
      const v = i / segs * repeatV;
      const leftPt = sample.point.clone().addScaledVector(sample.right, -halfW);
      const rightPt = sample.point.clone().addScaledVector(sample.right, halfW);
      positions.push(leftPt.x, leftPt.y + 0.12, leftPt.z);
      positions.push(rightPt.x, rightPt.y + 0.12, rightPt.z);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, v, 1, v);
      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  buildTerrainGeometry() {
    const size = 620;
    const segs = 130;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.computeTerrainHeight(x, z);
      pos.setY(i, y);
    }
    geo.computeVertexNormals();
    return geo;
  }
  rawHillNoise(x, z) {
    const h1 = Math.sin(x * 0.014 + 0.5) * Math.cos(z * 0.013 - 0.3) * 10;
    const h2 = Math.sin((x + z) * 0.025) * 4.5;
    const h3 = Math.cos(x * 0.045 - z * 0.038) * 1.8;
    const radial = Math.hypot(x - 15, z - 15);
    const rim = Math.max(0, (radial - 185) * 0.14);
    return 3.5 + h1 + h2 + h3 + rim;
  }
  computeTerrainHeight(x, z) {
    const nearest = this.getNearestSample(x, z);
    const dist = nearest.dist;
    const roadY = nearest.sample.point.y - 0.05;
    if (dist <= 9.5) {
      return roadY;
    }
    const hillY = this.rawHillNoise(x, z);
    const blend = Math.min(1, (dist - 9.5) / 26.5);
    const smooth = blend * blend * (3 - 2 * blend);
    return THREE.MathUtils.lerp(roadY, hillY, smooth);
  }
  getNearestSample(x, z) {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    const stride = 6;
    for (let i = 0; i < this.sampleCount; i += stride) {
      const p = this.samples[i].point;
      const dx2 = x - p.x;
      const dz2 = z - p.z;
      const d2 = dx2 * dx2 + dz2 * dz2;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    let finalIdx = bestIdx;
    for (let offset = -stride; offset <= stride; offset++) {
      const idx = (bestIdx + offset + this.sampleCount) % this.sampleCount;
      const p = this.samples[idx].point;
      const dx2 = x - p.x;
      const dz2 = z - p.z;
      const d2 = dx2 * dx2 + dz2 * dz2;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        finalIdx = idx;
      }
    }
    const sample = this.samples[finalIdx];
    const dx = x - sample.point.x;
    const dz = z - sample.point.z;
    const lateralOffset = dx * sample.right.x + dz * sample.right.z;
    return {
      sample,
      index: finalIdx,
      dist: Math.sqrt(bestDistSq),
      lateralOffset
    };
  }
  getAreaNameAtT(t) {
    const normT = (t % 1 + 1) % 1;
    let current = SCENIC_AREAS[0].nameJa;
    for (const area of SCENIC_AREAS) {
      if (normT >= area.t) {
        current = area.nameJa;
      }
    }
    return current;
  }
  getPointOnRoad(t, lateralOffset = 0) {
    const normT = (t % 1 + 1) % 1;
    const point = this.curve.getPointAt(normT);
    const tangent = this.curve.getTangentAt(normT).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    const position = point.clone().addScaledVector(right, lateralOffset);
    position.y = this.computeTerrainHeight(position.x, position.z) + (Math.abs(lateralOffset) <= ROAD_WIDTH * 0.5 ? 0.12 : 0);
    return { position, tangent, right };
  }
};

// src/types.ts
var TIRE_SPECS = [
  {
    level: 1,
    nameJa: "\u30CE\u30FC\u30DE\u30EB\u30BF\u30A4\u30E4",
    nextNameJa: "\u30EC\u30A4\u30F3\u30BF\u30A4\u30E4",
    cost: 0,
    wetGrip: 0.62,
    puddleDrag: 0.42,
    speedBonus: 1,
    rimColor: 14275007,
    tireColor: 2368552
  },
  {
    level: 2,
    nameJa: "\u30EC\u30A4\u30F3\u30BF\u30A4\u30E4",
    nextNameJa: "\u5168\u5929\u5019\u30BF\u30A4\u30E4",
    cost: 5,
    wetGrip: 0.86,
    puddleDrag: 0.18,
    speedBonus: 1.05,
    rimColor: 7121353,
    tireColor: 1975596
  },
  {
    level: 3,
    nameJa: "\u5168\u5929\u5019\u30BF\u30A4\u30E4",
    nextNameJa: "\u6700\u5927\u5F37\u5316",
    cost: 12,
    wetGrip: 1,
    puddleDrag: 0.05,
    speedBonus: 1.13,
    rimColor: 15119420,
    tireColor: 2696222
  }
];

// src/bike.ts
var CubMotorcycle = class {
  root = new THREE2.Group();
  modelContainer = new THREE2.Group();
  position = new THREE2.Vector3();
  heading = 0;
  // radians, 0 = -Z forward
  speed = 0;
  // m/s
  tireLevel = 1;
  fuel = 100;
  energy = 100;
  distanceM = 0;
  inPuddle = false;
  wheelFront = null;
  wheelRear = null;
  handlebarPivot = null;
  scarfTail = null;
  tireMeshes = [];
  rimMeshes = [];
  headlight;
  headlightTarget = new THREE2.Object3D();
  currentLean = 0;
  currentSteerAngle = 0;
  wheelSpin = 0;
  slipVelocity = 0;
  splashTimer = 0;
  stunTimer = 0;
  hitWobbleTimer = 0;
  knockbackVel = new THREE2.Vector3();
  road;
  constructor(road) {
    this.road = road;
    this.root.add(this.modelContainer);
    this.headlight = new THREE2.SpotLight(16773576, 0, 38, Math.PI / 4.5, 0.55, 1.3);
    this.headlight.position.set(0, 1.15, -0.85);
    this.headlightTarget.position.set(0, 0.3, -12);
    this.root.add(this.headlight);
    this.root.add(this.headlightTarget);
    this.headlight.target = this.headlightTarget;
  }
  async load() {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync("assets/models/cub_rider.glb");
    const scene = gltf.scene;
    const box = new THREE2.Box3().setFromObject(scene);
    const size = new THREE2.Vector3();
    box.getSize(size);
    if (size.y > 1e-3) {
      const s = 1.68 / size.y;
      scene.scale.multiplyScalar(s);
    }
    const scaledBox = new THREE2.Box3().setFromObject(scene);
    scene.position.y -= scaledBox.min.y;
    scene.traverse((obj) => {
      if (obj.isMesh) {
        const mesh = obj;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.name.includes("Tire")) {
          this.tireMeshes.push(mesh);
        } else if (mesh.name.includes("Rim")) {
          this.rimMeshes.push(mesh);
        }
      }
      if (obj.name === "WheelFront") this.wheelFront = obj;
      if (obj.name === "WheelRear") this.wheelRear = obj;
      if (obj.name === "HandlebarPivot") this.handlebarPivot = obj;
      if (obj.name === "ScarfTailPivot") this.scarfTail = obj;
    });
    this.modelContainer.add(scene);
    this.applyTireVisuals();
    this.resetToStart();
  }
  resetToStart() {
    const start = this.road.getPointOnRoad(0, -1.65);
    this.position.copy(start.position);
    this.heading = Math.atan2(-start.tangent.x, -start.tangent.z);
    this.speed = 0;
    this.fuel = 100;
    this.energy = 100;
    this.distanceM = 0;
    this.tireLevel = 1;
    this.currentLean = 0;
    this.currentSteerAngle = 0;
    this.slipVelocity = 0;
    this.stunTimer = 0;
    this.hitWobbleTimer = 0;
    this.knockbackVel.set(0, 0, 0);
    this.inPuddle = false;
    this.applyTireVisuals();
    this.syncTransform();
  }
  upgradeTires() {
    if (this.tireLevel >= TIRE_SPECS.length) return false;
    this.tireLevel++;
    this.applyTireVisuals();
    return true;
  }
  applyTireVisuals() {
    const spec = TIRE_SPECS[this.tireLevel - 1] ?? TIRE_SPECS[0];
    for (const m of this.tireMeshes) {
      const mat = m.material;
      if (mat?.color) {
        mat.color.setHex(spec.tireColor);
      }
    }
    for (const m of this.rimMeshes) {
      const mat = m.material;
      if (mat?.color) {
        mat.color.setHex(spec.rimColor);
      }
    }
  }
  applyBumpBounce() {
    this.speed = Math.max(-2, this.speed * 0.35);
    this.hitWobbleTimer = 0.45;
    this.energy = Math.max(0, this.energy - 8);
  }
  applyTrafficBump(separationX, separationZ, normalX, normalZ) {
    this.position.x += separationX;
    this.position.z += separationZ;
    this.speed = Math.max(-2.2, Math.min(this.speed * 0.22, 2.2));
    this.knockbackVel.set(normalX * 6.4, 0, normalZ * 6.4);
    this.stunTimer = 0.55;
    this.hitWobbleTimer = 0.72;
    this.energy = Math.max(0, this.energy - 12);
  }
  update(dt, elapsed, input, weather, wetness, onPuddleSplash) {
    const spec = TIRE_SPECS[this.tireLevel - 1] ?? TIRE_SPECS[0];
    const maxSpeed = 16.5 * spec.speedBonus;
    const maxReverse = -4.2;
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    if (this.hitWobbleTimer > 0) this.hitWobbleTimer = Math.max(0, this.hitWobbleTimer - dt);
    const effectiveThrottle = this.stunTimer > 0 ? input.throttle * 0.22 : input.throttle;
    const effectiveSteer = this.stunTimer > 0 ? input.steer * 0.45 : input.steer;
    const rainPenalty = THREE2.MathUtils.lerp(1, spec.wetGrip, wetness);
    const accelRate = 11.5 * rainPenalty;
    const brakeRate = 15 * rainPenalty;
    if (this.fuel > 0 && this.energy > 0) {
      if (effectiveThrottle > 0.05) {
        this.speed += accelRate * effectiveThrottle * dt;
      } else if (effectiveThrottle < -0.05) {
        if (this.speed > 0.5) {
          this.speed += brakeRate * effectiveThrottle * dt;
        } else {
          this.speed += 6 * effectiveThrottle * dt;
        }
      } else {
        const drag = Math.sign(this.speed) * Math.min(Math.abs(this.speed), 3.2 * dt);
        this.speed -= drag;
      }
    } else {
      const drag = Math.sign(this.speed) * Math.min(Math.abs(this.speed), 5 * dt);
      this.speed -= drag;
    }
    if (this.inPuddle && Math.abs(this.speed) > 1) {
      this.speed *= Math.max(0.5, 1 - spec.puddleDrag * dt * 2.4);
      this.slipVelocity += Math.sin(elapsed * 14) * spec.puddleDrag * 1.4 * dt;
      this.splashTimer -= dt;
      if (this.splashTimer <= 0) {
        this.splashTimer = 0.45;
        onPuddleSplash?.();
      }
    } else {
      this.splashTimer = 0;
    }
    this.speed = THREE2.MathUtils.clamp(this.speed, maxReverse, maxSpeed);
    const speedFactor = Math.min(1, Math.abs(this.speed) / 3.2);
    const reverseSign = this.speed < -0.2 ? -1 : 1;
    const turnRate = 1.95 * (0.7 + 0.3 * rainPenalty);
    const targetSteer = -effectiveSteer * turnRate * speedFactor * reverseSign;
    const steerLerp = THREE2.MathUtils.lerp(9, 3.8 + spec.wetGrip * 4.5, wetness);
    this.currentSteerAngle = THREE2.MathUtils.lerp(this.currentSteerAngle, targetSteer, Math.min(1, dt * steerLerp));
    this.slipVelocity = THREE2.MathUtils.lerp(this.slipVelocity, 0, Math.min(1, dt * 4));
    this.heading += (this.currentSteerAngle + this.slipVelocity) * dt;
    const forwardX = -Math.sin(this.heading);
    const forwardZ = -Math.cos(this.heading);
    const stepDist = this.speed * dt;
    this.position.x += forwardX * stepDist + this.knockbackVel.x * dt;
    this.position.z += forwardZ * stepDist + this.knockbackVel.z * dt;
    this.knockbackVel.multiplyScalar(Math.exp(-dt * 6.5));
    if (this.knockbackVel.lengthSq() < 0.01) {
      this.knockbackVel.set(0, 0, 0);
    }
    this.distanceM += Math.abs(stepDist);
    const nearest = this.road.getNearestSample(this.position.x, this.position.z);
    if (Math.abs(nearest.lateralOffset) > SHOULDER_LIMIT) {
      const clampedLat = Math.sign(nearest.lateralOffset) * SHOULDER_LIMIT;
      this.position.x = nearest.sample.point.x + nearest.sample.right.x * clampedLat;
      this.position.z = nearest.sample.point.z + nearest.sample.right.z * clampedLat;
      this.speed *= 0.92;
    }
    if (Math.abs(nearest.lateralOffset) > 4.9 && Math.abs(this.speed) > 7.5 && this.tireLevel < 3) {
      this.speed *= Math.max(0.85, 1 - 0.8 * dt);
    }
    const groundY = this.road.computeTerrainHeight(this.position.x, this.position.z);
    const onAsphalt = Math.abs(nearest.lateralOffset) <= 4.6;
    this.position.y = groundY + (onAsphalt ? 0.12 : 0);
    if (Math.abs(this.speed) > 0.3) {
      const fuelDrain = (0.48 + Math.abs(this.speed) / maxSpeed * 1.15) * dt;
      this.fuel = Math.max(0, this.fuel - fuelDrain);
    }
    const weatherEnergyMult = weather === "rain" ? 1.32 : weather === "fog" ? 1.15 : 1;
    const energyDrain = (0.42 + Math.abs(this.speed) / maxSpeed * 0.45) * weatherEnergyMult * dt;
    this.energy = Math.max(0, this.energy - energyDrain);
    const targetLean = THREE2.MathUtils.clamp(effectiveSteer * 0.28 * speedFactor, -0.32, 0.32);
    this.currentLean = THREE2.MathUtils.lerp(this.currentLean, targetLean, Math.min(1, dt * 8));
    this.wheelSpin += this.speed / 0.34 * dt;
    if (this.wheelFront) this.wheelFront.rotation.x = -this.wheelSpin;
    if (this.wheelRear) this.wheelRear.rotation.x = -this.wheelSpin;
    if (this.handlebarPivot) {
      this.handlebarPivot.rotation.y = THREE2.MathUtils.lerp(
        this.handlebarPivot.rotation.y,
        -effectiveSteer * 0.38,
        Math.min(1, dt * 10)
      );
    }
    if (this.scarfTail) {
      const flutter = Math.sin(elapsed * (6 + Math.abs(this.speed) * 0.9)) * (0.06 + Math.abs(this.speed) * 0.015);
      this.scarfTail.rotation.y = flutter;
      this.scarfTail.rotation.x = Math.min(0.45, Math.abs(this.speed) * 0.025);
    }
    const targetLight = weather === "fog" ? 120 : weather === "rain" ? 65 : 12;
    this.headlight.intensity = THREE2.MathUtils.lerp(this.headlight.intensity, targetLight, Math.min(1, dt * 2.5));
    this.syncTransform(elapsed);
  }
  syncTransform(elapsed = 0) {
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
    const hitWobble = this.hitWobbleTimer > 0 ? Math.sin(this.hitWobbleTimer * 36) * 0.22 * this.hitWobbleTimer : 0;
    this.modelContainer.rotation.z = -this.currentLean + hitWobble;
    const bumpHop = this.hitWobbleTimer > 0.35 ? Math.sin((this.hitWobbleTimer - 0.35) / 0.37 * Math.PI) * 0.14 : 0;
    const bob = Math.abs(this.speed) > 0.4 ? Math.sin(elapsed * 16) * 0.015 : Math.sin(elapsed * 4) * 6e-3;
    this.modelContainer.position.y = bob + bumpHop;
  }
  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }
};

// src/hud.ts
var WEATHER_LABELS = {
  clear: "\u2600 \u6674\u308C\uFF08\u8D70\u308A\u3084\u3059\u3044\uFF09",
  rain: "\u2602 \u5C0F\u96E8\uFF08\u3059\u3079\u308A\u3084\u3059\u3044\uFF09",
  fog: "\u2601 \u671D\u9727\uFF08\u8996\u754C\u306B\u6CE8\u610F\uFF09"
};
var CozyHud = class {
  uiLayer = document.getElementById("ui-layer");
  titleScreen = document.getElementById("title-screen");
  gameoverScreen = document.getElementById("gameover-screen");
  gameoverReason = document.getElementById("gameover-reason");
  fuelBar = document.getElementById("fuel-bar");
  energyBar = document.getElementById("energy-bar");
  speedVal = document.getElementById("speed-val");
  distVal = document.getElementById("dist-val");
  weatherPill = document.getElementById("weather-pill");
  areaBadge = document.getElementById("area-badge");
  toastBanner = document.getElementById("toast-banner");
  acornVal = document.getElementById("acorn-val");
  scoreVal = document.getElementById("score-val");
  muteBtn = document.getElementById("mute-btn");
  upgradeBtn = document.getElementById("upgrade-btn");
  upgradeTitle = document.getElementById("upgrade-title");
  upgradeSub = document.getElementById("upgrade-sub");
  sumScore = document.getElementById("sum-score");
  sumHigh = document.getElementById("sum-high");
  sumAcorns = document.getElementById("sum-acorns");
  sumDist = document.getElementById("sum-dist");
  startBtn = document.getElementById("start-btn");
  restartBtn = document.getElementById("restart-btn");
  toastTimer = 0;
  constructor(callbacks) {
    this.startBtn.addEventListener("click", () => callbacks.onStart());
    this.restartBtn.addEventListener("click", () => callbacks.onRestart());
    this.upgradeBtn.addEventListener("click", () => callbacks.onUpgradeTire());
    this.muteBtn.addEventListener("click", () => callbacks.onToggleMute());
  }
  showToast(message, kind = "normal", duration = 3.2) {
    this.toastBanner.textContent = message;
    this.toastBanner.classList.remove("warn", "onsen");
    if (kind === "warn") this.toastBanner.classList.add("warn");
    if (kind === "onsen") this.toastBanner.classList.add("onsen");
    this.toastBanner.classList.add("visible");
    this.toastTimer = duration;
  }
  updateToast(dt) {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastBanner.classList.remove("visible");
      }
    }
  }
  setMutedIcon(muted) {
    this.muteBtn.textContent = muted ? "\u{1F507}" : "\u{1F50A}";
  }
  showGameOver(reasonJa, state) {
    this.gameoverReason.textContent = reasonJa;
    this.sumScore.textContent = String(state.score);
    this.sumHigh.textContent = String(state.highScore);
    this.sumAcorns.textContent = `${state.player.totalAcorns} \u500B`;
    this.sumDist.textContent = `${state.player.distanceKm.toFixed(1)} km`;
    this.gameoverScreen.classList.remove("hidden");
  }
  sync(state) {
    const isTitle = state.screen === "title";
    const isGameOver = state.screen === "gameover";
    this.titleScreen.classList.toggle("hidden", !isTitle);
    this.uiLayer.classList.toggle("title-mode", isTitle);
    if (!isGameOver) {
      this.gameoverScreen.classList.add("hidden");
    }
    const p = state.player;
    const fuelPct = Math.max(0, Math.min(100, p.fuel));
    const energyPct = Math.max(0, Math.min(100, p.energy));
    this.fuelBar.style.width = `${fuelPct.toFixed(1)}%`;
    this.fuelBar.classList.toggle("low", fuelPct < 24);
    this.energyBar.style.width = `${energyPct.toFixed(1)}%`;
    this.energyBar.classList.toggle("low", energyPct < 24);
    this.speedVal.textContent = String(p.speedKmh);
    this.distVal.textContent = `${p.distanceKm.toFixed(1)} km`;
    this.weatherPill.textContent = WEATHER_LABELS[state.weather];
    this.areaBadge.textContent = p.areaName;
    this.acornVal.textContent = String(p.acorns);
    this.scoreVal.textContent = String(state.score);
    const currentSpec = TIRE_SPECS[p.tireLevel - 1] ?? TIRE_SPECS[0];
    const nextSpec = TIRE_SPECS[p.tireLevel];
    if (nextSpec) {
      const canBuy = p.acorns >= nextSpec.cost;
      this.upgradeTitle.textContent = `\u30BF\u30A4\u30E4 Lv.${p.tireLevel} \u2192 ${nextSpec.nameJa} (\u{1F330}${nextSpec.cost})`;
      this.upgradeSub.textContent = canBuy ? "\u30AF\u30EA\u30C3\u30AF / [U] \u3067\u5F37\u5316\u3067\u304D\u307E\u3059\uFF01" : `\u96E8\u30FB\u6C34\u305F\u307E\u308A\u306E\u3059\u3079\u308A\u8EFD\u6E1B\uFF08\u3042\u3068\u{1F330}${nextSpec.cost - p.acorns}\uFF09`;
      this.upgradeBtn.disabled = !canBuy;
      this.upgradeBtn.classList.toggle("ready", canBuy);
    } else {
      this.upgradeTitle.textContent = `\u30BF\u30A4\u30E4 Lv.${currentSpec.level} ${currentSpec.nameJa}`;
      this.upgradeSub.textContent = "\u96E8\u3067\u3082\u6C34\u305F\u307E\u308A\u3067\u3082\u30D0\u30C3\u30C1\u30EA\uFF01";
      this.upgradeBtn.disabled = true;
      this.upgradeBtn.classList.remove("ready");
    }
  }
};

// src/platform.ts
var SAVE_KEY = "paws_on_the_path_save_v1";
var DEFAULT_SAVE = {
  schemaVersion: 1,
  highScore: 0,
  bestDistanceKm: 0,
  muted: false
};
var memoryFallback = /* @__PURE__ */ new Map();
function readLocalFallback() {
  try {
    const raw = window.localStorage?.getItem(SAVE_KEY) ?? memoryFallback.get(SAVE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    const raw = memoryFallback.get(SAVE_KEY);
    return raw ? JSON.parse(raw) : null;
  }
}
function writeLocalFallback(data) {
  const serialized = JSON.stringify(data);
  memoryFallback.set(SAVE_KEY, serialized);
  try {
    window.localStorage?.setItem(SAVE_KEY, serialized);
  } catch {
  }
}
function hydrateSave(raw) {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SAVE };
  }
  const obj = raw;
  return {
    schemaVersion: 1,
    highScore: Number.isFinite(obj.highScore) ? Math.max(0, Number(obj.highScore)) : 0,
    bestDistanceKm: Number.isFinite(obj.bestDistanceKm) ? Math.max(0, Number(obj.bestDistanceKm)) : 0,
    muted: Boolean(obj.muted)
  };
}
async function loadSaveData() {
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      const result = await Promise.race([
        storage.get(SAVE_KEY),
        new Promise((resolve) => setTimeout(() => resolve(null), 600))
      ]);
      return hydrateSave(result);
    } catch {
      return { ...DEFAULT_SAVE };
    }
  }
  return hydrateSave(readLocalFallback());
}
async function persistSaveData(data) {
  const clean = hydrateSave(data);
  const storage = window.pillowfort?.storage;
  if (storage) {
    try {
      await storage.set(SAVE_KEY, clean);
      return;
    } catch {
    }
  }
  writeLocalFallback(clean);
}
function registerAutoSave(getter) {
  const storage = window.pillowfort?.storage;
  if (storage?.onAutoSave) {
    return storage.onAutoSave(() => ({ [SAVE_KEY]: hydrateSave(getter()) }), {
      intervalMs: 12e3
    });
  }
  return () => {
  };
}
function setTouchControls(active) {
  if (!active) {
    window.pillowfort?.gamepad?.setControls(null);
    return;
  }
  window.pillowfort?.gamepad?.setControls({
    dpad: "arrows",
    a: { label: "\u30D9\u30EB", key: "Space" },
    b: { label: "\u5F37\u5316", key: "U" }
  });
}

// src/traffic.ts
import * as THREE3 from "three";
import { GLTFLoader as GLTFLoader2 } from "three/addons/loaders/GLTFLoader.js";
var PROTOTYPE_CONFIGS = [
  {
    kind: "hatchback",
    url: "assets/models/car_hatchback.glb",
    targetHeight: 1.56,
    halfWidth: 0.86,
    halfLength: 1.72,
    wheelRadius: 0.32,
    headlightX: 0.54,
    headlightY: 0.68,
    headlightZ: -1.68,
    palette: [15780198, 8570024, 15240056, 8698073, 12757208]
  },
  {
    kind: "kei_truck",
    url: "assets/models/car_kei_truck.glb",
    targetHeight: 1.76,
    halfWidth: 0.8,
    halfLength: 1.66,
    wheelRadius: 0.29,
    headlightX: 0.48,
    headlightY: 0.78,
    headlightZ: -1.62,
    palette: [15920608, 11124646, 11060953, 15127475]
  },
  {
    kind: "camper_van",
    url: "assets/models/car_camper_van.glb",
    targetHeight: 2.08,
    halfWidth: 0.9,
    halfLength: 1.96,
    wheelRadius: 0.34,
    headlightX: 0.56,
    headlightY: 0.76,
    headlightZ: -1.94,
    palette: [6795427, 14253396, 14725708, 7773890]
  }
];
var OPPOSING_LANE_CENTER = 2.25;
var OncomingTrafficSystem = class {
  group = new THREE3.Group();
  vehicles = [];
  road;
  loader = new GLTFLoader2();
  prototypes = [];
  beamGeo;
  beamTex;
  nextSpawnTimer = 5;
  kindCounter = 0;
  constructor(road) {
    this.road = road;
    this.beamGeo = new THREE3.ConeGeometry(0.72, 4.8, 18, 1, true);
    this.beamGeo.translate(0, -2.4, 0);
    this.beamGeo.rotateX(Math.PI / 2);
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 64;
    const ctx = canvas.getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, "rgba(255, 246, 210, 0.95)");
    grad.addColorStop(0.35, "rgba(255, 244, 198, 0.48)");
    grad.addColorStop(0.75, "rgba(255, 240, 188, 0.12)");
    grad.addColorStop(1, "rgba(255, 240, 188, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 64);
    this.beamTex = new THREE3.CanvasTexture(canvas);
    this.beamTex.colorSpace = THREE3.SRGBColorSpace;
  }
  async load() {
    const loaded = await Promise.all(
      PROTOTYPE_CONFIGS.map(async (cfg) => {
        const gltf = await this.loader.loadAsync(cfg.url);
        const scene = gltf.scene;
        const box = new THREE3.Box3().setFromObject(scene);
        const size = new THREE3.Vector3();
        box.getSize(size);
        if (size.y > 1e-3) {
          const scale = cfg.targetHeight / size.y;
          scene.scale.multiplyScalar(scale);
        }
        const scaledBox = new THREE3.Box3().setFromObject(scene);
        scene.position.y -= scaledBox.min.y;
        scene.traverse((child) => {
          if (child.isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });
        return {
          kind: cfg.kind,
          scene,
          halfWidth: cfg.halfWidth,
          halfLength: cfg.halfLength,
          wheelRadius: cfg.wheelRadius,
          headlightX: cfg.headlightX,
          headlightY: cfg.headlightY,
          headlightZ: cfg.headlightZ,
          palette: cfg.palette
        };
      })
    );
    this.prototypes = loaded;
  }
  reset() {
    for (const v of this.vehicles) {
      this.disposeVehicle(v);
    }
    this.vehicles.length = 0;
    this.nextSpawnTimer = 5;
    this.kindCounter = 0;
  }
  disposeVehicle(v) {
    this.group.remove(v.root);
    for (const cone of v.beamCones) {
      cone.material.dispose();
    }
    for (const mat of v.headlightMats) {
      mat.dispose();
    }
  }
  spawnAheadOf(playerT, aheadMeters = 122, forcedKindIdx) {
    if (this.prototypes.length === 0) return null;
    const protoIdx = forcedKindIdx !== void 0 ? (forcedKindIdx % this.prototypes.length + this.prototypes.length) % this.prototypes.length : this.kindCounter++ % this.prototypes.length;
    const proto = this.prototypes[protoIdx];
    const spawnT = ((playerT + aheadMeters / this.road.totalLength) % 1 + 1) % 1;
    if (forcedKindIdx === void 0) {
      for (const existing of this.vehicles) {
        const dT = Math.abs((existing.roadT - spawnT + 1.5) % 1 - 0.5);
        if (dT * this.road.totalLength < 105) {
          return null;
        }
      }
    }
    const root = new THREE3.Group();
    root.rotation.order = "YXZ";
    const model = proto.scene.clone(true);
    const tintHex = proto.palette[Math.floor(Math.random() * proto.palette.length)];
    const wheels = [];
    const headlightMats = [];
    model.traverse((obj) => {
      if (obj.name === "Wheel_FL" || obj.name === "Wheel_FR" || obj.name === "Wheel_RL" || obj.name === "Wheel_RR") {
        wheels.push(obj);
      }
      if (obj.isMesh) {
        const mesh = obj;
        const mat = mesh.material;
        if (mat && mat.name === "BodyPaint") {
          const clonedMat = mat.clone();
          clonedMat.color.setHex(tintHex);
          mesh.material = clonedMat;
        } else if (mat && mat.name === "HeadlightMat") {
          const clonedMat = mat.clone();
          clonedMat.emissive.setHex(16773572);
          clonedMat.emissiveIntensity = 0.35;
          mesh.material = clonedMat;
          headlightMats.push(clonedMat);
        }
      }
    });
    root.add(model);
    const beamCones = [];
    for (const side of [-1, 1]) {
      const beamMat = new THREE3.MeshBasicMaterial({
        color: 16774348,
        map: this.beamTex,
        transparent: true,
        opacity: 0,
        blending: THREE3.AdditiveBlending,
        depthWrite: false,
        side: THREE3.FrontSide
      });
      const cone = new THREE3.Mesh(this.beamGeo, beamMat);
      cone.position.set(side * proto.headlightX, proto.headlightY, proto.headlightZ - 0.04);
      cone.rotation.x = -0.05;
      cone.visible = false;
      root.add(cone);
      beamCones.push(cone);
    }
    const lateral = OPPOSING_LANE_CENTER + (Math.random() - 0.5) * 0.24;
    const baseSpeed = 9.8 + Math.random() * 2.6;
    const vehicle = {
      kind: proto.kind,
      root,
      model,
      wheels,
      headlightMats,
      beamCones,
      roadT: spawnT,
      lateral,
      baseSpeed,
      currentSpeed: baseSpeed,
      halfWidth: proto.halfWidth,
      halfLength: proto.halfLength,
      wheelRadius: proto.wheelRadius,
      wheelSpin: 0,
      position: new THREE3.Vector3(),
      forward: new THREE3.Vector3(0, 0, 1),
      right: new THREE3.Vector3(-1, 0, 0),
      hitCooldown: 0,
      brakeTimer: 0,
      flashTimer: 0,
      bobPhase: Math.random() * Math.PI * 2
    };
    this.syncVehicleTransform(vehicle, 0);
    this.group.add(root);
    this.vehicles.push(vehicle);
    return vehicle;
  }
  flashNearbyHeadlights(bikePos) {
    for (const v of this.vehicles) {
      if (v.position.distanceTo(bikePos) < 34) {
        v.flashTimer = 0.6;
      }
    }
  }
  update(dt, elapsed, playerPos, weather, isPlaying) {
    const nearest = this.road.getNearestSample(playerPos.x, playerPos.z);
    const playerT = nearest.sample.t;
    if (isPlaying && this.prototypes.length > 0) {
      this.nextSpawnTimer -= dt;
      if (this.nextSpawnTimer <= 0) {
        if (this.vehicles.length < 2) {
          const spawnDist = 115 + Math.random() * 22;
          this.spawnAheadOf(playerT, spawnDist);
        }
        this.nextSpawnTimer = 9 + Math.random() * 8;
      }
    }
    const weatherSpeedMult = weather === "fog" ? 0.82 : weather === "rain" ? 0.88 : 1;
    const baseEmissive = weather === "fog" ? 3.2 : weather === "rain" ? 2.2 : 0.3;
    const baseBeamOpacity = weather === "fog" ? 0.48 : weather === "rain" ? 0.32 : 0;
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.hitCooldown > 0) v.hitCooldown = Math.max(0, v.hitCooldown - dt);
      if (v.brakeTimer > 0) v.brakeTimer = Math.max(0, v.brakeTimer - dt);
      if (v.flashTimer > 0) v.flashTimer = Math.max(0, v.flashTimer - dt);
      const targetSpeed = v.baseSpeed * weatherSpeedMult * (v.brakeTimer > 0 ? 0.42 : 1);
      v.currentSpeed = THREE3.MathUtils.lerp(v.currentSpeed, targetSpeed, Math.min(1, dt * 4.5));
      v.roadT = ((v.roadT - v.currentSpeed / this.road.totalLength * dt) % 1 + 1) % 1;
      v.wheelSpin += v.currentSpeed / v.wheelRadius * dt;
      this.syncVehicleTransform(v, elapsed);
      const flashBoost = v.flashTimer > 0 && Math.sin(v.flashTimer * 28) > 0 ? 2.2 : 0;
      const emissiveTarget = baseEmissive + flashBoost;
      for (const mat of v.headlightMats) {
        mat.emissiveIntensity = THREE3.MathUtils.lerp(mat.emissiveIntensity, emissiveTarget, Math.min(1, dt * 6));
      }
      const beamTarget = Math.min(0.32, baseBeamOpacity + (flashBoost > 0 ? 0.12 : 0));
      for (const cone of v.beamCones) {
        const mat = cone.material;
        mat.opacity = THREE3.MathUtils.lerp(mat.opacity, beamTarget, Math.min(1, dt * 5));
        cone.visible = mat.opacity > 0.015;
      }
      const deltaT = (v.roadT - playerT + 1.5) % 1 - 0.5;
      const signedAheadMeters = deltaT * this.road.totalLength;
      if (signedAheadMeters < -42 || signedAheadMeters > 195) {
        this.disposeVehicle(v);
        this.vehicles.splice(i, 1);
      }
    }
  }
  syncVehicleTransform(v, elapsed) {
    const stepT = 2.2 / this.road.totalLength;
    const nowInfo = this.road.getPointOnRoad(v.roadT, v.lateral);
    const aheadInfo = this.road.getPointOnRoad(v.roadT - stepT, v.lateral);
    v.position.copy(nowInfo.position);
    v.root.position.copy(v.position);
    const dir = aheadInfo.position.clone().sub(nowInfo.position);
    const horiz = Math.hypot(dir.x, dir.z);
    if (horiz > 1e-3) {
      v.forward.copy(dir).normalize();
      v.right.crossVectors(v.forward, new THREE3.Vector3(0, 1, 0)).normalize();
      v.root.rotation.y = Math.atan2(-dir.x, -dir.z);
      v.root.rotation.x = THREE3.MathUtils.clamp(Math.atan2(dir.y, horiz), -0.25, 0.25);
    }
    v.model.position.y = Math.sin(elapsed * 11 + v.bobPhase) * 0.014;
    for (const w of v.wheels) {
      w.rotation.x = -v.wheelSpin;
    }
  }
  checkBikeCollision(bikePos, bikeRadius = 0.68) {
    for (const v of this.vehicles) {
      if (v.hitCooldown > 0) continue;
      const relX = bikePos.x - v.position.x;
      const relZ = bikePos.z - v.position.z;
      if (relX * relX + relZ * relZ > 16) continue;
      const localX = relX * v.right.x + relZ * v.right.z;
      const localZ = relX * v.forward.x + relZ * v.forward.z;
      const clampedX = THREE3.MathUtils.clamp(localX, -v.halfWidth, v.halfWidth);
      const clampedZ = THREE3.MathUtils.clamp(localZ, -v.halfLength, v.halfLength);
      const dx = localX - clampedX;
      const dz = localZ - clampedZ;
      const distSq = dx * dx + dz * dz;
      if (distSq < bikeRadius * bikeRadius) {
        v.hitCooldown = 1.65;
        v.brakeTimer = 0.9;
        v.flashTimer = 0.65;
        let nxLocal = 0;
        let nzLocal = 0;
        let pushDist = 0;
        if (distSq > 1e-4) {
          const dist = Math.sqrt(distSq);
          nxLocal = dx / dist;
          nzLocal = dz / dist;
          pushDist = bikeRadius - dist + 0.35;
        } else {
          nxLocal = 1;
          nzLocal = 0.35;
          const len = Math.hypot(nxLocal, nzLocal);
          nxLocal /= len;
          nzLocal /= len;
          pushDist = v.halfWidth - Math.abs(localX) + bikeRadius + 0.35;
        }
        let normalX = nxLocal * v.right.x + nzLocal * v.forward.x;
        let normalZ = nxLocal * v.right.z + nzLocal * v.forward.z;
        const nLen = Math.hypot(normalX, normalZ) || 1;
        normalX /= nLen;
        normalZ /= nLen;
        return {
          vehicle: v,
          separationX: normalX * pushDist,
          separationZ: normalZ * pushDist,
          normalX,
          normalZ
        };
      }
    }
    return null;
  }
};

// src/weather.ts
import * as THREE4 from "three";
var WEATHER_PRESETS = {
  clear: {
    sky: new THREE4.Color(10212072),
    fogColor: new THREE4.Color(14281688),
    fogDensity: 38e-4,
    sunColor: new THREE4.Color(16773584),
    sunIntensity: 3.1,
    hemiSky: new THREE4.Color(12379127),
    hemiGround: new THREE4.Color(8228696),
    hemiIntensity: 1.55,
    roadRoughness: 0.85
  },
  rain: {
    sky: new THREE4.Color(8164259),
    fogColor: new THREE4.Color(9610931),
    fogDensity: 85e-4,
    sunColor: new THREE4.Color(13820400),
    sunIntensity: 1.45,
    hemiSky: new THREE4.Color(10467015),
    hemiGround: new THREE4.Color(5924946),
    hemiIntensity: 1.35,
    roadRoughness: 0.34
  },
  fog: {
    sky: new THREE4.Color(14213336),
    fogColor: new THREE4.Color(14542558),
    fogDensity: 0.0225,
    sunColor: new THREE4.Color(16247506),
    sunIntensity: 1.65,
    hemiSky: new THREE4.Color(14477023),
    hemiGround: new THREE4.Color(8292978),
    hemiIntensity: 1.45,
    roadRoughness: 0.7
  }
};
var WEATHER_SEQUENCE = ["clear", "rain", "clear", "fog"];
var WeatherSystem = class {
  current = "clear";
  wetness = 0;
  // 0 = dry, 1 = soaked
  cycleIdx = 0;
  timer = 0;
  phaseDuration = 36;
  // seconds per weather phase
  scene;
  sun;
  hemi;
  fog;
  roadMat;
  rainLines;
  rainMat;
  rainPositions;
  rainCount = 520;
  rainOpacity = 0;
  onChange;
  constructor(scene, sun, hemi, roadMat, onChange) {
    this.scene = scene;
    this.sun = sun;
    this.hemi = hemi;
    this.roadMat = roadMat;
    this.onChange = onChange;
    const preset = WEATHER_PRESETS.clear;
    this.scene.background = preset.sky.clone();
    this.fog = new THREE4.FogExp2(preset.fogColor.getHex(), preset.fogDensity);
    this.scene.fog = this.fog;
    const geo = new THREE4.BufferGeometry();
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
    geo.setAttribute("position", new THREE4.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE4.LineBasicMaterial({
      color: 14413567,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    this.rainLines = new THREE4.LineSegments(geo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
  }
  reset() {
    this.cycleIdx = 0;
    this.timer = 0;
    this.setWeather("clear", true);
  }
  setWeather(weather, immediate = false) {
    const changed = this.current !== weather;
    this.current = weather;
    this.timer = 0;
    if (immediate) {
      const p = WEATHER_PRESETS[weather];
      this.scene.background.copy(p.sky);
      this.fog.color.copy(p.fogColor);
      this.fog.density = p.fogDensity;
      this.sun.color.copy(p.sunColor);
      this.sun.intensity = p.sunIntensity;
      this.hemi.color.copy(p.hemiSky);
      this.hemi.groundColor.copy(p.hemiGround);
      this.hemi.intensity = p.hemiIntensity;
      this.roadMat.roughness = p.roadRoughness;
      this.wetness = weather === "rain" ? 1 : 0;
      this.rainOpacity = weather === "rain" ? 0.55 : 0;
      this.rainMat.opacity = this.rainOpacity;
    }
    if (changed && this.onChange) {
      this.onChange(weather);
    }
  }
  update(dt, focusPos, autoCycle) {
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
    this.scene.background.lerp(target.sky, rate);
    this.fog.color.lerp(target.fogColor, rate);
    this.fog.density = THREE4.MathUtils.lerp(this.fog.density, target.fogDensity, rate);
    this.sun.color.lerp(target.sunColor, rate);
    this.sun.intensity = THREE4.MathUtils.lerp(this.sun.intensity, target.sunIntensity, rate);
    this.hemi.color.lerp(target.hemiSky, rate);
    this.hemi.groundColor.lerp(target.hemiGround, rate);
    this.hemi.intensity = THREE4.MathUtils.lerp(this.hemi.intensity, target.hemiIntensity, rate);
    this.roadMat.roughness = THREE4.MathUtils.lerp(this.roadMat.roughness, target.roadRoughness, rate);
    const targetWet = this.current === "rain" ? 1 : 0;
    this.wetness = THREE4.MathUtils.lerp(this.wetness, targetWet, dt * 0.45);
    const targetRainOp = this.current === "rain" ? 0.55 : 0;
    this.rainOpacity = THREE4.MathUtils.lerp(this.rainOpacity, targetRainOp, dt * 1.4);
    this.rainMat.opacity = this.rainOpacity;
    this.rainLines.visible = this.rainOpacity > 0.02;
    if (this.rainLines.visible) {
      this.rainLines.position.set(focusPos.x, focusPos.y, focusPos.z);
      const posAttr = this.rainLines.geometry.attributes.position;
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
};

// src/world.ts
import * as THREE5 from "three";
import { GLTFLoader as GLTFLoader3 } from "three/addons/loaders/GLTFLoader.js";
function groundAndShadow(obj, targetHeight) {
  const box = new THREE5.Box3().setFromObject(obj);
  const size = new THREE5.Vector3();
  box.getSize(size);
  if (targetHeight && size.y > 1e-3) {
    const scale = targetHeight / size.y;
    obj.scale.multiplyScalar(scale);
  }
  const scaledBox = new THREE5.Box3().setFromObject(obj);
  obj.position.y -= scaledBox.min.y;
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return obj;
}
var ScenicWorld = class {
  group = new THREE5.Group();
  acorns = [];
  hedgehogs = [];
  spots = [];
  puddles = [];
  road;
  loader = new GLTFLoader3();
  constructor(road) {
    this.road = road;
  }
  async populate() {
    const [pineGltf, autumnGltf, acornGltf, hogGltf, onsenGltf, restGltf] = await Promise.all([
      this.loader.loadAsync("assets/models/pine_tree.glb"),
      this.loader.loadAsync("assets/models/autumn_tree.glb"),
      this.loader.loadAsync("assets/models/golden_acorn.glb"),
      this.loader.loadAsync("assets/models/hedgehog.glb"),
      this.loader.loadAsync("assets/models/onsen_spot.glb"),
      this.loader.loadAsync("assets/models/rest_stop.glb")
    ]);
    const pineProto = groundAndShadow(pineGltf.scene, 7.2);
    const autumnProto = groundAndShadow(autumnGltf.scene, 6.2);
    const acornProto = groundAndShadow(acornGltf.scene, 0.95);
    const hogProto = groundAndShadow(hogGltf.scene, 0.72);
    const onsenProto = groundAndShadow(onsenGltf.scene, 3.8);
    const restProto = groundAndShadow(restGltf.scene, 4.2);
    this.placeServiceSpots(onsenProto, restProto);
    this.placeTrees(pineProto, autumnProto);
    this.placeMileposts();
    this.placeAcorns(acornProto);
    this.placeHedgehogs(hogProto);
    this.placePuddles();
  }
  placeServiceSpots(onsenProto, restProto) {
    const restConfigs = [
      { t: 0.14, side: 1, nameJa: "\u6728\u6F0F\u308C\u65E5 \u4F11\u61A9\u6240" },
      { t: 0.54, side: -1, nameJa: "\u5CE0\u306E\u7D66\u6CB9\u30B9\u30BF\u30F3\u30C9" },
      { t: 0.86, side: 1, nameJa: "\u3069\u3093\u3050\u308A\u8336\u5C4B \u4F11\u61A9\u6240" }
    ];
    const onsenConfigs = [
      { t: 0.34, side: 1, nameJa: "\u305B\u305B\u3089\u304E\u9732\u5929\u6E29\u6CC9" },
      { t: 0.68, side: -1, nameJa: "\u898B\u6674\u3089\u3057\u306E\u6E6F" },
      { t: 0.94, side: -1, nameJa: "\u68EE\u304B\u3052\u6E29\u6CC9" }
    ];
    const ringGeo = new THREE5.RingGeometry(3.4, 3.85, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const steamGeo = new THREE5.SphereGeometry(0.42, 8, 6);
    const steamMat = new THREE5.MeshBasicMaterial({
      color: 16777215,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });
    for (const cfg of restConfigs) {
      const roadInfo = this.road.getPointOnRoad(cfg.t, cfg.side * 8.8);
      const zoneInfo = this.road.getPointOnRoad(cfg.t, cfg.side * 4.4);
      const model = restProto.clone(true);
      model.position.copy(roadInfo.position);
      const faceDir = roadInfo.right.clone().multiplyScalar(-cfg.side);
      model.rotation.y = Math.atan2(faceDir.x, faceDir.z);
      this.group.add(model);
      const ringMat = new THREE5.MeshBasicMaterial({
        color: 15775034,
        transparent: true,
        opacity: 0.55,
        side: THREE5.DoubleSide
      });
      const ring = new THREE5.Mesh(ringGeo, ringMat);
      ring.position.set(zoneInfo.position.x, zoneInfo.position.y + 0.08, zoneInfo.position.z);
      this.group.add(ring);
      this.spots.push({
        kind: "rest",
        nameJa: cfg.nameJa,
        position: roadInfo.position.clone(),
        zoneCenter: zoneInfo.position.clone(),
        radius: 5.8,
        roadT: cfg.t
      });
    }
    for (const cfg of onsenConfigs) {
      const roadInfo = this.road.getPointOnRoad(cfg.t, cfg.side * 9.5);
      const zoneInfo = this.road.getPointOnRoad(cfg.t, cfg.side * 4.8);
      const model = onsenProto.clone(true);
      model.position.copy(roadInfo.position);
      const faceDir = roadInfo.right.clone().multiplyScalar(-cfg.side);
      model.rotation.y = Math.atan2(faceDir.x, faceDir.z);
      this.group.add(model);
      const ringMat = new THREE5.MeshBasicMaterial({
        color: 4569292,
        transparent: true,
        opacity: 0.55,
        side: THREE5.DoubleSide
      });
      const ring = new THREE5.Mesh(ringGeo, ringMat);
      ring.position.set(zoneInfo.position.x, zoneInfo.position.y + 0.08, zoneInfo.position.z);
      this.group.add(ring);
      const steamParticles = [];
      for (let i = 0; i < 8; i++) {
        const puff = new THREE5.Mesh(steamGeo, steamMat.clone());
        const angle = i / 8 * Math.PI * 2;
        const rad = 0.6 + i % 3 * 0.55;
        const offset = new THREE5.Vector3(Math.cos(angle) * rad, 0.8, Math.sin(angle) * rad);
        puff.position.copy(roadInfo.position).add(offset);
        this.group.add(puff);
        steamParticles.push({
          mesh: puff,
          offset,
          phase: i / 8 * Math.PI * 2,
          speed: 0.65 + i % 3 * 0.18
        });
      }
      this.spots.push({
        kind: "onsen",
        nameJa: cfg.nameJa,
        position: roadInfo.position.clone(),
        zoneCenter: zoneInfo.position.clone(),
        radius: 6.2,
        roadT: cfg.t,
        steamParticles
      });
    }
  }
  placeTrees(pineProto, autumnProto) {
    let seed = 1337;
    const rand = () => {
      seed = seed * 16807 % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const placed = [];
    for (let i = 0; i < 240; i++) {
      const x = (rand() - 0.5) * 490;
      const z = (rand() - 0.5) * 430;
      const nearest = this.road.getNearestSample(x, z);
      if (nearest.dist < 13.5) continue;
      let tooCloseToSpot = false;
      for (const s of this.spots) {
        if (Math.hypot(x - s.position.x, z - s.position.z) < 12.5) {
          tooCloseToSpot = true;
          break;
        }
      }
      if (tooCloseToSpot) continue;
      let tooCloseToTree = false;
      for (const p of placed) {
        if (Math.hypot(x - p.x, z - p.z) < 7.5) {
          tooCloseToTree = true;
          break;
        }
      }
      if (tooCloseToTree) continue;
      const y = this.road.computeTerrainHeight(x, z);
      const isAutumn = rand() < 0.36;
      const tree = (isAutumn ? autumnProto : pineProto).clone(true);
      const scale = 0.8 + rand() * 0.55;
      tree.scale.multiplyScalar(scale);
      tree.position.set(x, y - 0.12, z);
      tree.rotation.y = rand() * Math.PI * 2;
      this.group.add(tree);
      placed.push(new THREE5.Vector3(x, y, z));
    }
  }
  placeMileposts() {
    const postGeo = new THREE5.CylinderGeometry(0.11, 0.13, 1.15, 7);
    const postMat = new THREE5.MeshStandardMaterial({ color: 8147763, roughness: 0.85 });
    const capGeo = new THREE5.SphereGeometry(0.13, 8, 6);
    const capMat = new THREE5.MeshStandardMaterial({
      color: 16245672,
      emissive: 14264372,
      emissiveIntensity: 0.35,
      roughness: 0.4
    });
    const count = 48;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const side = i % 2 === 0 ? 1 : -1;
      const info = this.road.getPointOnRoad(t, side * (ROAD_WIDTH * 0.5 + 1.05));
      let skip = false;
      for (const s of this.spots) {
        if (info.position.distanceTo(s.zoneCenter) < 8.5) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
      const post = new THREE5.Mesh(postGeo, postMat);
      post.position.set(info.position.x, info.position.y + 0.55, info.position.z);
      post.castShadow = true;
      this.group.add(post);
      const cap = new THREE5.Mesh(capGeo, capMat);
      cap.position.set(info.position.x, info.position.y + 1.15, info.position.z);
      this.group.add(cap);
    }
  }
  placeAcorns(acornProto) {
    const count = 36;
    for (let i = 0; i < count; i++) {
      const t = (0.025 + i / count * 0.96) % 1;
      const laneOffsets = [-2.6, 0, 2.6, -1.8, 1.8];
      const lat = laneOffsets[i % laneOffsets.length];
      const info = this.road.getPointOnRoad(t, lat);
      const mesh = acornProto.clone(true);
      const baseY = info.position.y + 0.65;
      mesh.position.set(info.position.x, baseY, info.position.z);
      this.group.add(mesh);
      this.acorns.push({
        mesh,
        baseY,
        position: new THREE5.Vector3(info.position.x, baseY, info.position.z),
        collected: false,
        respawnTimer: 0,
        phase: i * 0.7
      });
    }
  }
  placeHedgehogs(hogProto) {
    const tList = [0.09, 0.19, 0.28, 0.39, 0.49, 0.6, 0.72, 0.81, 0.9, 0.96];
    for (let i = 0; i < tList.length; i++) {
      const roadT = tList[i];
      const lateral = i % 2 === 0 ? -3.4 : 3.4;
      const info = this.road.getPointOnRoad(roadT, lateral);
      const mesh = hogProto.clone(true);
      mesh.position.copy(info.position);
      this.group.add(mesh);
      this.hedgehogs.push({
        mesh,
        roadT,
        lateral,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 1.05 + i % 3 * 0.25,
        maxLateral: ROAD_WIDTH * 0.46,
        pauseTimer: 0,
        bumpCooldown: 0,
        wobblePhase: i * 1.1
      });
    }
  }
  placePuddles() {
    const puddleGeo = new THREE5.CircleGeometry(1, 20);
    puddleGeo.rotateX(-Math.PI / 2);
    const count = 18;
    for (let i = 0; i < count; i++) {
      const t = (0.055 + i / count * 0.92) % 1;
      const lat = (i % 3 - 1) * 1.95;
      const info = this.road.getPointOnRoad(t, lat);
      const baseRadius = 1.9 + i % 3 * 0.55;
      const mat = new THREE5.MeshStandardMaterial({
        color: 4945039,
        roughness: 0.08,
        metalness: 0.45,
        transparent: true,
        opacity: 0.62
      });
      const mesh = new THREE5.Mesh(puddleGeo, mat);
      mesh.position.set(info.position.x, info.position.y + 0.09, info.position.z);
      mesh.scale.set(baseRadius * 0.45, 1, baseRadius * 0.45);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.puddles.push({
        mesh,
        position: info.position.clone(),
        baseRadius,
        activeRadius: baseRadius * 0.45
      });
    }
  }
  resetEntities() {
    for (const a of this.acorns) {
      a.collected = false;
      a.respawnTimer = 0;
      a.mesh.visible = true;
    }
    for (const h of this.hedgehogs) {
      h.pauseTimer = 0;
      h.bumpCooldown = 0;
    }
  }
  update(dt, elapsed, wetness) {
    for (const a of this.acorns) {
      if (a.collected) {
        a.respawnTimer -= dt;
        if (a.respawnTimer <= 0) {
          a.collected = false;
          a.mesh.visible = true;
        }
        continue;
      }
      a.mesh.rotation.y = elapsed * 2.1 + a.phase;
      a.mesh.position.y = a.baseY + Math.sin(elapsed * 2.8 + a.phase) * 0.16;
    }
    for (const h of this.hedgehogs) {
      if (h.bumpCooldown > 0) h.bumpCooldown -= dt;
      if (h.pauseTimer > 0) {
        h.pauseTimer -= dt;
        h.mesh.position.y = this.road.getPointOnRoad(h.roadT, h.lateral).position.y + Math.abs(Math.sin(elapsed * 12)) * 0.14;
        continue;
      }
      h.lateral += h.dir * h.speed * dt;
      if (h.lateral > h.maxLateral) {
        h.lateral = h.maxLateral;
        h.dir = -1;
      } else if (h.lateral < -h.maxLateral) {
        h.lateral = -h.maxLateral;
        h.dir = 1;
      }
      const info = this.road.getPointOnRoad(h.roadT, h.lateral);
      h.mesh.position.copy(info.position);
      const moveDir = info.right.clone().multiplyScalar(h.dir);
      h.mesh.rotation.y = Math.atan2(moveDir.x, moveDir.z) + Math.PI;
      h.wobblePhase += dt * 9;
      h.mesh.rotation.z = Math.sin(h.wobblePhase) * 0.08;
    }
    for (const spot of this.spots) {
      if (!spot.steamParticles) continue;
      for (const p of spot.steamParticles) {
        const cycle = (elapsed * p.speed + p.phase) % 1;
        p.mesh.position.set(
          spot.position.x + p.offset.x + Math.sin(elapsed * 1.4 + p.phase) * 0.3,
          spot.position.y + 0.5 + cycle * 3.4,
          spot.position.z + p.offset.z
        );
        const s = 0.55 + cycle * 1.25;
        p.mesh.scale.setScalar(s);
        const mat = p.mesh.material;
        mat.opacity = Math.sin(cycle * Math.PI) * 0.42;
      }
    }
    const puddleFactor = THREE5.MathUtils.lerp(0.32, 1.15, wetness);
    for (const pud of this.puddles) {
      const targetR = pud.baseRadius * puddleFactor;
      pud.activeRadius = THREE5.MathUtils.lerp(pud.activeRadius, targetR, Math.min(1, dt * 1.2));
      pud.mesh.scale.set(pud.activeRadius, 1, pud.activeRadius * 0.78);
      const mat = pud.mesh.material;
      mat.opacity = THREE5.MathUtils.lerp(0.28, 0.78, wetness);
    }
  }
};

// src/main.ts
var PawsOnThePathGame = class {
  canvas;
  renderer;
  scene;
  camera;
  timer = new THREE6.Timer();
  sunLight;
  hemiLight;
  road;
  world;
  traffic;
  weather;
  bike;
  audio = new AudioManager();
  hud;
  keys = /* @__PURE__ */ new Set();
  screen = "title";
  paused = false;
  elapsed = 0;
  score = 0;
  acorns = 0;
  totalAcorns = 0;
  undeliveredAcorns = 0;
  lastAreaName = "\u6728\u6F0F\u308C\u65E5\u306E\u68EE";
  activeSpotToastCooldown = 0;
  bellCooldown = 0;
  saveData = { schemaVersion: 1, highScore: 0, bestDistanceKm: 0, muted: false };
  cameraPos = new THREE6.Vector3();
  cameraLook = new THREE6.Vector3();
  cameraYawOffset = 0;
  cameraPitchOffset = 0;
  isDraggingCamera = false;
  lastMouseX = 0;
  lastMouseY = 0;
  cameraReturnDelay = 0;
  ready = false;
  constructor() {
    this.canvas = document.getElementById("game-canvas");
    this.renderer = new THREE6.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE6.SRGBColorSpace;
    this.renderer.toneMapping = THREE6.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE6.PCFShadowMap;
    this.scene = new THREE6.Scene();
    this.camera = new THREE6.PerspectiveCamera(56, window.innerWidth / Math.max(1, window.innerHeight), 0.2, 420);
    this.hemiLight = new THREE6.HemisphereLight(12379127, 8228696, 1.55);
    this.scene.add(this.hemiLight);
    this.sunLight = new THREE6.DirectionalLight(16773584, 3.1);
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
    this.sunLight.shadow.bias = -5e-4;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.hud = new CozyHud({
      onStart: () => this.startGame(),
      onRestart: () => this.startGame(),
      onUpgradeTire: () => this.tryUpgradeTire(),
      onToggleMute: () => this.toggleMute()
    });
    this.bindEvents();
    this.handleResize();
    this.initAsync();
  }
  async initAsync() {
    loadSaveData().then((loaded) => {
      this.saveData = loaded;
      this.audio.setMuted(loaded.muted);
      this.hud.setMutedIcon(loaded.muted);
    });
    const texLoader = new THREE6.TextureLoader();
    const [roadTex, grassTex] = await Promise.all([
      texLoader.loadAsync("assets/textures/road_albedo.png"),
      texLoader.loadAsync("assets/textures/grass_albedo.png")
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
        if (this.screen !== "playing") return;
        if (newWeather === "rain") {
          this.hud.showToast("\u2602 \u96E8\u304C\u964D\u3063\u3066\u304D\u307E\u3057\u305F\u3002\u6C34\u305F\u307E\u308A\u306B\u6C17\u3092\u3064\u3051\u3066\uFF01", "normal", 3.6);
        } else if (newWeather === "fog") {
          this.hud.showToast("\u2601 \u9727\u304C\u51FA\u3066\u304D\u307E\u3057\u305F\u3002\u30E9\u30A4\u30C8\u3092\u70B9\u706F\u3057\u3066\u5B89\u5168\u904B\u8EE2\uFF01", "normal", 3.6);
        } else {
          this.hud.showToast("\u2600 \u3059\u3063\u304D\u308A\u6674\u308C\u307E\u3057\u305F\uFF01\u6C17\u6301\u3061\u3044\u3044\u30C4\u30FC\u30EA\u30F3\u30B0\u65E5\u548C\uFF01", "normal", 3);
        }
      }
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
      bestDistanceKm: Math.max(this.saveData.bestDistanceKm, this.bike.distanceM / 1e3),
      muted: this.audio.isMuted()
    }));
    this.hud.sync(this.buildStateSnapshot());
    requestAnimationFrame((t) => this.loop(t));
  }
  bindEvents() {
    window.addEventListener("resize", () => this.handleResize());
    this.canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.paused = true;
    });
    this.canvas.addEventListener("webglcontextrestored", () => {
      this.paused = false;
    });
    window.addEventListener("keydown", (e) => {
      this.keys.add(e.code);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
      }
      if (this.screen === "playing") {
        if (e.code === "Space") this.ringBell();
        if (e.code === "KeyU") this.tryUpgradeTire();
      } else if (this.screen === "title" && (e.code === "Enter" || e.code === "Space")) {
        this.startGame();
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });
    const endCameraDrag = () => {
      if (!this.isDraggingCamera) return;
      this.isDraggingCamera = false;
      this.canvas.classList.remove("dragging");
    };
    this.canvas.addEventListener("mousedown", (e) => {
      if (e.button !== 0 || this.screen !== "playing" || !this.ready) return;
      this.isDraggingCamera = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.cameraReturnDelay = 1.6;
      this.canvas.classList.add("dragging");
    });
    window.addEventListener("mousemove", (e) => {
      if (!this.isDraggingCamera) return;
      if ((e.buttons & 1) === 0 || this.screen !== "playing") {
        endCameraDrag();
        return;
      }
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      const yawSensitivity = 65e-4;
      const pitchSensitivity = 45e-4;
      this.cameraYawOffset -= dx * yawSensitivity;
      this.cameraYawOffset = ((this.cameraYawOffset + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      this.cameraPitchOffset = THREE6.MathUtils.clamp(this.cameraPitchOffset + dy * pitchSensitivity, -0.24, 0.84);
      this.cameraReturnDelay = 1.6;
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 0) {
        endCameraDrag();
      }
    });
    window.addEventListener("blur", endCameraDrag);
  }
  handleResize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 66 : 56;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }
  startGame() {
    this.audio.unlock();
    if (!this.ready) return;
    this.screen = "playing";
    this.paused = false;
    this.score = 0;
    this.acorns = 0;
    this.totalAcorns = 0;
    this.undeliveredAcorns = 0;
    this.lastAreaName = "\u6728\u6F0F\u308C\u65E5\u306E\u68EE";
    this.activeSpotToastCooldown = 0;
    this.bike.resetToStart();
    this.world.resetEntities();
    this.traffic.reset();
    this.weather.reset();
    this.snapCameraBehindBike();
    setTouchControls(true);
    this.audio.playSfx("checkpoint", 0.6);
    this.hud.showToast("\u{1F6F5} \u51FA\u767A\uFF01\u5DE6\u5074\u3092\u8D70\u3063\u3066\u91D1\u306E\u3069\u3093\u3050\u308A\u3092\u96C6\u3081\u3088\u3046", "normal", 3.4);
    this.hud.sync(this.buildStateSnapshot());
  }
  toggleMute() {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    this.saveData.muted = next;
    this.hud.setMutedIcon(next);
    persistSaveData(this.saveData);
  }
  tryUpgradeTire() {
    if (this.screen !== "playing" || !this.ready) return;
    const nextSpec = TIRE_SPECS[this.bike.tireLevel];
    if (!nextSpec) return;
    if (this.acorns < nextSpec.cost) {
      this.hud.showToast(`\u{1F330} \u91D1\u306E\u3069\u3093\u3050\u308A\u304C \u3042\u3068${nextSpec.cost - this.acorns}\u500B \u5FC5\u8981\u3067\u3059`, "warn", 2.2);
      return;
    }
    this.acorns -= nextSpec.cost;
    this.bike.upgradeTires();
    this.score += 250;
    this.audio.playSfx("upgrade", 0.8);
    this.hud.showToast(`\u{1F6DE} ${nextSpec.nameJa}\u306B\u5F37\u5316\u3057\u307E\u3057\u305F\uFF01\u96E8\u9053\u3082\u30E9\u30AF\u30E9\u30AF\uFF01`, "normal", 3.5);
    this.hud.sync(this.buildStateSnapshot());
  }
  ringBell() {
    if (this.bellCooldown > 0) return;
    this.bellCooldown = 0.65;
    this.audio.playSfx("bell", 0.7);
    for (const h of this.world.hedgehogs) {
      const dist = h.mesh.position.distanceTo(this.bike.position);
      if (dist < 14) {
        h.pauseTimer = 3.2;
      }
    }
    this.traffic.flashNearbyHeadlights(this.bike.position);
  }
  readDriveInput() {
    let throttle = 0;
    let steer = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) throttle += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) throttle -= 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) steer -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) steer += 1;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      if (Math.abs(pad.axes[0] ?? 0) > 0.18) {
        steer = THREE6.MathUtils.clamp(pad.axes[0], -1, 1);
      }
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (rt > 0.1 || lt > 0.1) {
        throttle = rt - lt;
      } else if (Math.abs(pad.axes[1] ?? 0) > 0.18) {
        throttle = THREE6.MathUtils.clamp(-pad.axes[1], -1, 1);
      }
      if (pad.buttons[0]?.pressed) this.ringBell();
      if (pad.buttons[3]?.pressed) this.tryUpgradeTire();
      break;
    }
    return {
      throttle: THREE6.MathUtils.clamp(throttle, -1, 1),
      steer: THREE6.MathUtils.clamp(steer, -1, 1)
    };
  }
  stepSimulation(dt) {
    if (!this.ready || this.paused) return;
    this.elapsed += dt;
    this.hud.updateToast(dt);
    if (this.bellCooldown > 0) this.bellCooldown -= dt;
    if (this.activeSpotToastCooldown > 0) this.activeSpotToastCooldown -= dt;
    const isPlaying = this.screen === "playing";
    this.weather.update(dt, this.bike.position, isPlaying);
    this.world.update(dt, this.elapsed, this.weather.wetness);
    this.traffic.update(dt, this.elapsed, this.bike.position, this.weather.current, isPlaying);
    if (isPlaying) {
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
        this.audio.playSfx("splash", 0.45);
      });
      this.checkWorldInteractions(dt);
      this.updateChaseCamera(dt);
      if ((this.bike.fuel <= 0 || this.bike.energy <= 0) && Math.abs(this.bike.speed) < 0.35) {
        this.triggerGameOver(
          this.bike.fuel <= 0 ? "\u71C3\u6599\u304C\u304B\u3089\u3063\u307D\u306B\u306A\u3063\u305F\u306E\u3067\u3001\u9053\u7AEF\u3067\u3072\u3068\u4F11\u307F\u3067\u3059\u3002" : "\u3061\u3087\u3063\u3068\u75B2\u308C\u3066\u3057\u307E\u3063\u305F\u306E\u3067\u3001\u6E29\u6CC9\u3092\u601D\u3044\u6D6E\u304B\u3079\u306A\u304C\u3089\u3072\u3068\u4F11\u307F\u3067\u3059\u3002"
        );
      }
    } else if (this.screen === "title") {
      const angle = this.elapsed * 0.28 + 0.55;
      const radius = 5.4;
      const targetPos = new THREE6.Vector3(
        this.bike.position.x + Math.sin(angle) * radius,
        this.bike.position.y + 2.4,
        this.bike.position.z + Math.cos(angle) * radius
      );
      this.camera.position.copy(targetPos);
      this.camera.lookAt(this.bike.position.x, this.bike.position.y + 1.05, this.bike.position.z);
    }
    this.sunLight.position.set(
      this.bike.position.x + 24,
      this.bike.position.y + 38,
      this.bike.position.z + 20
    );
    this.sunLight.target.position.copy(this.bike.position);
    this.audio.updateContinuous(Math.abs(this.bike.speed) / 16.5, this.weather.current, isPlaying);
    if (window.game) {
      window.game.state = this.buildStateSnapshot();
    }
    this.hud.sync(this.buildStateSnapshot());
  }
  checkWorldInteractions(dt) {
    const bp = this.bike.position;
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
        this.audio.playSfx("acorn", 0.7);
      }
    }
    for (const h of this.world.hedgehogs) {
      if (h.bumpCooldown > 0) continue;
      const dx = bp.x - h.mesh.position.x;
      const dz = bp.z - h.mesh.position.z;
      if (dx * dx + dz * dz < 1.35 * 1.35) {
        h.bumpCooldown = 2;
        h.pauseTimer = 2;
        this.bike.applyBumpBounce();
        this.audio.playSfx("bump", 0.7);
        this.hud.showToast("\u{1F994} \u3042\u3063\uFF01\u30CF\u30EA\u30CD\u30BA\u30DF\u3068\u3054\u3063\u3064\u3093\u3053\uFF01\uFF08Space\u306E\u30D9\u30EB\u3067\u6B62\u307E\u3063\u3066\u304F\u308C\u308B\u3088\uFF09", "warn", 3);
      }
    }
    const trafficHit = this.traffic.checkBikeCollision(bp, 0.68);
    if (trafficHit) {
      this.bike.applyTrafficBump(
        trafficHit.separationX,
        trafficHit.separationZ,
        trafficHit.normalX,
        trafficHit.normalZ
      );
      this.audio.playSfx("bump", 0.75);
      this.audio.playSfx("horn", 0.55);
      this.hud.showToast("\u{1F697} \u304A\u3063\u3068\uFF01\u5BFE\u5411\u8ECA\u3068\u3054\u3063\u3064\u3093\u3053\uFF01\u5DE6\u5074\u8ECA\u7DDA\u3092\u8D70\u308D\u3046", "warn", 3.2);
    }
    for (const spot of this.world.spots) {
      const dx = bp.x - spot.zoneCenter.x;
      const dz = bp.z - spot.zoneCenter.z;
      if (dx * dx + dz * dz < spot.radius * spot.radius) {
        if (spot.kind === "rest") {
          const prevFuel = this.bike.fuel;
          this.bike.fuel = Math.min(100, this.bike.fuel + 38 * dt);
          if (this.undeliveredAcorns > 0) {
            const bonus = this.undeliveredAcorns * 50;
            this.score += bonus;
            this.hud.showToast(
              `\u26FD ${spot.nameJa}\uFF1A\u7D66\u6CB9\uFF06\u3069\u3093\u3050\u308A${this.undeliveredAcorns}\u500B\u3092\u304A\u5C4A\u3051\uFF01\uFF08+${bonus}\u70B9\uFF09`,
              "normal",
              3.4
            );
            this.undeliveredAcorns = 0;
            this.activeSpotToastCooldown = 3.6;
            this.audio.playSfx("checkpoint", 0.75);
          } else if (prevFuel < 96 && this.activeSpotToastCooldown <= 0) {
            this.hud.showToast(`\u26FD ${spot.nameJa}\u3067\u7D66\u6CB9\u4E2D\u2026 \u71C3\u6599\u307E\u3093\u305F\u3093\u306B\u3057\u3088\u3046\uFF01`, "normal", 2.4);
            this.activeSpotToastCooldown = 3.2;
            this.audio.playSfx("checkpoint", 0.5);
          }
        } else if (spot.kind === "onsen") {
          const prevEnergy = this.bike.energy;
          this.bike.energy = Math.min(100, this.bike.energy + 42 * dt);
          if (prevEnergy < 96 && this.activeSpotToastCooldown <= 0) {
            this.hud.showToast(`\u2668 ${spot.nameJa}\u3067\u307D\u304B\u307D\u304B\u56DE\u5FA9\u4E2D\u2026 \u3044\u3044\u6E6F\u3060\u306A\u301C`, "onsen", 3);
            this.activeSpotToastCooldown = 3.6;
            this.audio.playSfx("onsen", 0.75);
          }
        }
      }
    }
    const nearest = this.road.getNearestSample(bp.x, bp.z);
    const areaName = this.road.getAreaNameAtT(nearest.sample.t);
    if (areaName !== this.lastAreaName) {
      this.lastAreaName = areaName;
      this.score += 150;
      this.audio.playSfx("checkpoint", 0.55);
      this.hud.showToast(`\u{1FAA7} \u300C${areaName}\u300D\u306B\u5230\u7740\uFF01\uFF08+150\u70B9\uFF09`, "normal", 2.8);
    }
  }
  triggerGameOver(reasonJa) {
    this.screen = "gameover";
    this.isDraggingCamera = false;
    this.canvas.classList.remove("dragging");
    setTouchControls(false);
    if (this.score > this.saveData.highScore) {
      this.saveData.highScore = this.score;
    }
    const km = this.bike.distanceM / 1e3;
    if (km > this.saveData.bestDistanceKm) {
      this.saveData.bestDistanceKm = km;
    }
    persistSaveData(this.saveData);
    this.hud.showGameOver(reasonJa, this.buildStateSnapshot());
  }
  snapCameraBehindBike() {
    this.cameraYawOffset = 0;
    this.cameraPitchOffset = 0;
    this.cameraReturnDelay = 0;
    this.isDraggingCamera = false;
    this.canvas.classList.remove("dragging");
    const forwardX = -Math.sin(this.bike.heading);
    const forwardZ = -Math.cos(this.bike.heading);
    this.cameraPos.set(
      this.bike.position.x - forwardX * 6.4,
      this.bike.position.y + 3.2,
      this.bike.position.z - forwardZ * 6.4
    );
    this.cameraLook.set(
      this.bike.position.x + forwardX * 4.5,
      this.bike.position.y + 1.35,
      this.bike.position.z + forwardZ * 4.5
    );
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);
  }
  updateChaseCamera(dt) {
    const forwardX = -Math.sin(this.bike.heading);
    const forwardZ = -Math.cos(this.bike.heading);
    const speedRatio = Math.min(1, Math.abs(this.bike.speed) / 16.5);
    const dist = 6.2 + speedRatio * 1.1;
    const height = 3.1 + speedRatio * 0.35;
    if (!this.isDraggingCamera) {
      if (this.cameraReturnDelay > 0) {
        this.cameraReturnDelay = Math.max(0, this.cameraReturnDelay - dt * (1 + speedRatio * 1.2));
      } else if (Math.abs(this.bike.speed) > 0.6) {
        const returnEase = 1 - Math.exp(-dt * (1.8 + speedRatio * 2.2));
        this.cameraYawOffset = THREE6.MathUtils.lerp(this.cameraYawOffset, 0, returnEase);
        this.cameraPitchOffset = THREE6.MathUtils.lerp(this.cameraPitchOffset, 0, returnEase);
        if (Math.abs(this.cameraYawOffset) < 2e-3) this.cameraYawOffset = 0;
        if (Math.abs(this.cameraPitchOffset) < 2e-3) this.cameraPitchOffset = 0;
      }
    }
    const pivotY = this.bike.position.y + 1.35;
    const baseHeightOffset = height - 1.35;
    const orbitRadius = Math.hypot(dist, baseHeightOffset);
    const defaultPitch = Math.atan2(baseHeightOffset, dist);
    const effectiveYaw = this.bike.heading + this.cameraYawOffset;
    const effectivePitch = THREE6.MathUtils.clamp(defaultPitch + this.cameraPitchOffset, 0.04, 1.12);
    const horizDist = Math.cos(effectivePitch) * orbitRadius;
    const vertOffset = Math.sin(effectivePitch) * orbitRadius;
    const behindX = Math.sin(effectiveYaw);
    const behindZ = Math.cos(effectiveYaw);
    const desiredPos = new THREE6.Vector3(
      this.bike.position.x + behindX * horizDist,
      pivotY + vertOffset,
      this.bike.position.z + behindZ * horizDist
    );
    const camGround = this.road.computeTerrainHeight(desiredPos.x, desiredPos.z);
    if (desiredPos.y < camGround + 1.2) {
      desiredPos.y = camGround + 1.2;
    }
    const orbitBlend = Math.min(1, Math.hypot(this.cameraYawOffset, this.cameraPitchOffset) / 0.35);
    const lookAhead = (4.5 + speedRatio * 2.5) * (1 - orbitBlend);
    const desiredLook = new THREE6.Vector3(
      this.bike.position.x + forwardX * lookAhead,
      pivotY,
      this.bike.position.z + forwardZ * lookAhead
    );
    const smoothRate = this.isDraggingCamera ? 18 : 6.5;
    const smooth = 1 - Math.exp(-dt * smoothRate);
    this.cameraPos.lerp(desiredPos, smooth);
    this.cameraLook.lerp(desiredLook, smooth);
    this.camera.position.copy(this.cameraPos);
    this.camera.lookAt(this.cameraLook);
  }
  buildStateSnapshot() {
    const p = this.bike ? {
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
      distanceKm: Number((this.bike.distanceM / 1e3).toFixed(2)),
      areaName: this.lastAreaName
    } : {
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
      areaName: "\u6728\u6F0F\u308C\u65E5\u306E\u68EE"
    };
    return {
      screen: this.screen,
      score: this.score,
      highScore: Math.max(this.saveData.highScore, this.score),
      lives: 1,
      weather: this.weather ? this.weather.current : "clear",
      paused: this.paused,
      player: p,
      camera: {
        yawOffset: Number(this.cameraYawOffset.toFixed(3)),
        pitchOffset: Number(this.cameraPitchOffset.toFixed(3)),
        isDragging: this.isDraggingCamera
      },
      traffic: {
        activeCount: this.traffic ? this.traffic.vehicles.length : 0
      }
    };
  }
  exposeWindowHandle() {
    window.game = {
      state: this.buildStateSnapshot(),
      sim: (seconds) => {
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
      setWeather: (w) => {
        this.weather.setWeather(w, true);
        this.hud.sync(this.buildStateSnapshot());
      },
      warpToSpot: (kind) => {
        if (kind === "onsen" || kind === "rest") {
          const spot = this.world.spots.find((s) => s.kind === kind);
          if (spot) {
            const info = this.road.getPointOnRoad(spot.roadT, 0);
            this.bike.position.copy(spot.zoneCenter);
            this.bike.heading = Math.atan2(-info.tangent.x, -info.tangent.z);
            this.bike.speed = 0;
            this.snapCameraBehindBike();
          }
        } else if (kind === "acorn") {
          const a = this.world.acorns.find((item) => !item.collected);
          if (a) {
            this.bike.position.copy(a.position);
            this.snapCameraBehindBike();
          }
        } else if (kind === "hedgehog") {
          const h = this.world.hedgehogs[0];
          if (h) {
            this.bike.position.copy(h.mesh.position);
            this.snapCameraBehindBike();
          }
        }
        this.renderer.render(this.scene, this.camera);
      },
      spawnOncomingCar: (aheadMeters = 28, kindIndex) => {
        const nearest = this.road.getNearestSample(this.bike.position.x, this.bike.position.z);
        this.traffic.spawnAheadOf(nearest.sample.t, aheadMeters, kindIndex);
        this.renderer.render(this.scene, this.camera);
      }
    };
  }
  loop(time) {
    requestAnimationFrame((t) => this.loop(t));
    this.timer.update(time);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    if (this.ready && !this.paused) {
      this.stepSimulation(dt);
      this.renderer.render(this.scene, this.camera);
    }
  }
};
new PawsOnThePathGame();
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsiLi4vc3JjL21haW4udHMiLCAiLi4vc3JjL2F1ZGlvLnRzIiwgIi4uL3NyYy9iaWtlLnRzIiwgIi4uL3NyYy9yb2FkLnRzIiwgIi4uL3NyYy90eXBlcy50cyIsICIuLi9zcmMvaHVkLnRzIiwgIi4uL3NyYy9wbGF0Zm9ybS50cyIsICIuLi9zcmMvdHJhZmZpYy50cyIsICIuLi9zcmMvd2VhdGhlci50cyIsICIuLi9zcmMvd29ybGQudHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbImltcG9ydCAqIGFzIFRIUkVFIGZyb20gJ3RocmVlJztcbmltcG9ydCB7IEF1ZGlvTWFuYWdlciB9IGZyb20gJy4vYXVkaW8nO1xuaW1wb3J0IHsgQ3ViTW90b3JjeWNsZSwgRHJpdmVJbnB1dCB9IGZyb20gJy4vYmlrZSc7XG5pbXBvcnQgeyBDb3p5SHVkIH0gZnJvbSAnLi9odWQnO1xuaW1wb3J0IHsgbG9hZFNhdmVEYXRhLCBwZXJzaXN0U2F2ZURhdGEsIHJlZ2lzdGVyQXV0b1NhdmUsIHNldFRvdWNoQ29udHJvbHMgfSBmcm9tICcuL3BsYXRmb3JtJztcbmltcG9ydCB7IFNjZW5pY1JvYWQgfSBmcm9tICcuL3JvYWQnO1xuaW1wb3J0IHsgT25jb21pbmdUcmFmZmljU3lzdGVtIH0gZnJvbSAnLi90cmFmZmljJztcbmltcG9ydCB7IEdhbWVTY3JlZW4sIEdhbWVTdGF0ZVNuYXBzaG90LCBTYXZlRGF0YSwgVElSRV9TUEVDUywgV2VhdGhlclR5cGUgfSBmcm9tICcuL3R5cGVzJztcbmltcG9ydCB7IFdlYXRoZXJTeXN0ZW0gfSBmcm9tICcuL3dlYXRoZXInO1xuaW1wb3J0IHsgU2NlbmljV29ybGQgfSBmcm9tICcuL3dvcmxkJztcblxuY2xhc3MgUGF3c09uVGhlUGF0aEdhbWUge1xuICBwcml2YXRlIGNhbnZhczogSFRNTENhbnZhc0VsZW1lbnQ7XG4gIHByaXZhdGUgcmVuZGVyZXI6IFRIUkVFLldlYkdMUmVuZGVyZXI7XG4gIHByaXZhdGUgc2NlbmU6IFRIUkVFLlNjZW5lO1xuICBwcml2YXRlIGNhbWVyYTogVEhSRUUuUGVyc3BlY3RpdmVDYW1lcmE7XG4gIHByaXZhdGUgdGltZXIgPSBuZXcgVEhSRUUuVGltZXIoKTtcblxuICBwcml2YXRlIHN1bkxpZ2h0OiBUSFJFRS5EaXJlY3Rpb25hbExpZ2h0O1xuICBwcml2YXRlIGhlbWlMaWdodDogVEhSRUUuSGVtaXNwaGVyZUxpZ2h0O1xuXG4gIHByaXZhdGUgcm9hZCE6IFNjZW5pY1JvYWQ7XG4gIHByaXZhdGUgd29ybGQhOiBTY2VuaWNXb3JsZDtcbiAgcHJpdmF0ZSB0cmFmZmljITogT25jb21pbmdUcmFmZmljU3lzdGVtO1xuICBwcml2YXRlIHdlYXRoZXIhOiBXZWF0aGVyU3lzdGVtO1xuICBwcml2YXRlIGJpa2UhOiBDdWJNb3RvcmN5Y2xlO1xuICBwcml2YXRlIGF1ZGlvID0gbmV3IEF1ZGlvTWFuYWdlcigpO1xuICBwcml2YXRlIGh1ZDogQ296eUh1ZDtcblxuICBwcml2YXRlIGtleXMgPSBuZXcgU2V0PHN0cmluZz4oKTtcbiAgcHJpdmF0ZSBzY3JlZW46IEdhbWVTY3JlZW4gPSAndGl0bGUnO1xuICBwcml2YXRlIHBhdXNlZCA9IGZhbHNlO1xuICBwcml2YXRlIGVsYXBzZWQgPSAwO1xuXG4gIHByaXZhdGUgc2NvcmUgPSAwO1xuICBwcml2YXRlIGFjb3JucyA9IDA7XG4gIHByaXZhdGUgdG90YWxBY29ybnMgPSAwO1xuICBwcml2YXRlIHVuZGVsaXZlcmVkQWNvcm5zID0gMDtcbiAgcHJpdmF0ZSBsYXN0QXJlYU5hbWUgPSAnXHU2NzI4XHU2RjBGXHUzMDhDXHU2NUU1XHUzMDZFXHU2OEVFJztcbiAgcHJpdmF0ZSBhY3RpdmVTcG90VG9hc3RDb29sZG93biA9IDA7XG4gIHByaXZhdGUgYmVsbENvb2xkb3duID0gMDtcbiAgcHJpdmF0ZSBzYXZlRGF0YTogU2F2ZURhdGEgPSB7IHNjaGVtYVZlcnNpb246IDEsIGhpZ2hTY29yZTogMCwgYmVzdERpc3RhbmNlS206IDAsIG11dGVkOiBmYWxzZSB9O1xuXG4gIHByaXZhdGUgY2FtZXJhUG9zID0gbmV3IFRIUkVFLlZlY3RvcjMoKTtcbiAgcHJpdmF0ZSBjYW1lcmFMb29rID0gbmV3IFRIUkVFLlZlY3RvcjMoKTtcbiAgcHJpdmF0ZSBjYW1lcmFZYXdPZmZzZXQgPSAwO1xuICBwcml2YXRlIGNhbWVyYVBpdGNoT2Zmc2V0ID0gMDtcbiAgcHJpdmF0ZSBpc0RyYWdnaW5nQ2FtZXJhID0gZmFsc2U7XG4gIHByaXZhdGUgbGFzdE1vdXNlWCA9IDA7XG4gIHByaXZhdGUgbGFzdE1vdXNlWSA9IDA7XG4gIHByaXZhdGUgY2FtZXJhUmV0dXJuRGVsYXkgPSAwO1xuICBwcml2YXRlIHJlYWR5ID0gZmFsc2U7XG5cbiAgY29uc3RydWN0b3IoKSB7XG4gICAgdGhpcy5jYW52YXMgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZ2FtZS1jYW52YXMnKSBhcyBIVE1MQ2FudmFzRWxlbWVudDtcblxuICAgIHRoaXMucmVuZGVyZXIgPSBuZXcgVEhSRUUuV2ViR0xSZW5kZXJlcih7IGNhbnZhczogdGhpcy5jYW52YXMsIGFudGlhbGlhczogdHJ1ZSB9KTtcbiAgICB0aGlzLnJlbmRlcmVyLnNldFBpeGVsUmF0aW8oTWF0aC5taW4od2luZG93LmRldmljZVBpeGVsUmF0aW8sIDIpKTtcbiAgICB0aGlzLnJlbmRlcmVyLm91dHB1dENvbG9yU3BhY2UgPSBUSFJFRS5TUkdCQ29sb3JTcGFjZTtcbiAgICB0aGlzLnJlbmRlcmVyLnRvbmVNYXBwaW5nID0gVEhSRUUuQUNFU0ZpbG1pY1RvbmVNYXBwaW5nO1xuICAgIHRoaXMucmVuZGVyZXIudG9uZU1hcHBpbmdFeHBvc3VyZSA9IDEuMDg7XG4gICAgdGhpcy5yZW5kZXJlci5zaGFkb3dNYXAuZW5hYmxlZCA9IHRydWU7XG4gICAgdGhpcy5yZW5kZXJlci5zaGFkb3dNYXAudHlwZSA9IFRIUkVFLlBDRlNoYWRvd01hcDtcblxuICAgIHRoaXMuc2NlbmUgPSBuZXcgVEhSRUUuU2NlbmUoKTtcbiAgICB0aGlzLmNhbWVyYSA9IG5ldyBUSFJFRS5QZXJzcGVjdGl2ZUNhbWVyYSg1Niwgd2luZG93LmlubmVyV2lkdGggLyBNYXRoLm1heCgxLCB3aW5kb3cuaW5uZXJIZWlnaHQpLCAwLjIsIDQyMCk7XG5cbiAgICAvLyBXYXJtIG91dGRvb3IgbGlnaHRpbmdcbiAgICB0aGlzLmhlbWlMaWdodCA9IG5ldyBUSFJFRS5IZW1pc3BoZXJlTGlnaHQoMHhiY2UzZjcsIDB4N2Q4ZjU4LCAxLjU1KTtcbiAgICB0aGlzLnNjZW5lLmFkZCh0aGlzLmhlbWlMaWdodCk7XG5cbiAgICB0aGlzLnN1bkxpZ2h0ID0gbmV3IFRIUkVFLkRpcmVjdGlvbmFsTGlnaHQoMHhmZmYxZDAsIDMuMSk7XG4gICAgdGhpcy5zdW5MaWdodC5wb3NpdGlvbi5zZXQoMjgsIDQyLCAyMik7XG4gICAgdGhpcy5zdW5MaWdodC5jYXN0U2hhZG93ID0gdHJ1ZTtcbiAgICB0aGlzLnN1bkxpZ2h0LnNoYWRvdy5tYXBTaXplLnNldCgxMDI0LCAxMDI0KTtcbiAgICB0aGlzLnN1bkxpZ2h0LnNoYWRvdy5jYW1lcmEubmVhciA9IDU7XG4gICAgdGhpcy5zdW5MaWdodC5zaGFkb3cuY2FtZXJhLmZhciA9IDEyMDtcbiAgICBjb25zdCBkID0gMjg7XG4gICAgdGhpcy5zdW5MaWdodC5zaGFkb3cuY2FtZXJhLmxlZnQgPSAtZDtcbiAgICB0aGlzLnN1bkxpZ2h0LnNoYWRvdy5jYW1lcmEucmlnaHQgPSBkO1xuICAgIHRoaXMuc3VuTGlnaHQuc2hhZG93LmNhbWVyYS50b3AgPSBkO1xuICAgIHRoaXMuc3VuTGlnaHQuc2hhZG93LmNhbWVyYS5ib3R0b20gPSAtZDtcbiAgICB0aGlzLnN1bkxpZ2h0LnNoYWRvdy5iaWFzID0gLTAuMDAwNTtcbiAgICB0aGlzLnNjZW5lLmFkZCh0aGlzLnN1bkxpZ2h0KTtcbiAgICB0aGlzLnNjZW5lLmFkZCh0aGlzLnN1bkxpZ2h0LnRhcmdldCk7XG5cbiAgICB0aGlzLmh1ZCA9IG5ldyBDb3p5SHVkKHtcbiAgICAgIG9uU3RhcnQ6ICgpID0+IHRoaXMuc3RhcnRHYW1lKCksXG4gICAgICBvblJlc3RhcnQ6ICgpID0+IHRoaXMuc3RhcnRHYW1lKCksXG4gICAgICBvblVwZ3JhZGVUaXJlOiAoKSA9PiB0aGlzLnRyeVVwZ3JhZGVUaXJlKCksXG4gICAgICBvblRvZ2dsZU11dGU6ICgpID0+IHRoaXMudG9nZ2xlTXV0ZSgpLFxuICAgIH0pO1xuXG4gICAgdGhpcy5iaW5kRXZlbnRzKCk7XG4gICAgdGhpcy5oYW5kbGVSZXNpemUoKTtcbiAgICB0aGlzLmluaXRBc3luYygpO1xuICB9XG5cbiAgcHJpdmF0ZSBhc3luYyBpbml0QXN5bmMoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgLy8gSHlkcmF0ZSBzYXZlZCBzdGF0ZSB3aXRob3V0IGJsb2NraW5nIGluaXRpYWwgYm9vdFxuICAgIGxvYWRTYXZlRGF0YSgpLnRoZW4oKGxvYWRlZCkgPT4ge1xuICAgICAgdGhpcy5zYXZlRGF0YSA9IGxvYWRlZDtcbiAgICAgIHRoaXMuYXVkaW8uc2V0TXV0ZWQobG9hZGVkLm11dGVkKTtcbiAgICAgIHRoaXMuaHVkLnNldE11dGVkSWNvbihsb2FkZWQubXV0ZWQpO1xuICAgIH0pO1xuXG4gICAgY29uc3QgdGV4TG9hZGVyID0gbmV3IFRIUkVFLlRleHR1cmVMb2FkZXIoKTtcbiAgICBjb25zdCBbcm9hZFRleCwgZ3Jhc3NUZXhdID0gYXdhaXQgUHJvbWlzZS5hbGwoW1xuICAgICAgdGV4TG9hZGVyLmxvYWRBc3luYygnYXNzZXRzL3RleHR1cmVzL3JvYWRfYWxiZWRvLnBuZycpLFxuICAgICAgdGV4TG9hZGVyLmxvYWRBc3luYygnYXNzZXRzL3RleHR1cmVzL2dyYXNzX2FsYmVkby5wbmcnKSxcbiAgICBdKTtcblxuICAgIHRoaXMucm9hZCA9IG5ldyBTY2VuaWNSb2FkKHJvYWRUZXgsIGdyYXNzVGV4KTtcbiAgICB0aGlzLnNjZW5lLmFkZCh0aGlzLnJvYWQudGVycmFpbk1lc2gpO1xuICAgIHRoaXMuc2NlbmUuYWRkKHRoaXMucm9hZC5yb2FkTWVzaCk7XG5cbiAgICB0aGlzLndlYXRoZXIgPSBuZXcgV2VhdGhlclN5c3RlbShcbiAgICAgIHRoaXMuc2NlbmUsXG4gICAgICB0aGlzLnN1bkxpZ2h0LFxuICAgICAgdGhpcy5oZW1pTGlnaHQsXG4gICAgICB0aGlzLnJvYWQucm9hZE1hdGVyaWFsLFxuICAgICAgKG5ld1dlYXRoZXIpID0+IHtcbiAgICAgICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycpIHJldHVybjtcbiAgICAgICAgaWYgKG5ld1dlYXRoZXIgPT09ICdyYWluJykge1xuICAgICAgICAgIHRoaXMuaHVkLnNob3dUb2FzdCgnXHUyNjAyIFx1OTZFOFx1MzA0Q1x1OTY0RFx1MzA2M1x1MzA2Nlx1MzA0RFx1MzA3RVx1MzA1N1x1MzA1Rlx1MzAwMlx1NkMzNFx1MzA1Rlx1MzA3RVx1MzA4QVx1MzA2Qlx1NkMxN1x1MzA5Mlx1MzA2NFx1MzA1MVx1MzA2Nlx1RkYwMScsICdub3JtYWwnLCAzLjYpO1xuICAgICAgICB9IGVsc2UgaWYgKG5ld1dlYXRoZXIgPT09ICdmb2cnKSB7XG4gICAgICAgICAgdGhpcy5odWQuc2hvd1RvYXN0KCdcdTI2MDEgXHU5NzI3XHUzMDRDXHU1MUZBXHUzMDY2XHUzMDREXHUzMDdFXHUzMDU3XHUzMDVGXHUzMDAyXHUzMEU5XHUzMEE0XHUzMEM4XHUzMDkyXHU3MEI5XHU3MDZGXHUzMDU3XHUzMDY2XHU1Qjg5XHU1MTY4XHU5MDRCXHU4RUUyXHVGRjAxJywgJ25vcm1hbCcsIDMuNik7XG4gICAgICAgIH0gZWxzZSB7XG4gICAgICAgICAgdGhpcy5odWQuc2hvd1RvYXN0KCdcdTI2MDAgXHUzMDU5XHUzMDYzXHUzMDREXHUzMDhBXHU2Njc0XHUzMDhDXHUzMDdFXHUzMDU3XHUzMDVGXHVGRjAxXHU2QzE3XHU2MzAxXHUzMDYxXHUzMDQ0XHUzMDQ0XHUzMEM0XHUzMEZDXHUzMEVBXHUzMEYzXHUzMEIwXHU2NUU1XHU1NDhDXHVGRjAxJywgJ25vcm1hbCcsIDMuMCk7XG4gICAgICAgIH1cbiAgICAgIH0sXG4gICAgKTtcblxuICAgIHRoaXMud29ybGQgPSBuZXcgU2NlbmljV29ybGQodGhpcy5yb2FkKTtcbiAgICB0aGlzLnRyYWZmaWMgPSBuZXcgT25jb21pbmdUcmFmZmljU3lzdGVtKHRoaXMucm9hZCk7XG4gICAgdGhpcy5iaWtlID0gbmV3IEN1Yk1vdG9yY3ljbGUodGhpcy5yb2FkKTtcbiAgICBhd2FpdCBQcm9taXNlLmFsbChbdGhpcy53b3JsZC5wb3B1bGF0ZSgpLCB0aGlzLnRyYWZmaWMubG9hZCgpLCB0aGlzLmJpa2UubG9hZCgpXSk7XG5cbiAgICB0aGlzLnNjZW5lLmFkZCh0aGlzLndvcmxkLmdyb3VwKTtcbiAgICB0aGlzLnNjZW5lLmFkZCh0aGlzLnRyYWZmaWMuZ3JvdXApO1xuICAgIHRoaXMuc2NlbmUuYWRkKHRoaXMuYmlrZS5yb290KTtcblxuICAgIHRoaXMuc25hcENhbWVyYUJlaGluZEJpa2UoKTtcbiAgICB0aGlzLnJlYWR5ID0gdHJ1ZTtcbiAgICB0aGlzLmV4cG9zZVdpbmRvd0hhbmRsZSgpO1xuXG4gICAgcmVnaXN0ZXJBdXRvU2F2ZSgoKSA9PiAoe1xuICAgICAgLi4udGhpcy5zYXZlRGF0YSxcbiAgICAgIGhpZ2hTY29yZTogTWF0aC5tYXgodGhpcy5zYXZlRGF0YS5oaWdoU2NvcmUsIHRoaXMuc2NvcmUpLFxuICAgICAgYmVzdERpc3RhbmNlS206IE1hdGgubWF4KHRoaXMuc2F2ZURhdGEuYmVzdERpc3RhbmNlS20sIHRoaXMuYmlrZS5kaXN0YW5jZU0gLyAxMDAwKSxcbiAgICAgIG11dGVkOiB0aGlzLmF1ZGlvLmlzTXV0ZWQoKSxcbiAgICB9KSk7XG5cbiAgICB0aGlzLmh1ZC5zeW5jKHRoaXMuYnVpbGRTdGF0ZVNuYXBzaG90KCkpO1xuICAgIHJlcXVlc3RBbmltYXRpb25GcmFtZSgodCkgPT4gdGhpcy5sb29wKHQpKTtcbiAgfVxuXG4gIHByaXZhdGUgYmluZEV2ZW50cygpOiB2b2lkIHtcbiAgICB3aW5kb3cuYWRkRXZlbnRMaXN0ZW5lcigncmVzaXplJywgKCkgPT4gdGhpcy5oYW5kbGVSZXNpemUoKSk7XG4gICAgdGhpcy5jYW52YXMuYWRkRXZlbnRMaXN0ZW5lcignd2ViZ2xjb250ZXh0bG9zdCcsIChlKSA9PiB7XG4gICAgICBlLnByZXZlbnREZWZhdWx0KCk7XG4gICAgICB0aGlzLnBhdXNlZCA9IHRydWU7XG4gICAgfSk7XG4gICAgdGhpcy5jYW52YXMuYWRkRXZlbnRMaXN0ZW5lcignd2ViZ2xjb250ZXh0cmVzdG9yZWQnLCAoKSA9PiB7XG4gICAgICB0aGlzLnBhdXNlZCA9IGZhbHNlO1xuICAgIH0pO1xuXG4gICAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ2tleWRvd24nLCAoZSkgPT4ge1xuICAgICAgdGhpcy5rZXlzLmFkZChlLmNvZGUpO1xuICAgICAgaWYgKFsnQXJyb3dVcCcsICdBcnJvd0Rvd24nLCAnQXJyb3dMZWZ0JywgJ0Fycm93UmlnaHQnLCAnU3BhY2UnXS5pbmNsdWRlcyhlLmNvZGUpKSB7XG4gICAgICAgIGUucHJldmVudERlZmF1bHQoKTtcbiAgICAgIH1cbiAgICAgIGlmICh0aGlzLnNjcmVlbiA9PT0gJ3BsYXlpbmcnKSB7XG4gICAgICAgIGlmIChlLmNvZGUgPT09ICdTcGFjZScpIHRoaXMucmluZ0JlbGwoKTtcbiAgICAgICAgaWYgKGUuY29kZSA9PT0gJ0tleVUnKSB0aGlzLnRyeVVwZ3JhZGVUaXJlKCk7XG4gICAgICB9IGVsc2UgaWYgKHRoaXMuc2NyZWVuID09PSAndGl0bGUnICYmIChlLmNvZGUgPT09ICdFbnRlcicgfHwgZS5jb2RlID09PSAnU3BhY2UnKSkge1xuICAgICAgICB0aGlzLnN0YXJ0R2FtZSgpO1xuICAgICAgfVxuICAgIH0pO1xuXG4gICAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ2tleXVwJywgKGUpID0+IHtcbiAgICAgIHRoaXMua2V5cy5kZWxldGUoZS5jb2RlKTtcbiAgICB9KTtcblxuICAgIC8vIExlZnQgbW91c2UgYnV0dG9uIGRyYWcgb24gdGhlIDNEIGNhbnZhcyB0byBvcmJpdCB0aGUgY2FtZXJhIHZpZXdwb2ludFxuICAgIGNvbnN0IGVuZENhbWVyYURyYWcgPSAoKTogdm9pZCA9PiB7XG4gICAgICBpZiAoIXRoaXMuaXNEcmFnZ2luZ0NhbWVyYSkgcmV0dXJuO1xuICAgICAgdGhpcy5pc0RyYWdnaW5nQ2FtZXJhID0gZmFsc2U7XG4gICAgICB0aGlzLmNhbnZhcy5jbGFzc0xpc3QucmVtb3ZlKCdkcmFnZ2luZycpO1xuICAgIH07XG5cbiAgICB0aGlzLmNhbnZhcy5hZGRFdmVudExpc3RlbmVyKCdtb3VzZWRvd24nLCAoZSkgPT4ge1xuICAgICAgaWYgKGUuYnV0dG9uICE9PSAwIHx8IHRoaXMuc2NyZWVuICE9PSAncGxheWluZycgfHwgIXRoaXMucmVhZHkpIHJldHVybjtcbiAgICAgIHRoaXMuaXNEcmFnZ2luZ0NhbWVyYSA9IHRydWU7XG4gICAgICB0aGlzLmxhc3RNb3VzZVggPSBlLmNsaWVudFg7XG4gICAgICB0aGlzLmxhc3RNb3VzZVkgPSBlLmNsaWVudFk7XG4gICAgICB0aGlzLmNhbWVyYVJldHVybkRlbGF5ID0gMS42O1xuICAgICAgdGhpcy5jYW52YXMuY2xhc3NMaXN0LmFkZCgnZHJhZ2dpbmcnKTtcbiAgICB9KTtcblxuICAgIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdtb3VzZW1vdmUnLCAoZSkgPT4ge1xuICAgICAgaWYgKCF0aGlzLmlzRHJhZ2dpbmdDYW1lcmEpIHJldHVybjtcbiAgICAgIGlmICgoZS5idXR0b25zICYgMSkgPT09IDAgfHwgdGhpcy5zY3JlZW4gIT09ICdwbGF5aW5nJykge1xuICAgICAgICBlbmRDYW1lcmFEcmFnKCk7XG4gICAgICAgIHJldHVybjtcbiAgICAgIH1cbiAgICAgIGNvbnN0IGR4ID0gZS5jbGllbnRYIC0gdGhpcy5sYXN0TW91c2VYO1xuICAgICAgY29uc3QgZHkgPSBlLmNsaWVudFkgLSB0aGlzLmxhc3RNb3VzZVk7XG4gICAgICB0aGlzLmxhc3RNb3VzZVggPSBlLmNsaWVudFg7XG4gICAgICB0aGlzLmxhc3RNb3VzZVkgPSBlLmNsaWVudFk7XG5cbiAgICAgIGNvbnN0IHlhd1NlbnNpdGl2aXR5ID0gMC4wMDY1O1xuICAgICAgY29uc3QgcGl0Y2hTZW5zaXRpdml0eSA9IDAuMDA0NTtcbiAgICAgIHRoaXMuY2FtZXJhWWF3T2Zmc2V0IC09IGR4ICogeWF3U2Vuc2l0aXZpdHk7XG4gICAgICAvLyBLZWVwIHlhdyBvZmZzZXQgbm9ybWFsaXplZCB0byBbLVBJLCBQSV0gZm9yIHNtb290aCBzaG9ydGVzdC1wYXRoIHJldHVyblxuICAgICAgdGhpcy5jYW1lcmFZYXdPZmZzZXQgPVxuICAgICAgICAoKCgodGhpcy5jYW1lcmFZYXdPZmZzZXQgKyBNYXRoLlBJKSAlIChNYXRoLlBJICogMikpICsgTWF0aC5QSSAqIDIpICUgKE1hdGguUEkgKiAyKSkgLSBNYXRoLlBJO1xuICAgICAgdGhpcy5jYW1lcmFQaXRjaE9mZnNldCA9IFRIUkVFLk1hdGhVdGlscy5jbGFtcCh0aGlzLmNhbWVyYVBpdGNoT2Zmc2V0ICsgZHkgKiBwaXRjaFNlbnNpdGl2aXR5LCAtMC4yNCwgMC44NCk7XG4gICAgICB0aGlzLmNhbWVyYVJldHVybkRlbGF5ID0gMS42O1xuICAgIH0pO1xuXG4gICAgd2luZG93LmFkZEV2ZW50TGlzdGVuZXIoJ21vdXNldXAnLCAoZSkgPT4ge1xuICAgICAgaWYgKGUuYnV0dG9uID09PSAwKSB7XG4gICAgICAgIGVuZENhbWVyYURyYWcoKTtcbiAgICAgIH1cbiAgICB9KTtcblxuICAgIHdpbmRvdy5hZGRFdmVudExpc3RlbmVyKCdibHVyJywgZW5kQ2FtZXJhRHJhZyk7XG4gIH1cblxuICBwcml2YXRlIGhhbmRsZVJlc2l6ZSgpOiB2b2lkIHtcbiAgICBjb25zdCB3ID0gTWF0aC5tYXgoMSwgd2luZG93LmlubmVyV2lkdGgpO1xuICAgIGNvbnN0IGggPSBNYXRoLm1heCgxLCB3aW5kb3cuaW5uZXJIZWlnaHQpO1xuICAgIHRoaXMuY2FtZXJhLmFzcGVjdCA9IHcgLyBoO1xuICAgIC8vIFNsaWdodGx5IHdpZGVuIEZPViBvbiBuYXJyb3cgcG9ydHJhaXQgcGhvbmVzIHNvIHRoZSByb2FkICYgc2hvdWxkZXJzIHN0YXkgZnJhbWVkXG4gICAgdGhpcy5jYW1lcmEuZm92ID0gdyA8IGggPyA2NiA6IDU2O1xuICAgIHRoaXMuY2FtZXJhLnVwZGF0ZVByb2plY3Rpb25NYXRyaXgoKTtcbiAgICB0aGlzLnJlbmRlcmVyLnNldFNpemUodywgaCwgZmFsc2UpO1xuICB9XG5cbiAgcHJpdmF0ZSBzdGFydEdhbWUoKTogdm9pZCB7XG4gICAgdGhpcy5hdWRpby51bmxvY2soKTtcbiAgICBpZiAoIXRoaXMucmVhZHkpIHJldHVybjtcblxuICAgIHRoaXMuc2NyZWVuID0gJ3BsYXlpbmcnO1xuICAgIHRoaXMucGF1c2VkID0gZmFsc2U7XG4gICAgdGhpcy5zY29yZSA9IDA7XG4gICAgdGhpcy5hY29ybnMgPSAwO1xuICAgIHRoaXMudG90YWxBY29ybnMgPSAwO1xuICAgIHRoaXMudW5kZWxpdmVyZWRBY29ybnMgPSAwO1xuICAgIHRoaXMubGFzdEFyZWFOYW1lID0gJ1x1NjcyOFx1NkYwRlx1MzA4Q1x1NjVFNVx1MzA2RVx1NjhFRSc7XG4gICAgdGhpcy5hY3RpdmVTcG90VG9hc3RDb29sZG93biA9IDA7XG5cbiAgICB0aGlzLmJpa2UucmVzZXRUb1N0YXJ0KCk7XG4gICAgdGhpcy53b3JsZC5yZXNldEVudGl0aWVzKCk7XG4gICAgdGhpcy50cmFmZmljLnJlc2V0KCk7XG4gICAgdGhpcy53ZWF0aGVyLnJlc2V0KCk7XG4gICAgdGhpcy5zbmFwQ2FtZXJhQmVoaW5kQmlrZSgpO1xuICAgIHNldFRvdWNoQ29udHJvbHModHJ1ZSk7XG5cbiAgICB0aGlzLmF1ZGlvLnBsYXlTZngoJ2NoZWNrcG9pbnQnLCAwLjYpO1xuICAgIHRoaXMuaHVkLnNob3dUb2FzdCgnXHVEODNEXHVERUY1IFx1NTFGQVx1NzY3QVx1RkYwMVx1NURFNlx1NTA3NFx1MzA5Mlx1OEQ3MFx1MzA2M1x1MzA2Nlx1OTFEMVx1MzA2RVx1MzA2OVx1MzA5M1x1MzA1MFx1MzA4QVx1MzA5Mlx1OTZDNlx1MzA4MVx1MzA4OFx1MzA0NicsICdub3JtYWwnLCAzLjQpO1xuICAgIHRoaXMuaHVkLnN5bmModGhpcy5idWlsZFN0YXRlU25hcHNob3QoKSk7XG4gIH1cblxuICBwcml2YXRlIHRvZ2dsZU11dGUoKTogdm9pZCB7XG4gICAgdGhpcy5hdWRpby51bmxvY2soKTtcbiAgICBjb25zdCBuZXh0ID0gIXRoaXMuYXVkaW8uaXNNdXRlZCgpO1xuICAgIHRoaXMuYXVkaW8uc2V0TXV0ZWQobmV4dCk7XG4gICAgdGhpcy5zYXZlRGF0YS5tdXRlZCA9IG5leHQ7XG4gICAgdGhpcy5odWQuc2V0TXV0ZWRJY29uKG5leHQpO1xuICAgIHBlcnNpc3RTYXZlRGF0YSh0aGlzLnNhdmVEYXRhKTtcbiAgfVxuXG4gIHByaXZhdGUgdHJ5VXBncmFkZVRpcmUoKTogdm9pZCB7XG4gICAgaWYgKHRoaXMuc2NyZWVuICE9PSAncGxheWluZycgfHwgIXRoaXMucmVhZHkpIHJldHVybjtcbiAgICBjb25zdCBuZXh0U3BlYyA9IFRJUkVfU1BFQ1NbdGhpcy5iaWtlLnRpcmVMZXZlbF07XG4gICAgaWYgKCFuZXh0U3BlYykgcmV0dXJuO1xuICAgIGlmICh0aGlzLmFjb3JucyA8IG5leHRTcGVjLmNvc3QpIHtcbiAgICAgIHRoaXMuaHVkLnNob3dUb2FzdChgXHVEODNDXHVERjMwIFx1OTFEMVx1MzA2RVx1MzA2OVx1MzA5M1x1MzA1MFx1MzA4QVx1MzA0QyBcdTMwNDJcdTMwNjgke25leHRTcGVjLmNvc3QgLSB0aGlzLmFjb3Juc31cdTUwMEIgXHU1RkM1XHU4OTgxXHUzMDY3XHUzMDU5YCwgJ3dhcm4nLCAyLjIpO1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICB0aGlzLmFjb3JucyAtPSBuZXh0U3BlYy5jb3N0O1xuICAgIHRoaXMuYmlrZS51cGdyYWRlVGlyZXMoKTtcbiAgICB0aGlzLnNjb3JlICs9IDI1MDtcbiAgICB0aGlzLmF1ZGlvLnBsYXlTZngoJ3VwZ3JhZGUnLCAwLjgpO1xuICAgIHRoaXMuaHVkLnNob3dUb2FzdChgXHVEODNEXHVERURFICR7bmV4dFNwZWMubmFtZUphfVx1MzA2Qlx1NUYzN1x1NTMxNlx1MzA1N1x1MzA3RVx1MzA1N1x1MzA1Rlx1RkYwMVx1OTZFOFx1OTA1M1x1MzA4Mlx1MzBFOVx1MzBBRlx1MzBFOVx1MzBBRlx1RkYwMWAsICdub3JtYWwnLCAzLjUpO1xuICAgIHRoaXMuaHVkLnN5bmModGhpcy5idWlsZFN0YXRlU25hcHNob3QoKSk7XG4gIH1cblxuICBwcml2YXRlIHJpbmdCZWxsKCk6IHZvaWQge1xuICAgIGlmICh0aGlzLmJlbGxDb29sZG93biA+IDApIHJldHVybjtcbiAgICB0aGlzLmJlbGxDb29sZG93biA9IDAuNjU7XG4gICAgdGhpcy5hdWRpby5wbGF5U2Z4KCdiZWxsJywgMC43KTtcbiAgICAvLyBOZWFyYnkgaGVkZ2Vob2dzIHBvbGl0ZWx5IHBhdXNlIHNvIHRoZSBjdWIgY2FuIHBhc3Mgc2FmZWx5XG4gICAgZm9yIChjb25zdCBoIG9mIHRoaXMud29ybGQuaGVkZ2Vob2dzKSB7XG4gICAgICBjb25zdCBkaXN0ID0gaC5tZXNoLnBvc2l0aW9uLmRpc3RhbmNlVG8odGhpcy5iaWtlLnBvc2l0aW9uKTtcbiAgICAgIGlmIChkaXN0IDwgMTQpIHtcbiAgICAgICAgaC5wYXVzZVRpbWVyID0gMy4yO1xuICAgICAgfVxuICAgIH1cbiAgICAvLyBOZWFyYnkgb25jb21pbmcgZHJpdmVycyBnaXZlIGEgZnJpZW5kbHkgaGVhZGxpZ2h0IGZsYXNoXG4gICAgdGhpcy50cmFmZmljLmZsYXNoTmVhcmJ5SGVhZGxpZ2h0cyh0aGlzLmJpa2UucG9zaXRpb24pO1xuICB9XG5cbiAgcHJpdmF0ZSByZWFkRHJpdmVJbnB1dCgpOiBEcml2ZUlucHV0IHtcbiAgICBsZXQgdGhyb3R0bGUgPSAwO1xuICAgIGxldCBzdGVlciA9IDA7XG5cbiAgICBpZiAodGhpcy5rZXlzLmhhcygnS2V5VycpIHx8IHRoaXMua2V5cy5oYXMoJ0Fycm93VXAnKSkgdGhyb3R0bGUgKz0gMTtcbiAgICBpZiAodGhpcy5rZXlzLmhhcygnS2V5UycpIHx8IHRoaXMua2V5cy5oYXMoJ0Fycm93RG93bicpKSB0aHJvdHRsZSAtPSAxO1xuICAgIGlmICh0aGlzLmtleXMuaGFzKCdLZXlBJykgfHwgdGhpcy5rZXlzLmhhcygnQXJyb3dMZWZ0JykpIHN0ZWVyIC09IDE7XG4gICAgaWYgKHRoaXMua2V5cy5oYXMoJ0tleUQnKSB8fCB0aGlzLmtleXMuaGFzKCdBcnJvd1JpZ2h0JykpIHN0ZWVyICs9IDE7XG5cbiAgICAvLyBIYXJkd2FyZSBnYW1lcGFkIHN1cHBvcnRcbiAgICBjb25zdCBwYWRzID0gbmF2aWdhdG9yLmdldEdhbWVwYWRzID8gbmF2aWdhdG9yLmdldEdhbWVwYWRzKCkgOiBbXTtcbiAgICBmb3IgKGNvbnN0IHBhZCBvZiBwYWRzKSB7XG4gICAgICBpZiAoIXBhZCkgY29udGludWU7XG4gICAgICBpZiAoTWF0aC5hYnMocGFkLmF4ZXNbMF0gPz8gMCkgPiAwLjE4KSB7XG4gICAgICAgIHN0ZWVyID0gVEhSRUUuTWF0aFV0aWxzLmNsYW1wKHBhZC5heGVzWzBdLCAtMSwgMSk7XG4gICAgICB9XG4gICAgICBjb25zdCBydCA9IHBhZC5idXR0b25zWzddPy52YWx1ZSA/PyAwO1xuICAgICAgY29uc3QgbHQgPSBwYWQuYnV0dG9uc1s2XT8udmFsdWUgPz8gMDtcbiAgICAgIGlmIChydCA+IDAuMSB8fCBsdCA+IDAuMSkge1xuICAgICAgICB0aHJvdHRsZSA9IHJ0IC0gbHQ7XG4gICAgICB9IGVsc2UgaWYgKE1hdGguYWJzKHBhZC5heGVzWzFdID8/IDApID4gMC4xOCkge1xuICAgICAgICB0aHJvdHRsZSA9IFRIUkVFLk1hdGhVdGlscy5jbGFtcCgtcGFkLmF4ZXNbMV0sIC0xLCAxKTtcbiAgICAgIH1cbiAgICAgIGlmIChwYWQuYnV0dG9uc1swXT8ucHJlc3NlZCkgdGhpcy5yaW5nQmVsbCgpO1xuICAgICAgaWYgKHBhZC5idXR0b25zWzNdPy5wcmVzc2VkKSB0aGlzLnRyeVVwZ3JhZGVUaXJlKCk7XG4gICAgICBicmVhaztcbiAgICB9XG5cbiAgICByZXR1cm4ge1xuICAgICAgdGhyb3R0bGU6IFRIUkVFLk1hdGhVdGlscy5jbGFtcCh0aHJvdHRsZSwgLTEsIDEpLFxuICAgICAgc3RlZXI6IFRIUkVFLk1hdGhVdGlscy5jbGFtcChzdGVlciwgLTEsIDEpLFxuICAgIH07XG4gIH1cblxuICBwcml2YXRlIHN0ZXBTaW11bGF0aW9uKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAoIXRoaXMucmVhZHkgfHwgdGhpcy5wYXVzZWQpIHJldHVybjtcbiAgICB0aGlzLmVsYXBzZWQgKz0gZHQ7XG4gICAgdGhpcy5odWQudXBkYXRlVG9hc3QoZHQpO1xuICAgIGlmICh0aGlzLmJlbGxDb29sZG93biA+IDApIHRoaXMuYmVsbENvb2xkb3duIC09IGR0O1xuICAgIGlmICh0aGlzLmFjdGl2ZVNwb3RUb2FzdENvb2xkb3duID4gMCkgdGhpcy5hY3RpdmVTcG90VG9hc3RDb29sZG93biAtPSBkdDtcblxuICAgIGNvbnN0IGlzUGxheWluZyA9IHRoaXMuc2NyZWVuID09PSAncGxheWluZyc7XG4gICAgdGhpcy53ZWF0aGVyLnVwZGF0ZShkdCwgdGhpcy5iaWtlLnBvc2l0aW9uLCBpc1BsYXlpbmcpO1xuICAgIHRoaXMud29ybGQudXBkYXRlKGR0LCB0aGlzLmVsYXBzZWQsIHRoaXMud2VhdGhlci53ZXRuZXNzKTtcbiAgICB0aGlzLnRyYWZmaWMudXBkYXRlKGR0LCB0aGlzLmVsYXBzZWQsIHRoaXMuYmlrZS5wb3NpdGlvbiwgdGhpcy53ZWF0aGVyLmN1cnJlbnQsIGlzUGxheWluZyk7XG5cbiAgICBpZiAoaXNQbGF5aW5nKSB7XG4gICAgICAvLyBDaGVjayBwdWRkbGVzXG4gICAgICBsZXQgb25QdWRkbGUgPSBmYWxzZTtcbiAgICAgIGZvciAoY29uc3QgcHVkIG9mIHRoaXMud29ybGQucHVkZGxlcykge1xuICAgICAgICBjb25zdCBkeCA9IHRoaXMuYmlrZS5wb3NpdGlvbi54IC0gcHVkLnBvc2l0aW9uLng7XG4gICAgICAgIGNvbnN0IGR6ID0gdGhpcy5iaWtlLnBvc2l0aW9uLnogLSBwdWQucG9zaXRpb24uejtcbiAgICAgICAgaWYgKGR4ICogZHggKyBkeiAqIGR6IDwgcHVkLmFjdGl2ZVJhZGl1cyAqIHB1ZC5hY3RpdmVSYWRpdXMpIHtcbiAgICAgICAgICBvblB1ZGRsZSA9IHRydWU7XG4gICAgICAgICAgYnJlYWs7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICAgIHRoaXMuYmlrZS5pblB1ZGRsZSA9IG9uUHVkZGxlO1xuXG4gICAgICBjb25zdCBpbnB1dCA9IHRoaXMucmVhZERyaXZlSW5wdXQoKTtcbiAgICAgIHRoaXMuYmlrZS51cGRhdGUoZHQsIHRoaXMuZWxhcHNlZCwgaW5wdXQsIHRoaXMud2VhdGhlci5jdXJyZW50LCB0aGlzLndlYXRoZXIud2V0bmVzcywgKCkgPT4ge1xuICAgICAgICB0aGlzLmF1ZGlvLnBsYXlTZngoJ3NwbGFzaCcsIDAuNDUpO1xuICAgICAgfSk7XG5cbiAgICAgIHRoaXMuY2hlY2tXb3JsZEludGVyYWN0aW9ucyhkdCk7XG4gICAgICB0aGlzLnVwZGF0ZUNoYXNlQ2FtZXJhKGR0KTtcblxuICAgICAgLy8gQ2hlY2sgR2FtZSBPdmVyIChvdXQgb2YgZnVlbCBvciBlbmVyZ3kgYW5kIGJpa2UgaGFzIGNvbWUgdG8gYSBzdG9wKVxuICAgICAgaWYgKCh0aGlzLmJpa2UuZnVlbCA8PSAwIHx8IHRoaXMuYmlrZS5lbmVyZ3kgPD0gMCkgJiYgTWF0aC5hYnModGhpcy5iaWtlLnNwZWVkKSA8IDAuMzUpIHtcbiAgICAgICAgdGhpcy50cmlnZ2VyR2FtZU92ZXIoXG4gICAgICAgICAgdGhpcy5iaWtlLmZ1ZWwgPD0gMFxuICAgICAgICAgICAgPyAnXHU3MUMzXHU2NTk5XHUzMDRDXHUzMDRCXHUzMDg5XHUzMDYzXHUzMDdEXHUzMDZCXHUzMDZBXHUzMDYzXHUzMDVGXHUzMDZFXHUzMDY3XHUzMDAxXHU5MDUzXHU3QUVGXHUzMDY3XHUzMDcyXHUzMDY4XHU0RjExXHUzMDdGXHUzMDY3XHUzMDU5XHUzMDAyJ1xuICAgICAgICAgICAgOiAnXHUzMDYxXHUzMDg3XHUzMDYzXHUzMDY4XHU3NUIyXHUzMDhDXHUzMDY2XHUzMDU3XHUzMDdFXHUzMDYzXHUzMDVGXHUzMDZFXHUzMDY3XHUzMDAxXHU2RTI5XHU2Q0M5XHUzMDkyXHU2MDFEXHUzMDQ0XHU2RDZFXHUzMDRCXHUzMDc5XHUzMDZBXHUzMDRDXHUzMDg5XHUzMDcyXHUzMDY4XHU0RjExXHUzMDdGXHUzMDY3XHUzMDU5XHUzMDAyJyxcbiAgICAgICAgKTtcbiAgICAgIH1cbiAgICB9IGVsc2UgaWYgKHRoaXMuc2NyZWVuID09PSAndGl0bGUnKSB7XG4gICAgICAvLyBHZW50bGUgc2NlbmljIG9yYml0IGFyb3VuZCB0aGUgcGFya2VkIGJlYXIgY3ViIG1vdG9yY3ljbGVcbiAgICAgIGNvbnN0IGFuZ2xlID0gdGhpcy5lbGFwc2VkICogMC4yOCArIDAuNTU7XG4gICAgICBjb25zdCByYWRpdXMgPSA1LjQ7XG4gICAgICBjb25zdCB0YXJnZXRQb3MgPSBuZXcgVEhSRUUuVmVjdG9yMyhcbiAgICAgICAgdGhpcy5iaWtlLnBvc2l0aW9uLnggKyBNYXRoLnNpbihhbmdsZSkgKiByYWRpdXMsXG4gICAgICAgIHRoaXMuYmlrZS5wb3NpdGlvbi55ICsgMi40LFxuICAgICAgICB0aGlzLmJpa2UucG9zaXRpb24ueiArIE1hdGguY29zKGFuZ2xlKSAqIHJhZGl1cyxcbiAgICAgICk7XG4gICAgICB0aGlzLmNhbWVyYS5wb3NpdGlvbi5jb3B5KHRhcmdldFBvcyk7XG4gICAgICB0aGlzLmNhbWVyYS5sb29rQXQodGhpcy5iaWtlLnBvc2l0aW9uLngsIHRoaXMuYmlrZS5wb3NpdGlvbi55ICsgMS4wNSwgdGhpcy5iaWtlLnBvc2l0aW9uLnopO1xuICAgIH1cblxuICAgIC8vIE1vdmUgc2hhZG93LWNhc3RpbmcgZGlyZWN0aW9uYWwgbGlnaHQgdG8gZm9sbG93IHRoZSBiaWtlIHRpZ2h0bHlcbiAgICB0aGlzLnN1bkxpZ2h0LnBvc2l0aW9uLnNldChcbiAgICAgIHRoaXMuYmlrZS5wb3NpdGlvbi54ICsgMjQsXG4gICAgICB0aGlzLmJpa2UucG9zaXRpb24ueSArIDM4LFxuICAgICAgdGhpcy5iaWtlLnBvc2l0aW9uLnogKyAyMCxcbiAgICApO1xuICAgIHRoaXMuc3VuTGlnaHQudGFyZ2V0LnBvc2l0aW9uLmNvcHkodGhpcy5iaWtlLnBvc2l0aW9uKTtcblxuICAgIHRoaXMuYXVkaW8udXBkYXRlQ29udGludW91cyhNYXRoLmFicyh0aGlzLmJpa2Uuc3BlZWQpIC8gMTYuNSwgdGhpcy53ZWF0aGVyLmN1cnJlbnQsIGlzUGxheWluZyk7XG5cbiAgICBpZiAod2luZG93LmdhbWUpIHtcbiAgICAgIHdpbmRvdy5nYW1lLnN0YXRlID0gdGhpcy5idWlsZFN0YXRlU25hcHNob3QoKTtcbiAgICB9XG4gICAgdGhpcy5odWQuc3luYyh0aGlzLmJ1aWxkU3RhdGVTbmFwc2hvdCgpKTtcbiAgfVxuXG4gIHByaXZhdGUgY2hlY2tXb3JsZEludGVyYWN0aW9ucyhkdDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3QgYnAgPSB0aGlzLmJpa2UucG9zaXRpb247XG5cbiAgICAvLyAxLiBDb2xsZWN0IEdvbGRlbiBBY29ybnNcbiAgICBmb3IgKGNvbnN0IGEgb2YgdGhpcy53b3JsZC5hY29ybnMpIHtcbiAgICAgIGlmIChhLmNvbGxlY3RlZCkgY29udGludWU7XG4gICAgICBjb25zdCBkeCA9IGJwLnggLSBhLnBvc2l0aW9uLng7XG4gICAgICBjb25zdCBkeiA9IGJwLnogLSBhLnBvc2l0aW9uLno7XG4gICAgICBpZiAoZHggKiBkeCArIGR6ICogZHogPCAyLjIgKiAyLjIpIHtcbiAgICAgICAgYS5jb2xsZWN0ZWQgPSB0cnVlO1xuICAgICAgICBhLnJlc3Bhd25UaW1lciA9IDY1O1xuICAgICAgICBhLm1lc2gudmlzaWJsZSA9IGZhbHNlO1xuICAgICAgICB0aGlzLmFjb3JucyArPSAxO1xuICAgICAgICB0aGlzLnRvdGFsQWNvcm5zICs9IDE7XG4gICAgICAgIHRoaXMudW5kZWxpdmVyZWRBY29ybnMgKz0gMTtcbiAgICAgICAgdGhpcy5zY29yZSArPSAxMDA7XG4gICAgICAgIHRoaXMuYXVkaW8ucGxheVNmeCgnYWNvcm4nLCAwLjcpO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIDIuIFdhbmRlcmluZyBIZWRnZWhvZ3MgY29sbGlzaW9uXG4gICAgZm9yIChjb25zdCBoIG9mIHRoaXMud29ybGQuaGVkZ2Vob2dzKSB7XG4gICAgICBpZiAoaC5idW1wQ29vbGRvd24gPiAwKSBjb250aW51ZTtcbiAgICAgIGNvbnN0IGR4ID0gYnAueCAtIGgubWVzaC5wb3NpdGlvbi54O1xuICAgICAgY29uc3QgZHogPSBicC56IC0gaC5tZXNoLnBvc2l0aW9uLno7XG4gICAgICBpZiAoZHggKiBkeCArIGR6ICogZHogPCAxLjM1ICogMS4zNSkge1xuICAgICAgICBoLmJ1bXBDb29sZG93biA9IDIuMDtcbiAgICAgICAgaC5wYXVzZVRpbWVyID0gMi4wO1xuICAgICAgICB0aGlzLmJpa2UuYXBwbHlCdW1wQm91bmNlKCk7XG4gICAgICAgIHRoaXMuYXVkaW8ucGxheVNmeCgnYnVtcCcsIDAuNyk7XG4gICAgICAgIHRoaXMuaHVkLnNob3dUb2FzdCgnXHVEODNFXHVERDk0IFx1MzA0Mlx1MzA2M1x1RkYwMVx1MzBDRlx1MzBFQVx1MzBDRFx1MzBCQVx1MzBERlx1MzA2OFx1MzA1NFx1MzA2M1x1MzA2NFx1MzA5M1x1MzA1M1x1RkYwMVx1RkYwOFNwYWNlXHUzMDZFXHUzMEQ5XHUzMEVCXHUzMDY3XHU2QjYyXHUzMDdFXHUzMDYzXHUzMDY2XHUzMDRGXHUzMDhDXHUzMDhCXHUzMDg4XHVGRjA5JywgJ3dhcm4nLCAzLjApO1xuICAgICAgfVxuICAgIH1cblxuICAgIC8vIDJiLiBPbmNvbWluZyBUcmFmZmljIGNvbGxpc2lvbiAocmlnaHQtc2lkZSBvcHBvc2luZyBsYW5lKVxuICAgIGNvbnN0IHRyYWZmaWNIaXQgPSB0aGlzLnRyYWZmaWMuY2hlY2tCaWtlQ29sbGlzaW9uKGJwLCAwLjY4KTtcbiAgICBpZiAodHJhZmZpY0hpdCkge1xuICAgICAgdGhpcy5iaWtlLmFwcGx5VHJhZmZpY0J1bXAoXG4gICAgICAgIHRyYWZmaWNIaXQuc2VwYXJhdGlvblgsXG4gICAgICAgIHRyYWZmaWNIaXQuc2VwYXJhdGlvblosXG4gICAgICAgIHRyYWZmaWNIaXQubm9ybWFsWCxcbiAgICAgICAgdHJhZmZpY0hpdC5ub3JtYWxaLFxuICAgICAgKTtcbiAgICAgIHRoaXMuYXVkaW8ucGxheVNmeCgnYnVtcCcsIDAuNzUpO1xuICAgICAgdGhpcy5hdWRpby5wbGF5U2Z4KCdob3JuJywgMC41NSk7XG4gICAgICB0aGlzLmh1ZC5zaG93VG9hc3QoJ1x1RDgzRFx1REU5NyBcdTMwNEFcdTMwNjNcdTMwNjhcdUZGMDFcdTVCRkVcdTU0MTFcdThFQ0FcdTMwNjhcdTMwNTRcdTMwNjNcdTMwNjRcdTMwOTNcdTMwNTNcdUZGMDFcdTVERTZcdTUwNzRcdThFQ0FcdTdEREFcdTMwOTJcdThENzBcdTMwOERcdTMwNDYnLCAnd2FybicsIDMuMik7XG4gICAgfVxuXG4gICAgLy8gMy4gUmVzdCBTdG9wcyAoZnVlbCArIGFjb3JuIGRlbGl2ZXJ5KSAmIEhvdCBTcHJpbmdzIChlbmVyZ3kgcmVzdG9yZSlcbiAgICBmb3IgKGNvbnN0IHNwb3Qgb2YgdGhpcy53b3JsZC5zcG90cykge1xuICAgICAgY29uc3QgZHggPSBicC54IC0gc3BvdC56b25lQ2VudGVyLng7XG4gICAgICBjb25zdCBkeiA9IGJwLnogLSBzcG90LnpvbmVDZW50ZXIuejtcbiAgICAgIGlmIChkeCAqIGR4ICsgZHogKiBkeiA8IHNwb3QucmFkaXVzICogc3BvdC5yYWRpdXMpIHtcbiAgICAgICAgaWYgKHNwb3Qua2luZCA9PT0gJ3Jlc3QnKSB7XG4gICAgICAgICAgY29uc3QgcHJldkZ1ZWwgPSB0aGlzLmJpa2UuZnVlbDtcbiAgICAgICAgICB0aGlzLmJpa2UuZnVlbCA9IE1hdGgubWluKDEwMCwgdGhpcy5iaWtlLmZ1ZWwgKyAzOCAqIGR0KTtcbiAgICAgICAgICBpZiAodGhpcy51bmRlbGl2ZXJlZEFjb3JucyA+IDApIHtcbiAgICAgICAgICAgIGNvbnN0IGJvbnVzID0gdGhpcy51bmRlbGl2ZXJlZEFjb3JucyAqIDUwO1xuICAgICAgICAgICAgdGhpcy5zY29yZSArPSBib251cztcbiAgICAgICAgICAgIHRoaXMuaHVkLnNob3dUb2FzdChcbiAgICAgICAgICAgICAgYFx1MjZGRCAke3Nwb3QubmFtZUphfVx1RkYxQVx1N0Q2Nlx1NkNCOVx1RkYwNlx1MzA2OVx1MzA5M1x1MzA1MFx1MzA4QSR7dGhpcy51bmRlbGl2ZXJlZEFjb3Juc31cdTUwMEJcdTMwOTJcdTMwNEFcdTVDNEFcdTMwNTFcdUZGMDFcdUZGMDgrJHtib251c31cdTcwQjlcdUZGMDlgLFxuICAgICAgICAgICAgICAnbm9ybWFsJyxcbiAgICAgICAgICAgICAgMy40LFxuICAgICAgICAgICAgKTtcbiAgICAgICAgICAgIHRoaXMudW5kZWxpdmVyZWRBY29ybnMgPSAwO1xuICAgICAgICAgICAgdGhpcy5hY3RpdmVTcG90VG9hc3RDb29sZG93biA9IDMuNjtcbiAgICAgICAgICAgIHRoaXMuYXVkaW8ucGxheVNmeCgnY2hlY2twb2ludCcsIDAuNzUpO1xuICAgICAgICAgIH0gZWxzZSBpZiAocHJldkZ1ZWwgPCA5NiAmJiB0aGlzLmFjdGl2ZVNwb3RUb2FzdENvb2xkb3duIDw9IDApIHtcbiAgICAgICAgICAgIHRoaXMuaHVkLnNob3dUb2FzdChgXHUyNkZEICR7c3BvdC5uYW1lSmF9XHUzMDY3XHU3RDY2XHU2Q0I5XHU0RTJEXHUyMDI2IFx1NzFDM1x1NjU5OVx1MzA3RVx1MzA5M1x1MzA1Rlx1MzA5M1x1MzA2Qlx1MzA1N1x1MzA4OFx1MzA0Nlx1RkYwMWAsICdub3JtYWwnLCAyLjQpO1xuICAgICAgICAgICAgdGhpcy5hY3RpdmVTcG90VG9hc3RDb29sZG93biA9IDMuMjtcbiAgICAgICAgICAgIHRoaXMuYXVkaW8ucGxheVNmeCgnY2hlY2twb2ludCcsIDAuNSk7XG4gICAgICAgICAgfVxuICAgICAgICB9IGVsc2UgaWYgKHNwb3Qua2luZCA9PT0gJ29uc2VuJykge1xuICAgICAgICAgIGNvbnN0IHByZXZFbmVyZ3kgPSB0aGlzLmJpa2UuZW5lcmd5O1xuICAgICAgICAgIHRoaXMuYmlrZS5lbmVyZ3kgPSBNYXRoLm1pbigxMDAsIHRoaXMuYmlrZS5lbmVyZ3kgKyA0MiAqIGR0KTtcbiAgICAgICAgICBpZiAocHJldkVuZXJneSA8IDk2ICYmIHRoaXMuYWN0aXZlU3BvdFRvYXN0Q29vbGRvd24gPD0gMCkge1xuICAgICAgICAgICAgdGhpcy5odWQuc2hvd1RvYXN0KGBcdTI2NjggJHtzcG90Lm5hbWVKYX1cdTMwNjdcdTMwN0RcdTMwNEJcdTMwN0RcdTMwNEJcdTU2REVcdTVGQTlcdTRFMkRcdTIwMjYgXHUzMDQ0XHUzMDQ0XHU2RTZGXHUzMDYwXHUzMDZBXHUzMDFDYCwgJ29uc2VuJywgMy4wKTtcbiAgICAgICAgICAgIHRoaXMuYWN0aXZlU3BvdFRvYXN0Q29vbGRvd24gPSAzLjY7XG4gICAgICAgICAgICB0aGlzLmF1ZGlvLnBsYXlTZngoJ29uc2VuJywgMC43NSk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgLy8gNC4gU2NlbmljIEFyZWEgQ2hlY2twb2ludHNcbiAgICBjb25zdCBuZWFyZXN0ID0gdGhpcy5yb2FkLmdldE5lYXJlc3RTYW1wbGUoYnAueCwgYnAueik7XG4gICAgY29uc3QgYXJlYU5hbWUgPSB0aGlzLnJvYWQuZ2V0QXJlYU5hbWVBdFQobmVhcmVzdC5zYW1wbGUudCk7XG4gICAgaWYgKGFyZWFOYW1lICE9PSB0aGlzLmxhc3RBcmVhTmFtZSkge1xuICAgICAgdGhpcy5sYXN0QXJlYU5hbWUgPSBhcmVhTmFtZTtcbiAgICAgIHRoaXMuc2NvcmUgKz0gMTUwO1xuICAgICAgdGhpcy5hdWRpby5wbGF5U2Z4KCdjaGVja3BvaW50JywgMC41NSk7XG4gICAgICB0aGlzLmh1ZC5zaG93VG9hc3QoYFx1RDgzRVx1REVBNyBcdTMwMEMke2FyZWFOYW1lfVx1MzAwRFx1MzA2Qlx1NTIzMFx1Nzc0MFx1RkYwMVx1RkYwOCsxNTBcdTcwQjlcdUZGMDlgLCAnbm9ybWFsJywgMi44KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHRyaWdnZXJHYW1lT3ZlcihyZWFzb25KYTogc3RyaW5nKTogdm9pZCB7XG4gICAgdGhpcy5zY3JlZW4gPSAnZ2FtZW92ZXInO1xuICAgIHRoaXMuaXNEcmFnZ2luZ0NhbWVyYSA9IGZhbHNlO1xuICAgIHRoaXMuY2FudmFzLmNsYXNzTGlzdC5yZW1vdmUoJ2RyYWdnaW5nJyk7XG4gICAgc2V0VG91Y2hDb250cm9scyhmYWxzZSk7XG4gICAgaWYgKHRoaXMuc2NvcmUgPiB0aGlzLnNhdmVEYXRhLmhpZ2hTY29yZSkge1xuICAgICAgdGhpcy5zYXZlRGF0YS5oaWdoU2NvcmUgPSB0aGlzLnNjb3JlO1xuICAgIH1cbiAgICBjb25zdCBrbSA9IHRoaXMuYmlrZS5kaXN0YW5jZU0gLyAxMDAwO1xuICAgIGlmIChrbSA+IHRoaXMuc2F2ZURhdGEuYmVzdERpc3RhbmNlS20pIHtcbiAgICAgIHRoaXMuc2F2ZURhdGEuYmVzdERpc3RhbmNlS20gPSBrbTtcbiAgICB9XG4gICAgcGVyc2lzdFNhdmVEYXRhKHRoaXMuc2F2ZURhdGEpO1xuICAgIHRoaXMuaHVkLnNob3dHYW1lT3ZlcihyZWFzb25KYSwgdGhpcy5idWlsZFN0YXRlU25hcHNob3QoKSk7XG4gIH1cblxuICBwcml2YXRlIHNuYXBDYW1lcmFCZWhpbmRCaWtlKCk6IHZvaWQge1xuICAgIHRoaXMuY2FtZXJhWWF3T2Zmc2V0ID0gMDtcbiAgICB0aGlzLmNhbWVyYVBpdGNoT2Zmc2V0ID0gMDtcbiAgICB0aGlzLmNhbWVyYVJldHVybkRlbGF5ID0gMDtcbiAgICB0aGlzLmlzRHJhZ2dpbmdDYW1lcmEgPSBmYWxzZTtcbiAgICB0aGlzLmNhbnZhcy5jbGFzc0xpc3QucmVtb3ZlKCdkcmFnZ2luZycpO1xuXG4gICAgY29uc3QgZm9yd2FyZFggPSAtTWF0aC5zaW4odGhpcy5iaWtlLmhlYWRpbmcpO1xuICAgIGNvbnN0IGZvcndhcmRaID0gLU1hdGguY29zKHRoaXMuYmlrZS5oZWFkaW5nKTtcbiAgICB0aGlzLmNhbWVyYVBvcy5zZXQoXG4gICAgICB0aGlzLmJpa2UucG9zaXRpb24ueCAtIGZvcndhcmRYICogNi40LFxuICAgICAgdGhpcy5iaWtlLnBvc2l0aW9uLnkgKyAzLjIsXG4gICAgICB0aGlzLmJpa2UucG9zaXRpb24ueiAtIGZvcndhcmRaICogNi40LFxuICAgICk7XG4gICAgdGhpcy5jYW1lcmFMb29rLnNldChcbiAgICAgIHRoaXMuYmlrZS5wb3NpdGlvbi54ICsgZm9yd2FyZFggKiA0LjUsXG4gICAgICB0aGlzLmJpa2UucG9zaXRpb24ueSArIDEuMzUsXG4gICAgICB0aGlzLmJpa2UucG9zaXRpb24ueiArIGZvcndhcmRaICogNC41LFxuICAgICk7XG4gICAgdGhpcy5jYW1lcmEucG9zaXRpb24uY29weSh0aGlzLmNhbWVyYVBvcyk7XG4gICAgdGhpcy5jYW1lcmEubG9va0F0KHRoaXMuY2FtZXJhTG9vayk7XG4gIH1cblxuICBwcml2YXRlIHVwZGF0ZUNoYXNlQ2FtZXJhKGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBjb25zdCBmb3J3YXJkWCA9IC1NYXRoLnNpbih0aGlzLmJpa2UuaGVhZGluZyk7XG4gICAgY29uc3QgZm9yd2FyZFogPSAtTWF0aC5jb3ModGhpcy5iaWtlLmhlYWRpbmcpO1xuICAgIGNvbnN0IHNwZWVkUmF0aW8gPSBNYXRoLm1pbigxLCBNYXRoLmFicyh0aGlzLmJpa2Uuc3BlZWQpIC8gMTYuNSk7XG4gICAgY29uc3QgZGlzdCA9IDYuMiArIHNwZWVkUmF0aW8gKiAxLjE7XG4gICAgY29uc3QgaGVpZ2h0ID0gMy4xICsgc3BlZWRSYXRpbyAqIDAuMzU7XG5cbiAgICAvLyBXaGVuIG5vdCBkcmFnZ2luZywgd2FpdCBicmllZmx5IHRoZW4gZ2VudGx5IGVhc2UgY2FtZXJhIGJhY2sgYmVoaW5kIHRoZSBiaWtlIHdoaWxlIGRyaXZpbmdcbiAgICBpZiAoIXRoaXMuaXNEcmFnZ2luZ0NhbWVyYSkge1xuICAgICAgaWYgKHRoaXMuY2FtZXJhUmV0dXJuRGVsYXkgPiAwKSB7XG4gICAgICAgIHRoaXMuY2FtZXJhUmV0dXJuRGVsYXkgPSBNYXRoLm1heCgwLCB0aGlzLmNhbWVyYVJldHVybkRlbGF5IC0gZHQgKiAoMSArIHNwZWVkUmF0aW8gKiAxLjIpKTtcbiAgICAgIH0gZWxzZSBpZiAoTWF0aC5hYnModGhpcy5iaWtlLnNwZWVkKSA+IDAuNikge1xuICAgICAgICBjb25zdCByZXR1cm5FYXNlID0gMSAtIE1hdGguZXhwKC1kdCAqICgxLjggKyBzcGVlZFJhdGlvICogMi4yKSk7XG4gICAgICAgIHRoaXMuY2FtZXJhWWF3T2Zmc2V0ID0gVEhSRUUuTWF0aFV0aWxzLmxlcnAodGhpcy5jYW1lcmFZYXdPZmZzZXQsIDAsIHJldHVybkVhc2UpO1xuICAgICAgICB0aGlzLmNhbWVyYVBpdGNoT2Zmc2V0ID0gVEhSRUUuTWF0aFV0aWxzLmxlcnAodGhpcy5jYW1lcmFQaXRjaE9mZnNldCwgMCwgcmV0dXJuRWFzZSk7XG4gICAgICAgIGlmIChNYXRoLmFicyh0aGlzLmNhbWVyYVlhd09mZnNldCkgPCAwLjAwMikgdGhpcy5jYW1lcmFZYXdPZmZzZXQgPSAwO1xuICAgICAgICBpZiAoTWF0aC5hYnModGhpcy5jYW1lcmFQaXRjaE9mZnNldCkgPCAwLjAwMikgdGhpcy5jYW1lcmFQaXRjaE9mZnNldCA9IDA7XG4gICAgICB9XG4gICAgfVxuXG4gICAgY29uc3QgcGl2b3RZID0gdGhpcy5iaWtlLnBvc2l0aW9uLnkgKyAxLjM1O1xuICAgIGNvbnN0IGJhc2VIZWlnaHRPZmZzZXQgPSBoZWlnaHQgLSAxLjM1O1xuICAgIGNvbnN0IG9yYml0UmFkaXVzID0gTWF0aC5oeXBvdChkaXN0LCBiYXNlSGVpZ2h0T2Zmc2V0KTtcbiAgICBjb25zdCBkZWZhdWx0UGl0Y2ggPSBNYXRoLmF0YW4yKGJhc2VIZWlnaHRPZmZzZXQsIGRpc3QpO1xuXG4gICAgY29uc3QgZWZmZWN0aXZlWWF3ID0gdGhpcy5iaWtlLmhlYWRpbmcgKyB0aGlzLmNhbWVyYVlhd09mZnNldDtcbiAgICBjb25zdCBlZmZlY3RpdmVQaXRjaCA9IFRIUkVFLk1hdGhVdGlscy5jbGFtcChkZWZhdWx0UGl0Y2ggKyB0aGlzLmNhbWVyYVBpdGNoT2Zmc2V0LCAwLjA0LCAxLjEyKTtcblxuICAgIGNvbnN0IGhvcml6RGlzdCA9IE1hdGguY29zKGVmZmVjdGl2ZVBpdGNoKSAqIG9yYml0UmFkaXVzO1xuICAgIGNvbnN0IHZlcnRPZmZzZXQgPSBNYXRoLnNpbihlZmZlY3RpdmVQaXRjaCkgKiBvcmJpdFJhZGl1cztcbiAgICBjb25zdCBiZWhpbmRYID0gTWF0aC5zaW4oZWZmZWN0aXZlWWF3KTtcbiAgICBjb25zdCBiZWhpbmRaID0gTWF0aC5jb3MoZWZmZWN0aXZlWWF3KTtcblxuICAgIGNvbnN0IGRlc2lyZWRQb3MgPSBuZXcgVEhSRUUuVmVjdG9yMyhcbiAgICAgIHRoaXMuYmlrZS5wb3NpdGlvbi54ICsgYmVoaW5kWCAqIGhvcml6RGlzdCxcbiAgICAgIHBpdm90WSArIHZlcnRPZmZzZXQsXG4gICAgICB0aGlzLmJpa2UucG9zaXRpb24ueiArIGJlaGluZFogKiBob3JpekRpc3QsXG4gICAgKTtcbiAgICAvLyBQcmV2ZW50IGNhbWVyYSBmcm9tIGRpcHBpbmcgYmVsb3cgdGVycmFpblxuICAgIGNvbnN0IGNhbUdyb3VuZCA9IHRoaXMucm9hZC5jb21wdXRlVGVycmFpbkhlaWdodChkZXNpcmVkUG9zLngsIGRlc2lyZWRQb3Mueik7XG4gICAgaWYgKGRlc2lyZWRQb3MueSA8IGNhbUdyb3VuZCArIDEuMikge1xuICAgICAgZGVzaXJlZFBvcy55ID0gY2FtR3JvdW5kICsgMS4yO1xuICAgIH1cblxuICAgIC8vIENlbnRlciBmb2N1cyBvbiB0aGUgbW90b3JjeWNsZS9yaWRlciB3aGVuIG9yYml0aW5nLCBhbmQgbG9vayBmdXJ0aGVyIGFoZWFkIGluIGRlZmF1bHQgY2hhc2Ugdmlld1xuICAgIGNvbnN0IG9yYml0QmxlbmQgPSBNYXRoLm1pbigxLCBNYXRoLmh5cG90KHRoaXMuY2FtZXJhWWF3T2Zmc2V0LCB0aGlzLmNhbWVyYVBpdGNoT2Zmc2V0KSAvIDAuMzUpO1xuICAgIGNvbnN0IGxvb2tBaGVhZCA9ICg0LjUgKyBzcGVlZFJhdGlvICogMi41KSAqICgxIC0gb3JiaXRCbGVuZCk7XG4gICAgY29uc3QgZGVzaXJlZExvb2sgPSBuZXcgVEhSRUUuVmVjdG9yMyhcbiAgICAgIHRoaXMuYmlrZS5wb3NpdGlvbi54ICsgZm9yd2FyZFggKiBsb29rQWhlYWQsXG4gICAgICBwaXZvdFksXG4gICAgICB0aGlzLmJpa2UucG9zaXRpb24ueiArIGZvcndhcmRaICogbG9va0FoZWFkLFxuICAgICk7XG5cbiAgICBjb25zdCBzbW9vdGhSYXRlID0gdGhpcy5pc0RyYWdnaW5nQ2FtZXJhID8gMTguMCA6IDYuNTtcbiAgICBjb25zdCBzbW9vdGggPSAxIC0gTWF0aC5leHAoLWR0ICogc21vb3RoUmF0ZSk7XG4gICAgdGhpcy5jYW1lcmFQb3MubGVycChkZXNpcmVkUG9zLCBzbW9vdGgpO1xuICAgIHRoaXMuY2FtZXJhTG9vay5sZXJwKGRlc2lyZWRMb29rLCBzbW9vdGgpO1xuICAgIHRoaXMuY2FtZXJhLnBvc2l0aW9uLmNvcHkodGhpcy5jYW1lcmFQb3MpO1xuICAgIHRoaXMuY2FtZXJhLmxvb2tBdCh0aGlzLmNhbWVyYUxvb2spO1xuICB9XG5cbiAgcHJpdmF0ZSBidWlsZFN0YXRlU25hcHNob3QoKTogR2FtZVN0YXRlU25hcHNob3Qge1xuICAgIGNvbnN0IHAgPSB0aGlzLmJpa2VcbiAgICAgID8ge1xuICAgICAgICAgIHg6IE51bWJlcih0aGlzLmJpa2UucG9zaXRpb24ueC50b0ZpeGVkKDIpKSxcbiAgICAgICAgICB5OiBOdW1iZXIodGhpcy5iaWtlLnBvc2l0aW9uLnkudG9GaXhlZCgyKSksXG4gICAgICAgICAgejogTnVtYmVyKHRoaXMuYmlrZS5wb3NpdGlvbi56LnRvRml4ZWQoMikpLFxuICAgICAgICAgIHNwZWVkS21oOiB0aGlzLmJpa2UuZ2V0U3BlZWRLbWgoKSxcbiAgICAgICAgICBoZWFkaW5nOiBOdW1iZXIodGhpcy5iaWtlLmhlYWRpbmcudG9GaXhlZCgyKSksXG4gICAgICAgICAgZnVlbDogTnVtYmVyKHRoaXMuYmlrZS5mdWVsLnRvRml4ZWQoMSkpLFxuICAgICAgICAgIGVuZXJneTogTnVtYmVyKHRoaXMuYmlrZS5lbmVyZ3kudG9GaXhlZCgxKSksXG4gICAgICAgICAgdGlyZUxldmVsOiB0aGlzLmJpa2UudGlyZUxldmVsLFxuICAgICAgICAgIGFjb3JuczogdGhpcy5hY29ybnMsXG4gICAgICAgICAgdG90YWxBY29ybnM6IHRoaXMudG90YWxBY29ybnMsXG4gICAgICAgICAgZGlzdGFuY2VLbTogTnVtYmVyKCh0aGlzLmJpa2UuZGlzdGFuY2VNIC8gMTAwMCkudG9GaXhlZCgyKSksXG4gICAgICAgICAgYXJlYU5hbWU6IHRoaXMubGFzdEFyZWFOYW1lLFxuICAgICAgICB9XG4gICAgICA6IHtcbiAgICAgICAgICB4OiAwLFxuICAgICAgICAgIHk6IDAsXG4gICAgICAgICAgejogMCxcbiAgICAgICAgICBzcGVlZEttaDogMCxcbiAgICAgICAgICBoZWFkaW5nOiAwLFxuICAgICAgICAgIGZ1ZWw6IDEwMCxcbiAgICAgICAgICBlbmVyZ3k6IDEwMCxcbiAgICAgICAgICB0aXJlTGV2ZWw6IDEsXG4gICAgICAgICAgYWNvcm5zOiAwLFxuICAgICAgICAgIHRvdGFsQWNvcm5zOiAwLFxuICAgICAgICAgIGRpc3RhbmNlS206IDAsXG4gICAgICAgICAgYXJlYU5hbWU6ICdcdTY3MjhcdTZGMEZcdTMwOENcdTY1RTVcdTMwNkVcdTY4RUUnLFxuICAgICAgICB9O1xuXG4gICAgcmV0dXJuIHtcbiAgICAgIHNjcmVlbjogdGhpcy5zY3JlZW4sXG4gICAgICBzY29yZTogdGhpcy5zY29yZSxcbiAgICAgIGhpZ2hTY29yZTogTWF0aC5tYXgodGhpcy5zYXZlRGF0YS5oaWdoU2NvcmUsIHRoaXMuc2NvcmUpLFxuICAgICAgbGl2ZXM6IDEsXG4gICAgICB3ZWF0aGVyOiB0aGlzLndlYXRoZXIgPyB0aGlzLndlYXRoZXIuY3VycmVudCA6ICdjbGVhcicsXG4gICAgICBwYXVzZWQ6IHRoaXMucGF1c2VkLFxuICAgICAgcGxheWVyOiBwLFxuICAgICAgY2FtZXJhOiB7XG4gICAgICAgIHlhd09mZnNldDogTnVtYmVyKHRoaXMuY2FtZXJhWWF3T2Zmc2V0LnRvRml4ZWQoMykpLFxuICAgICAgICBwaXRjaE9mZnNldDogTnVtYmVyKHRoaXMuY2FtZXJhUGl0Y2hPZmZzZXQudG9GaXhlZCgzKSksXG4gICAgICAgIGlzRHJhZ2dpbmc6IHRoaXMuaXNEcmFnZ2luZ0NhbWVyYSxcbiAgICAgIH0sXG4gICAgICB0cmFmZmljOiB7XG4gICAgICAgIGFjdGl2ZUNvdW50OiB0aGlzLnRyYWZmaWMgPyB0aGlzLnRyYWZmaWMudmVoaWNsZXMubGVuZ3RoIDogMCxcbiAgICAgIH0sXG4gICAgfTtcbiAgfVxuXG4gIHByaXZhdGUgZXhwb3NlV2luZG93SGFuZGxlKCk6IHZvaWQge1xuICAgIHdpbmRvdy5nYW1lID0ge1xuICAgICAgc3RhdGU6IHRoaXMuYnVpbGRTdGF0ZVNuYXBzaG90KCksXG4gICAgICBzaW06IChzZWNvbmRzOiBudW1iZXIpID0+IHtcbiAgICAgICAgY29uc3Qgc3RlcHMgPSBNYXRoLm1heCgxLCBNYXRoLnJvdW5kKHNlY29uZHMgKiA2MCkpO1xuICAgICAgICBjb25zdCBmaXhlZER0ID0gc2Vjb25kcyAvIHN0ZXBzO1xuICAgICAgICBmb3IgKGxldCBpID0gMDsgaSA8IHN0ZXBzOyBpKyspIHtcbiAgICAgICAgICB0aGlzLnN0ZXBTaW11bGF0aW9uKE1hdGgubWluKDAuMDUsIGZpeGVkRHQpKTtcbiAgICAgICAgfVxuICAgICAgICB0aGlzLnJlbmRlcmVyLnJlbmRlcih0aGlzLnNjZW5lLCB0aGlzLmNhbWVyYSk7XG4gICAgICB9LFxuICAgICAgcGF1c2U6ICgpID0+IHtcbiAgICAgICAgdGhpcy5wYXVzZWQgPSB0cnVlO1xuICAgICAgfSxcbiAgICAgIHJlc3VtZTogKCkgPT4ge1xuICAgICAgICB0aGlzLnBhdXNlZCA9IGZhbHNlO1xuICAgICAgfSxcbiAgICAgIHNldFdlYXRoZXI6ICh3OiBXZWF0aGVyVHlwZSkgPT4ge1xuICAgICAgICB0aGlzLndlYXRoZXIuc2V0V2VhdGhlcih3LCB0cnVlKTtcbiAgICAgICAgdGhpcy5odWQuc3luYyh0aGlzLmJ1aWxkU3RhdGVTbmFwc2hvdCgpKTtcbiAgICAgIH0sXG4gICAgICB3YXJwVG9TcG90OiAoa2luZDogJ29uc2VuJyB8ICdyZXN0JyB8ICdhY29ybicgfCAnaGVkZ2Vob2cnKSA9PiB7XG4gICAgICAgIGlmIChraW5kID09PSAnb25zZW4nIHx8IGtpbmQgPT09ICdyZXN0Jykge1xuICAgICAgICAgIGNvbnN0IHNwb3QgPSB0aGlzLndvcmxkLnNwb3RzLmZpbmQoKHMpID0+IHMua2luZCA9PT0ga2luZCk7XG4gICAgICAgICAgaWYgKHNwb3QpIHtcbiAgICAgICAgICAgIGNvbnN0IGluZm8gPSB0aGlzLnJvYWQuZ2V0UG9pbnRPblJvYWQoc3BvdC5yb2FkVCwgMCk7XG4gICAgICAgICAgICB0aGlzLmJpa2UucG9zaXRpb24uY29weShzcG90LnpvbmVDZW50ZXIpO1xuICAgICAgICAgICAgdGhpcy5iaWtlLmhlYWRpbmcgPSBNYXRoLmF0YW4yKC1pbmZvLnRhbmdlbnQueCwgLWluZm8udGFuZ2VudC56KTtcbiAgICAgICAgICAgIHRoaXMuYmlrZS5zcGVlZCA9IDA7XG4gICAgICAgICAgICB0aGlzLnNuYXBDYW1lcmFCZWhpbmRCaWtlKCk7XG4gICAgICAgICAgfVxuICAgICAgICB9IGVsc2UgaWYgKGtpbmQgPT09ICdhY29ybicpIHtcbiAgICAgICAgICBjb25zdCBhID0gdGhpcy53b3JsZC5hY29ybnMuZmluZCgoaXRlbSkgPT4gIWl0ZW0uY29sbGVjdGVkKTtcbiAgICAgICAgICBpZiAoYSkge1xuICAgICAgICAgICAgdGhpcy5iaWtlLnBvc2l0aW9uLmNvcHkoYS5wb3NpdGlvbik7XG4gICAgICAgICAgICB0aGlzLnNuYXBDYW1lcmFCZWhpbmRCaWtlKCk7XG4gICAgICAgICAgfVxuICAgICAgICB9IGVsc2UgaWYgKGtpbmQgPT09ICdoZWRnZWhvZycpIHtcbiAgICAgICAgICBjb25zdCBoID0gdGhpcy53b3JsZC5oZWRnZWhvZ3NbMF07XG4gICAgICAgICAgaWYgKGgpIHtcbiAgICAgICAgICAgIHRoaXMuYmlrZS5wb3NpdGlvbi5jb3B5KGgubWVzaC5wb3NpdGlvbik7XG4gICAgICAgICAgICB0aGlzLnNuYXBDYW1lcmFCZWhpbmRCaWtlKCk7XG4gICAgICAgICAgfVxuICAgICAgICB9XG4gICAgICAgIHRoaXMucmVuZGVyZXIucmVuZGVyKHRoaXMuc2NlbmUsIHRoaXMuY2FtZXJhKTtcbiAgICAgIH0sXG4gICAgICBzcGF3bk9uY29taW5nQ2FyOiAoYWhlYWRNZXRlcnMgPSAyOCwga2luZEluZGV4PzogbnVtYmVyKSA9PiB7XG4gICAgICAgIGNvbnN0IG5lYXJlc3QgPSB0aGlzLnJvYWQuZ2V0TmVhcmVzdFNhbXBsZSh0aGlzLmJpa2UucG9zaXRpb24ueCwgdGhpcy5iaWtlLnBvc2l0aW9uLnopO1xuICAgICAgICB0aGlzLnRyYWZmaWMuc3Bhd25BaGVhZE9mKG5lYXJlc3Quc2FtcGxlLnQsIGFoZWFkTWV0ZXJzLCBraW5kSW5kZXgpO1xuICAgICAgICB0aGlzLnJlbmRlcmVyLnJlbmRlcih0aGlzLnNjZW5lLCB0aGlzLmNhbWVyYSk7XG4gICAgICB9LFxuICAgIH07XG4gIH1cblxuICBwcml2YXRlIGxvb3AodGltZTogbnVtYmVyKTogdm9pZCB7XG4gICAgcmVxdWVzdEFuaW1hdGlvbkZyYW1lKCh0KSA9PiB0aGlzLmxvb3AodCkpO1xuICAgIHRoaXMudGltZXIudXBkYXRlKHRpbWUpO1xuICAgIGNvbnN0IGR0ID0gTWF0aC5taW4odGhpcy50aW1lci5nZXREZWx0YSgpLCAwLjA1KTtcbiAgICBpZiAodGhpcy5yZWFkeSAmJiAhdGhpcy5wYXVzZWQpIHtcbiAgICAgIHRoaXMuc3RlcFNpbXVsYXRpb24oZHQpO1xuICAgICAgdGhpcy5yZW5kZXJlci5yZW5kZXIodGhpcy5zY2VuZSwgdGhpcy5jYW1lcmEpO1xuICAgIH1cbiAgfVxufVxuXG5uZXcgUGF3c09uVGhlUGF0aEdhbWUoKTtcbiIsICJpbXBvcnQgeyBXZWF0aGVyVHlwZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgdHlwZSBTZnhOYW1lID0gJ2Fjb3JuJyB8ICdvbnNlbicgfCAndXBncmFkZScgfCAnYnVtcCcgfCAnYmVsbCcgfCAnY2hlY2twb2ludCcgfCAnc3BsYXNoJyB8ICdob3JuJztcblxuY29uc3QgU0ZYX1VSTFM6IFJlY29yZDxTZnhOYW1lLCBzdHJpbmc+ID0ge1xuICBhY29ybjogJ2Fzc2V0cy9hdWRpby9zZnhfYWNvcm4ud2F2JyxcbiAgb25zZW46ICdhc3NldHMvYXVkaW8vc2Z4X29uc2VuLndhdicsXG4gIHVwZ3JhZGU6ICdhc3NldHMvYXVkaW8vc2Z4X3VwZ3JhZGUud2F2JyxcbiAgYnVtcDogJ2Fzc2V0cy9hdWRpby9zZnhfYnVtcC53YXYnLFxuICBiZWxsOiAnYXNzZXRzL2F1ZGlvL3NmeF9iZWxsLndhdicsXG4gIGNoZWNrcG9pbnQ6ICdhc3NldHMvYXVkaW8vc2Z4X2NoZWNrcG9pbnQud2F2JyxcbiAgc3BsYXNoOiAnYXNzZXRzL2F1ZGlvL3NmeF9zcGxhc2gud2F2JyxcbiAgaG9ybjogJ2Fzc2V0cy9hdWRpby9zZnhfaG9ybi53YXYnLFxufTtcblxuZXhwb3J0IGNsYXNzIEF1ZGlvTWFuYWdlciB7XG4gIHByaXZhdGUgY3R4OiBBdWRpb0NvbnRleHQgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSBtYXN0ZXJHYWluOiBHYWluTm9kZSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGJnbUF1ZGlvOiBIVE1MQXVkaW9FbGVtZW50IHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgc2Z4QnVmZmVycyA9IG5ldyBNYXA8U2Z4TmFtZSwgQXVkaW9CdWZmZXI+KCk7XG4gIHByaXZhdGUgZW5naW5lT3NjOiBPc2NpbGxhdG9yTm9kZSB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIGVuZ2luZU9zYzI6IE9zY2lsbGF0b3JOb2RlIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgZW5naW5lR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSByYWluR2FpbjogR2Fpbk5vZGUgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSB1bmxvY2tlZCA9IGZhbHNlO1xuICBwcml2YXRlIG11dGVkID0gZmFsc2U7XG4gIHByaXZhdGUgbG9hZGluZ1N0YXJ0ZWQgPSBmYWxzZTtcblxuICBwdWJsaWMgaXNNdXRlZCgpOiBib29sZWFuIHtcbiAgICByZXR1cm4gdGhpcy5tdXRlZDtcbiAgfVxuXG4gIHB1YmxpYyBzZXRNdXRlZChtdXRlOiBib29sZWFuKTogdm9pZCB7XG4gICAgdGhpcy5tdXRlZCA9IG11dGU7XG4gICAgaWYgKHRoaXMubWFzdGVyR2FpbiAmJiB0aGlzLmN0eCkge1xuICAgICAgdGhpcy5tYXN0ZXJHYWluLmdhaW4uc2V0VGFyZ2V0QXRUaW1lKG11dGUgPyAwIDogMSwgdGhpcy5jdHguY3VycmVudFRpbWUsIDAuMDUpO1xuICAgIH1cbiAgICBpZiAodGhpcy5iZ21BdWRpbykge1xuICAgICAgdGhpcy5iZ21BdWRpby52b2x1bWUgPSBtdXRlID8gMCA6IDAuMjg7XG4gICAgfVxuICB9XG5cbiAgcHVibGljIHVubG9jaygpOiB2b2lkIHtcbiAgICBpZiAoIXRoaXMuY3R4KSB7XG4gICAgICBjb25zdCBBdWRpb0N0eCA9IHdpbmRvdy5BdWRpb0NvbnRleHQgfHwgKHdpbmRvdyBhcyB1bmtub3duIGFzIHsgd2Via2l0QXVkaW9Db250ZXh0OiB0eXBlb2YgQXVkaW9Db250ZXh0IH0pLndlYmtpdEF1ZGlvQ29udGV4dDtcbiAgICAgIGlmICghQXVkaW9DdHgpIHJldHVybjtcbiAgICAgIHRoaXMuY3R4ID0gbmV3IEF1ZGlvQ3R4KCk7XG4gICAgICB0aGlzLm1hc3RlckdhaW4gPSB0aGlzLmN0eC5jcmVhdGVHYWluKCk7XG4gICAgICB0aGlzLm1hc3RlckdhaW4uZ2Fpbi52YWx1ZSA9IHRoaXMubXV0ZWQgPyAwIDogMTtcbiAgICAgIHRoaXMubWFzdGVyR2Fpbi5jb25uZWN0KHRoaXMuY3R4LmRlc3RpbmF0aW9uKTtcbiAgICAgIHRoaXMuc2V0dXBQcm9jZWR1cmFsQmVkcygpO1xuICAgIH1cblxuICAgIGlmICh0aGlzLmN0eC5zdGF0ZSA9PT0gJ3N1c3BlbmRlZCcpIHtcbiAgICAgIHRoaXMuY3R4LnJlc3VtZSgpLmNhdGNoKCgpID0+IHt9KTtcbiAgICB9XG5cbiAgICBpZiAoIXRoaXMubG9hZGluZ1N0YXJ0ZWQpIHtcbiAgICAgIHRoaXMubG9hZGluZ1N0YXJ0ZWQgPSB0cnVlO1xuICAgICAgdGhpcy5sb2FkU2Z4QnVmZmVycygpO1xuICAgIH1cblxuICAgIGlmICghdGhpcy5iZ21BdWRpbykge1xuICAgICAgY29uc3QgYXVkaW8gPSBuZXcgQXVkaW8oJ2Fzc2V0cy9hdWRpby9iZ21fdG91cmluZy5tcDMnKTtcbiAgICAgIGF1ZGlvLmxvb3AgPSB0cnVlO1xuICAgICAgYXVkaW8udm9sdW1lID0gdGhpcy5tdXRlZCA/IDAgOiAwLjI4O1xuICAgICAgYXVkaW8ucGxheSgpLmNhdGNoKCgpID0+IHt9KTtcbiAgICAgIHRoaXMuYmdtQXVkaW8gPSBhdWRpbztcbiAgICB9IGVsc2UgaWYgKHRoaXMuYmdtQXVkaW8ucGF1c2VkKSB7XG4gICAgICB0aGlzLmJnbUF1ZGlvLnBsYXkoKS5jYXRjaCgoKSA9PiB7fSk7XG4gICAgfVxuXG4gICAgdGhpcy51bmxvY2tlZCA9IHRydWU7XG4gIH1cblxuICBwcml2YXRlIHNldHVwUHJvY2VkdXJhbEJlZHMoKTogdm9pZCB7XG4gICAgaWYgKCF0aGlzLmN0eCB8fCAhdGhpcy5tYXN0ZXJHYWluKSByZXR1cm47XG5cbiAgICAvLyBHZW50bGUgbG93LXBhc3MgZmlsdGVyZWQgdmludGFnZSBtb3BlZCBwdXJyXG4gICAgY29uc3QgZmlsdGVyID0gdGhpcy5jdHguY3JlYXRlQmlxdWFkRmlsdGVyKCk7XG4gICAgZmlsdGVyLnR5cGUgPSAnbG93cGFzcyc7XG4gICAgZmlsdGVyLmZyZXF1ZW5jeS52YWx1ZSA9IDE4MDtcblxuICAgIHRoaXMuZW5naW5lR2FpbiA9IHRoaXMuY3R4LmNyZWF0ZUdhaW4oKTtcbiAgICB0aGlzLmVuZ2luZUdhaW4uZ2Fpbi52YWx1ZSA9IDAuMDtcblxuICAgIHRoaXMuZW5naW5lT3NjID0gdGhpcy5jdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgIHRoaXMuZW5naW5lT3NjLnR5cGUgPSAndHJpYW5nbGUnO1xuICAgIHRoaXMuZW5naW5lT3NjLmZyZXF1ZW5jeS52YWx1ZSA9IDQ2O1xuXG4gICAgdGhpcy5lbmdpbmVPc2MyID0gdGhpcy5jdHguY3JlYXRlT3NjaWxsYXRvcigpO1xuICAgIHRoaXMuZW5naW5lT3NjMi50eXBlID0gJ3Nhd3Rvb3RoJztcbiAgICB0aGlzLmVuZ2luZU9zYzIuZnJlcXVlbmN5LnZhbHVlID0gOTI7XG5cbiAgICBjb25zdCBzdWJHYWluID0gdGhpcy5jdHguY3JlYXRlR2FpbigpO1xuICAgIHN1YkdhaW4uZ2Fpbi52YWx1ZSA9IDAuMjU7XG5cbiAgICB0aGlzLmVuZ2luZU9zYy5jb25uZWN0KGZpbHRlcik7XG4gICAgdGhpcy5lbmdpbmVPc2MyLmNvbm5lY3Qoc3ViR2Fpbik7XG4gICAgc3ViR2Fpbi5jb25uZWN0KGZpbHRlcik7XG4gICAgZmlsdGVyLmNvbm5lY3QodGhpcy5lbmdpbmVHYWluKTtcbiAgICB0aGlzLmVuZ2luZUdhaW4uY29ubmVjdCh0aGlzLm1hc3RlckdhaW4pO1xuXG4gICAgdGhpcy5lbmdpbmVPc2Muc3RhcnQoKTtcbiAgICB0aGlzLmVuZ2luZU9zYzIuc3RhcnQoKTtcblxuICAgIC8vIFNvZnQgcmFpbiAvIHdpbmQgbm9pc2UgbG9vcFxuICAgIGNvbnN0IGJ1ZkxlbiA9IHRoaXMuY3R4LnNhbXBsZVJhdGUgKiAyO1xuICAgIGNvbnN0IG5vaXNlQnVmID0gdGhpcy5jdHguY3JlYXRlQnVmZmVyKDEsIGJ1ZkxlbiwgdGhpcy5jdHguc2FtcGxlUmF0ZSk7XG4gICAgY29uc3QgZGF0YSA9IG5vaXNlQnVmLmdldENoYW5uZWxEYXRhKDApO1xuICAgIGxldCBsYXN0ID0gMDtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGJ1ZkxlbjsgaSsrKSB7XG4gICAgICBjb25zdCB3aGl0ZSA9IE1hdGgucmFuZG9tKCkgKiAyIC0gMTtcbiAgICAgIGxhc3QgPSAobGFzdCArIDAuMDQgKiB3aGl0ZSkgLyAxLjA0O1xuICAgICAgZGF0YVtpXSA9IGxhc3QgKiAyLjU7XG4gICAgfVxuICAgIGNvbnN0IG5vaXNlU3JjID0gdGhpcy5jdHguY3JlYXRlQnVmZmVyU291cmNlKCk7XG4gICAgbm9pc2VTcmMuYnVmZmVyID0gbm9pc2VCdWY7XG4gICAgbm9pc2VTcmMubG9vcCA9IHRydWU7XG5cbiAgICBjb25zdCByYWluRmlsdGVyID0gdGhpcy5jdHguY3JlYXRlQmlxdWFkRmlsdGVyKCk7XG4gICAgcmFpbkZpbHRlci50eXBlID0gJ2JhbmRwYXNzJztcbiAgICByYWluRmlsdGVyLmZyZXF1ZW5jeS52YWx1ZSA9IDk1MDtcbiAgICByYWluRmlsdGVyLlEudmFsdWUgPSAwLjc7XG5cbiAgICB0aGlzLnJhaW5HYWluID0gdGhpcy5jdHguY3JlYXRlR2FpbigpO1xuICAgIHRoaXMucmFpbkdhaW4uZ2Fpbi52YWx1ZSA9IDAuMDtcblxuICAgIG5vaXNlU3JjLmNvbm5lY3QocmFpbkZpbHRlcik7XG4gICAgcmFpbkZpbHRlci5jb25uZWN0KHRoaXMucmFpbkdhaW4pO1xuICAgIHRoaXMucmFpbkdhaW4uY29ubmVjdCh0aGlzLm1hc3RlckdhaW4pO1xuICAgIG5vaXNlU3JjLnN0YXJ0KCk7XG4gIH1cblxuICBwcml2YXRlIGFzeW5jIGxvYWRTZnhCdWZmZXJzKCk6IFByb21pc2U8dm9pZD4ge1xuICAgIGlmICghdGhpcy5jdHgpIHJldHVybjtcbiAgICBjb25zdCBlbnRyaWVzID0gT2JqZWN0LmVudHJpZXMoU0ZYX1VSTFMpIGFzIFtTZnhOYW1lLCBzdHJpbmddW107XG4gICAgYXdhaXQgUHJvbWlzZS5hbGwoXG4gICAgICBlbnRyaWVzLm1hcChhc3luYyAoW25hbWUsIHVybF0pID0+IHtcbiAgICAgICAgdHJ5IHtcbiAgICAgICAgICBjb25zdCByZXMgPSBhd2FpdCBmZXRjaCh1cmwpO1xuICAgICAgICAgIGlmICghcmVzLm9rKSByZXR1cm47XG4gICAgICAgICAgY29uc3QgYXJyID0gYXdhaXQgcmVzLmFycmF5QnVmZmVyKCk7XG4gICAgICAgICAgaWYgKCF0aGlzLmN0eCkgcmV0dXJuO1xuICAgICAgICAgIGNvbnN0IGRlY29kZWQgPSBhd2FpdCB0aGlzLmN0eC5kZWNvZGVBdWRpb0RhdGEoYXJyKTtcbiAgICAgICAgICB0aGlzLnNmeEJ1ZmZlcnMuc2V0KG5hbWUsIGRlY29kZWQpO1xuICAgICAgICB9IGNhdGNoIHtcbiAgICAgICAgICAvLyBJZ25vcmUgaW5kaXZpZHVhbCBhdWRpbyBsb2FkIGZhaWx1cmVzIGdyYWNlZnVsbHlcbiAgICAgICAgfVxuICAgICAgfSksXG4gICAgKTtcbiAgfVxuXG4gIHB1YmxpYyBwbGF5U2Z4KG5hbWU6IFNmeE5hbWUsIHZvbHVtZSA9IDAuNjUpOiB2b2lkIHtcbiAgICBpZiAoIXRoaXMudW5sb2NrZWQgfHwgdGhpcy5tdXRlZCB8fCAhdGhpcy5jdHggfHwgIXRoaXMubWFzdGVyR2FpbikgcmV0dXJuO1xuICAgIGNvbnN0IGJ1ZiA9IHRoaXMuc2Z4QnVmZmVycy5nZXQobmFtZSk7XG4gICAgaWYgKCFidWYpIHJldHVybjtcbiAgICBjb25zdCBzcmMgPSB0aGlzLmN0eC5jcmVhdGVCdWZmZXJTb3VyY2UoKTtcbiAgICBzcmMuYnVmZmVyID0gYnVmO1xuICAgIGNvbnN0IGcgPSB0aGlzLmN0eC5jcmVhdGVHYWluKCk7XG4gICAgZy5nYWluLnZhbHVlID0gdm9sdW1lO1xuICAgIHNyYy5jb25uZWN0KGcpO1xuICAgIGcuY29ubmVjdCh0aGlzLm1hc3RlckdhaW4pO1xuICAgIHNyYy5zdGFydCgpO1xuICB9XG5cbiAgcHVibGljIHVwZGF0ZUNvbnRpbnVvdXMoc3BlZWRSYXRpbzogbnVtYmVyLCB3ZWF0aGVyOiBXZWF0aGVyVHlwZSwgcGxheWluZzogYm9vbGVhbik6IHZvaWQge1xuICAgIGlmICghdGhpcy51bmxvY2tlZCB8fCAhdGhpcy5jdHggfHwgIXRoaXMuZW5naW5lR2FpbiB8fCAhdGhpcy5lbmdpbmVPc2MgfHwgIXRoaXMuZW5naW5lT3NjMiB8fCAhdGhpcy5yYWluR2Fpbikge1xuICAgICAgcmV0dXJuO1xuICAgIH1cbiAgICBjb25zdCBub3cgPSB0aGlzLmN0eC5jdXJyZW50VGltZTtcbiAgICBjb25zdCBjbGFtcGVkID0gTWF0aC5tYXgoMCwgTWF0aC5taW4oMS4yLCBzcGVlZFJhdGlvKSk7XG4gICAgY29uc3QgdGFyZ2V0RW5naW5lVm9sID0gcGxheWluZyA/IDAuMDI1ICsgY2xhbXBlZCAqIDAuMDU1IDogMC4wO1xuICAgIGNvbnN0IGJhc2VGcmVxID0gNDQgKyBjbGFtcGVkICogNjg7XG4gICAgdGhpcy5lbmdpbmVHYWluLmdhaW4uc2V0VGFyZ2V0QXRUaW1lKHRhcmdldEVuZ2luZVZvbCwgbm93LCAwLjA4KTtcbiAgICB0aGlzLmVuZ2luZU9zYy5mcmVxdWVuY3kuc2V0VGFyZ2V0QXRUaW1lKGJhc2VGcmVxLCBub3csIDAuMDYpO1xuICAgIHRoaXMuZW5naW5lT3NjMi5mcmVxdWVuY3kuc2V0VGFyZ2V0QXRUaW1lKGJhc2VGcmVxICogMi4wMSwgbm93LCAwLjA2KTtcblxuICAgIGNvbnN0IHRhcmdldFJhaW5Wb2wgPSB3ZWF0aGVyID09PSAncmFpbicgPyAwLjA4NSA6IHdlYXRoZXIgPT09ICdmb2cnID8gMC4wMjIgOiAwLjAwODtcbiAgICB0aGlzLnJhaW5HYWluLmdhaW4uc2V0VGFyZ2V0QXRUaW1lKHBsYXlpbmcgPyB0YXJnZXRSYWluVm9sIDogMC4wLCBub3csIDAuMzUpO1xuICB9XG59XG4iLCAiaW1wb3J0ICogYXMgVEhSRUUgZnJvbSAndGhyZWUnO1xuaW1wb3J0IHsgR0xURkxvYWRlciB9IGZyb20gJ3RocmVlL2FkZG9ucy9sb2FkZXJzL0dMVEZMb2FkZXIuanMnO1xuaW1wb3J0IHsgU0hPVUxERVJfTElNSVQsIFNjZW5pY1JvYWQgfSBmcm9tICcuL3JvYWQnO1xuaW1wb3J0IHsgVElSRV9TUEVDUywgV2VhdGhlclR5cGUgfSBmcm9tICcuL3R5cGVzJztcblxuZXhwb3J0IGludGVyZmFjZSBEcml2ZUlucHV0IHtcbiAgdGhyb3R0bGU6IG51bWJlcjsgLy8gLTEuLjFcbiAgc3RlZXI6IG51bWJlcjsgICAgLy8gLTEgKGxlZnQpIC4uIDEgKHJpZ2h0KVxufVxuXG5leHBvcnQgY2xhc3MgQ3ViTW90b3JjeWNsZSB7XG4gIHB1YmxpYyByZWFkb25seSByb290ID0gbmV3IFRIUkVFLkdyb3VwKCk7XG4gIHB1YmxpYyByZWFkb25seSBtb2RlbENvbnRhaW5lciA9IG5ldyBUSFJFRS5Hcm91cCgpO1xuICBwdWJsaWMgcG9zaXRpb24gPSBuZXcgVEhSRUUuVmVjdG9yMygpO1xuICBwdWJsaWMgaGVhZGluZyA9IDA7IC8vIHJhZGlhbnMsIDAgPSAtWiBmb3J3YXJkXG4gIHB1YmxpYyBzcGVlZCA9IDA7ICAgLy8gbS9zXG4gIHB1YmxpYyB0aXJlTGV2ZWwgPSAxO1xuICBwdWJsaWMgZnVlbCA9IDEwMDtcbiAgcHVibGljIGVuZXJneSA9IDEwMDtcbiAgcHVibGljIGRpc3RhbmNlTSA9IDA7XG4gIHB1YmxpYyBpblB1ZGRsZSA9IGZhbHNlO1xuXG4gIHByaXZhdGUgd2hlZWxGcm9udDogVEhSRUUuT2JqZWN0M0QgfCBudWxsID0gbnVsbDtcbiAgcHJpdmF0ZSB3aGVlbFJlYXI6IFRIUkVFLk9iamVjdDNEIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgaGFuZGxlYmFyUGl2b3Q6IFRIUkVFLk9iamVjdDNEIHwgbnVsbCA9IG51bGw7XG4gIHByaXZhdGUgc2NhcmZUYWlsOiBUSFJFRS5PYmplY3QzRCB8IG51bGwgPSBudWxsO1xuICBwcml2YXRlIHRpcmVNZXNoZXM6IFRIUkVFLk1lc2hbXSA9IFtdO1xuICBwcml2YXRlIHJpbU1lc2hlczogVEhSRUUuTWVzaFtdID0gW107XG4gIHByaXZhdGUgaGVhZGxpZ2h0OiBUSFJFRS5TcG90TGlnaHQ7XG4gIHByaXZhdGUgaGVhZGxpZ2h0VGFyZ2V0ID0gbmV3IFRIUkVFLk9iamVjdDNEKCk7XG5cbiAgcHJpdmF0ZSBjdXJyZW50TGVhbiA9IDA7XG4gIHByaXZhdGUgY3VycmVudFN0ZWVyQW5nbGUgPSAwO1xuICBwcml2YXRlIHdoZWVsU3BpbiA9IDA7XG4gIHByaXZhdGUgc2xpcFZlbG9jaXR5ID0gMDtcbiAgcHJpdmF0ZSBzcGxhc2hUaW1lciA9IDA7XG4gIHByaXZhdGUgc3R1blRpbWVyID0gMDtcbiAgcHJpdmF0ZSBoaXRXb2JibGVUaW1lciA9IDA7XG4gIHByaXZhdGUga25vY2tiYWNrVmVsID0gbmV3IFRIUkVFLlZlY3RvcjMoKTtcblxuICBwcml2YXRlIHJvYWQ6IFNjZW5pY1JvYWQ7XG5cbiAgY29uc3RydWN0b3Iocm9hZDogU2NlbmljUm9hZCkge1xuICAgIHRoaXMucm9hZCA9IHJvYWQ7XG4gICAgdGhpcy5yb290LmFkZCh0aGlzLm1vZGVsQ29udGFpbmVyKTtcblxuICAgIC8vIFdhcm0gdG91cmluZyBoZWFkbGlnaHQgZm9yIGZvZyAmIHJhaW4gdmlzaWJpbGl0eVxuICAgIHRoaXMuaGVhZGxpZ2h0ID0gbmV3IFRIUkVFLlNwb3RMaWdodCgweGZmZjFjOCwgMCwgMzgsIE1hdGguUEkgLyA0LjUsIDAuNTUsIDEuMyk7XG4gICAgdGhpcy5oZWFkbGlnaHQucG9zaXRpb24uc2V0KDAsIDEuMTUsIC0wLjg1KTtcbiAgICB0aGlzLmhlYWRsaWdodFRhcmdldC5wb3NpdGlvbi5zZXQoMCwgMC4zLCAtMTIpO1xuICAgIHRoaXMucm9vdC5hZGQodGhpcy5oZWFkbGlnaHQpO1xuICAgIHRoaXMucm9vdC5hZGQodGhpcy5oZWFkbGlnaHRUYXJnZXQpO1xuICAgIHRoaXMuaGVhZGxpZ2h0LnRhcmdldCA9IHRoaXMuaGVhZGxpZ2h0VGFyZ2V0O1xuICB9XG5cbiAgcHVibGljIGFzeW5jIGxvYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgY29uc3QgbG9hZGVyID0gbmV3IEdMVEZMb2FkZXIoKTtcbiAgICBjb25zdCBnbHRmID0gYXdhaXQgbG9hZGVyLmxvYWRBc3luYygnYXNzZXRzL21vZGVscy9jdWJfcmlkZXIuZ2xiJyk7XG4gICAgY29uc3Qgc2NlbmUgPSBnbHRmLnNjZW5lO1xuXG4gICAgLy8gR3JvdW5kIHRoZSBiaWtlIG5lYXRseSBhdCB5ID0gMCBhbmQgc2NhbGUgdG8gfjEuNjVtIHRhbGxcbiAgICBjb25zdCBib3ggPSBuZXcgVEhSRUUuQm94MygpLnNldEZyb21PYmplY3Qoc2NlbmUpO1xuICAgIGNvbnN0IHNpemUgPSBuZXcgVEhSRUUuVmVjdG9yMygpO1xuICAgIGJveC5nZXRTaXplKHNpemUpO1xuICAgIGlmIChzaXplLnkgPiAwLjAwMSkge1xuICAgICAgY29uc3QgcyA9IDEuNjggLyBzaXplLnk7XG4gICAgICBzY2VuZS5zY2FsZS5tdWx0aXBseVNjYWxhcihzKTtcbiAgICB9XG4gICAgY29uc3Qgc2NhbGVkQm94ID0gbmV3IFRIUkVFLkJveDMoKS5zZXRGcm9tT2JqZWN0KHNjZW5lKTtcbiAgICBzY2VuZS5wb3NpdGlvbi55IC09IHNjYWxlZEJveC5taW4ueTtcblxuICAgIHNjZW5lLnRyYXZlcnNlKChvYmopID0+IHtcbiAgICAgIGlmICgob2JqIGFzIFRIUkVFLk1lc2gpLmlzTWVzaCkge1xuICAgICAgICBjb25zdCBtZXNoID0gb2JqIGFzIFRIUkVFLk1lc2g7XG4gICAgICAgIG1lc2guY2FzdFNoYWRvdyA9IHRydWU7XG4gICAgICAgIG1lc2gucmVjZWl2ZVNoYWRvdyA9IHRydWU7XG4gICAgICAgIGlmIChtZXNoLm5hbWUuaW5jbHVkZXMoJ1RpcmUnKSkge1xuICAgICAgICAgIHRoaXMudGlyZU1lc2hlcy5wdXNoKG1lc2gpO1xuICAgICAgICB9IGVsc2UgaWYgKG1lc2gubmFtZS5pbmNsdWRlcygnUmltJykpIHtcbiAgICAgICAgICB0aGlzLnJpbU1lc2hlcy5wdXNoKG1lc2gpO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgICBpZiAob2JqLm5hbWUgPT09ICdXaGVlbEZyb250JykgdGhpcy53aGVlbEZyb250ID0gb2JqO1xuICAgICAgaWYgKG9iai5uYW1lID09PSAnV2hlZWxSZWFyJykgdGhpcy53aGVlbFJlYXIgPSBvYmo7XG4gICAgICBpZiAob2JqLm5hbWUgPT09ICdIYW5kbGViYXJQaXZvdCcpIHRoaXMuaGFuZGxlYmFyUGl2b3QgPSBvYmo7XG4gICAgICBpZiAob2JqLm5hbWUgPT09ICdTY2FyZlRhaWxQaXZvdCcpIHRoaXMuc2NhcmZUYWlsID0gb2JqO1xuICAgIH0pO1xuXG4gICAgdGhpcy5tb2RlbENvbnRhaW5lci5hZGQoc2NlbmUpO1xuICAgIHRoaXMuYXBwbHlUaXJlVmlzdWFscygpO1xuICAgIHRoaXMucmVzZXRUb1N0YXJ0KCk7XG4gIH1cblxuICBwdWJsaWMgcmVzZXRUb1N0YXJ0KCk6IHZvaWQge1xuICAgIC8vIFN0YXJ0IG5lYXRseSBpbiB0aGUgbGVmdC1zaWRlIGRyaXZpbmcgbGFuZVxuICAgIGNvbnN0IHN0YXJ0ID0gdGhpcy5yb2FkLmdldFBvaW50T25Sb2FkKDAuMCwgLTEuNjUpO1xuICAgIHRoaXMucG9zaXRpb24uY29weShzdGFydC5wb3NpdGlvbik7XG4gICAgLy8gVGFuZ2VudCBwb2ludHMgZm9yd2FyZCBhbG9uZyBzcGxpbmU7IG1vZGVsIGZvcndhcmQgaXMgLVosIHNvIGhlYWRpbmcgPSBhdGFuMigtdHgsIC10eilcbiAgICB0aGlzLmhlYWRpbmcgPSBNYXRoLmF0YW4yKC1zdGFydC50YW5nZW50LngsIC1zdGFydC50YW5nZW50LnopO1xuICAgIHRoaXMuc3BlZWQgPSAwO1xuICAgIHRoaXMuZnVlbCA9IDEwMDtcbiAgICB0aGlzLmVuZXJneSA9IDEwMDtcbiAgICB0aGlzLmRpc3RhbmNlTSA9IDA7XG4gICAgdGhpcy50aXJlTGV2ZWwgPSAxO1xuICAgIHRoaXMuY3VycmVudExlYW4gPSAwO1xuICAgIHRoaXMuY3VycmVudFN0ZWVyQW5nbGUgPSAwO1xuICAgIHRoaXMuc2xpcFZlbG9jaXR5ID0gMDtcbiAgICB0aGlzLnN0dW5UaW1lciA9IDA7XG4gICAgdGhpcy5oaXRXb2JibGVUaW1lciA9IDA7XG4gICAgdGhpcy5rbm9ja2JhY2tWZWwuc2V0KDAsIDAsIDApO1xuICAgIHRoaXMuaW5QdWRkbGUgPSBmYWxzZTtcbiAgICB0aGlzLmFwcGx5VGlyZVZpc3VhbHMoKTtcbiAgICB0aGlzLnN5bmNUcmFuc2Zvcm0oKTtcbiAgfVxuXG4gIHB1YmxpYyB1cGdyYWRlVGlyZXMoKTogYm9vbGVhbiB7XG4gICAgaWYgKHRoaXMudGlyZUxldmVsID49IFRJUkVfU1BFQ1MubGVuZ3RoKSByZXR1cm4gZmFsc2U7XG4gICAgdGhpcy50aXJlTGV2ZWwrKztcbiAgICB0aGlzLmFwcGx5VGlyZVZpc3VhbHMoKTtcbiAgICByZXR1cm4gdHJ1ZTtcbiAgfVxuXG4gIHByaXZhdGUgYXBwbHlUaXJlVmlzdWFscygpOiB2b2lkIHtcbiAgICBjb25zdCBzcGVjID0gVElSRV9TUEVDU1t0aGlzLnRpcmVMZXZlbCAtIDFdID8/IFRJUkVfU1BFQ1NbMF07XG4gICAgZm9yIChjb25zdCBtIG9mIHRoaXMudGlyZU1lc2hlcykge1xuICAgICAgY29uc3QgbWF0ID0gbS5tYXRlcmlhbCBhcyBUSFJFRS5NZXNoU3RhbmRhcmRNYXRlcmlhbDtcbiAgICAgIGlmIChtYXQ/LmNvbG9yKSB7XG4gICAgICAgIG1hdC5jb2xvci5zZXRIZXgoc3BlYy50aXJlQ29sb3IpO1xuICAgICAgfVxuICAgIH1cbiAgICBmb3IgKGNvbnN0IG0gb2YgdGhpcy5yaW1NZXNoZXMpIHtcbiAgICAgIGNvbnN0IG1hdCA9IG0ubWF0ZXJpYWwgYXMgVEhSRUUuTWVzaFN0YW5kYXJkTWF0ZXJpYWw7XG4gICAgICBpZiAobWF0Py5jb2xvcikge1xuICAgICAgICBtYXQuY29sb3Iuc2V0SGV4KHNwZWMucmltQ29sb3IpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBhcHBseUJ1bXBCb3VuY2UoKTogdm9pZCB7XG4gICAgdGhpcy5zcGVlZCA9IE1hdGgubWF4KC0yLCB0aGlzLnNwZWVkICogMC4zNSk7XG4gICAgdGhpcy5oaXRXb2JibGVUaW1lciA9IDAuNDU7XG4gICAgdGhpcy5lbmVyZ3kgPSBNYXRoLm1heCgwLCB0aGlzLmVuZXJneSAtIDgpO1xuICB9XG5cbiAgcHVibGljIGFwcGx5VHJhZmZpY0J1bXAoc2VwYXJhdGlvblg6IG51bWJlciwgc2VwYXJhdGlvblo6IG51bWJlciwgbm9ybWFsWDogbnVtYmVyLCBub3JtYWxaOiBudW1iZXIpOiB2b2lkIHtcbiAgICAvLyBTZXBhcmF0ZSBpbW1lZGlhdGVseSBzbyB0aGUgbW90b3JjeWNsZSBuZXZlciBjbGlwcyBpbnRvIG9yIGdldHMgc3R1Y2sgb24gdGhlIHZlaGljbGVcbiAgICB0aGlzLnBvc2l0aW9uLnggKz0gc2VwYXJhdGlvblg7XG4gICAgdGhpcy5wb3NpdGlvbi56ICs9IHNlcGFyYXRpb25aO1xuICAgIC8vIEdlbnRsZSBib3VuY2Uva25vY2tiYWNrLCBzcGVlZCBsb3NzLCBhbmQgYnJpZWYgc3R1blxuICAgIHRoaXMuc3BlZWQgPSBNYXRoLm1heCgtMi4yLCBNYXRoLm1pbih0aGlzLnNwZWVkICogMC4yMiwgMi4yKSk7XG4gICAgdGhpcy5rbm9ja2JhY2tWZWwuc2V0KG5vcm1hbFggKiA2LjQsIDAsIG5vcm1hbFogKiA2LjQpO1xuICAgIHRoaXMuc3R1blRpbWVyID0gMC41NTtcbiAgICB0aGlzLmhpdFdvYmJsZVRpbWVyID0gMC43MjtcbiAgICB0aGlzLmVuZXJneSA9IE1hdGgubWF4KDAsIHRoaXMuZW5lcmd5IC0gMTIpO1xuICB9XG5cbiAgcHVibGljIHVwZGF0ZShcbiAgICBkdDogbnVtYmVyLFxuICAgIGVsYXBzZWQ6IG51bWJlcixcbiAgICBpbnB1dDogRHJpdmVJbnB1dCxcbiAgICB3ZWF0aGVyOiBXZWF0aGVyVHlwZSxcbiAgICB3ZXRuZXNzOiBudW1iZXIsXG4gICAgb25QdWRkbGVTcGxhc2g/OiAoKSA9PiB2b2lkLFxuICApOiB2b2lkIHtcbiAgICBjb25zdCBzcGVjID0gVElSRV9TUEVDU1t0aGlzLnRpcmVMZXZlbCAtIDFdID8/IFRJUkVfU1BFQ1NbMF07XG4gICAgY29uc3QgbWF4U3BlZWQgPSAxNi41ICogc3BlYy5zcGVlZEJvbnVzOyAvLyB+NjBcdTIwMTM2NyBrbS9oIGNvenkgdG91cmluZyBwYWNlXG4gICAgY29uc3QgbWF4UmV2ZXJzZSA9IC00LjI7XG5cbiAgICBpZiAodGhpcy5zdHVuVGltZXIgPiAwKSB0aGlzLnN0dW5UaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuc3R1blRpbWVyIC0gZHQpO1xuICAgIGlmICh0aGlzLmhpdFdvYmJsZVRpbWVyID4gMCkgdGhpcy5oaXRXb2JibGVUaW1lciA9IE1hdGgubWF4KDAsIHRoaXMuaGl0V29iYmxlVGltZXIgLSBkdCk7XG5cbiAgICBjb25zdCBlZmZlY3RpdmVUaHJvdHRsZSA9IHRoaXMuc3R1blRpbWVyID4gMCA/IGlucHV0LnRocm90dGxlICogMC4yMiA6IGlucHV0LnRocm90dGxlO1xuICAgIGNvbnN0IGVmZmVjdGl2ZVN0ZWVyID0gdGhpcy5zdHVuVGltZXIgPiAwID8gaW5wdXQuc3RlZXIgKiAwLjQ1IDogaW5wdXQuc3RlZXI7XG5cbiAgICAvLyBFZmZlY3RpdmUgZ3JpcCBiYXNlZCBvbiB3ZWF0aGVyIGFuZCB0aXJlIHRpZXJcbiAgICBjb25zdCByYWluUGVuYWx0eSA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKDEuMCwgc3BlYy53ZXRHcmlwLCB3ZXRuZXNzKTtcbiAgICBjb25zdCBhY2NlbFJhdGUgPSAxMS41ICogcmFpblBlbmFsdHk7XG4gICAgY29uc3QgYnJha2VSYXRlID0gMTUuMCAqIHJhaW5QZW5hbHR5O1xuXG4gICAgaWYgKHRoaXMuZnVlbCA+IDAgJiYgdGhpcy5lbmVyZ3kgPiAwKSB7XG4gICAgICBpZiAoZWZmZWN0aXZlVGhyb3R0bGUgPiAwLjA1KSB7XG4gICAgICAgIHRoaXMuc3BlZWQgKz0gYWNjZWxSYXRlICogZWZmZWN0aXZlVGhyb3R0bGUgKiBkdDtcbiAgICAgIH0gZWxzZSBpZiAoZWZmZWN0aXZlVGhyb3R0bGUgPCAtMC4wNSkge1xuICAgICAgICBpZiAodGhpcy5zcGVlZCA+IDAuNSkge1xuICAgICAgICAgIHRoaXMuc3BlZWQgKz0gYnJha2VSYXRlICogZWZmZWN0aXZlVGhyb3R0bGUgKiBkdDtcbiAgICAgICAgfSBlbHNlIHtcbiAgICAgICAgICB0aGlzLnNwZWVkICs9IDYuMCAqIGVmZmVjdGl2ZVRocm90dGxlICogZHQ7XG4gICAgICAgIH1cbiAgICAgIH0gZWxzZSB7XG4gICAgICAgIC8vIEdlbnRsZSBlbmdpbmUgYnJha2luZyAvIHJvbGxpbmcgY29hc3RcbiAgICAgICAgY29uc3QgZHJhZyA9IE1hdGguc2lnbih0aGlzLnNwZWVkKSAqIE1hdGgubWluKE1hdGguYWJzKHRoaXMuc3BlZWQpLCAzLjIgKiBkdCk7XG4gICAgICAgIHRoaXMuc3BlZWQgLT0gZHJhZztcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgLy8gT3V0IG9mIGZ1ZWwgb3IgZW5lcmd5OiBjb2FzdCBnZW50bHkgdG8gYSBzdG9wXG4gICAgICBjb25zdCBkcmFnID0gTWF0aC5zaWduKHRoaXMuc3BlZWQpICogTWF0aC5taW4oTWF0aC5hYnModGhpcy5zcGVlZCksIDUuMCAqIGR0KTtcbiAgICAgIHRoaXMuc3BlZWQgLT0gZHJhZztcbiAgICB9XG5cbiAgICAvLyBQdWRkbGUgZHJhZyBhbmQgZ2VudGxlIHN0ZWVyaW5nIHB1bGwgaWYgdGlyZXMgYXJlbid0IHVwZ3JhZGVkXG4gICAgaWYgKHRoaXMuaW5QdWRkbGUgJiYgTWF0aC5hYnModGhpcy5zcGVlZCkgPiAxLjApIHtcbiAgICAgIHRoaXMuc3BlZWQgKj0gTWF0aC5tYXgoMC41LCAxIC0gc3BlYy5wdWRkbGVEcmFnICogZHQgKiAyLjQpO1xuICAgICAgdGhpcy5zbGlwVmVsb2NpdHkgKz0gTWF0aC5zaW4oZWxhcHNlZCAqIDE0KSAqIHNwZWMucHVkZGxlRHJhZyAqIDEuNCAqIGR0O1xuICAgICAgdGhpcy5zcGxhc2hUaW1lciAtPSBkdDtcbiAgICAgIGlmICh0aGlzLnNwbGFzaFRpbWVyIDw9IDApIHtcbiAgICAgICAgdGhpcy5zcGxhc2hUaW1lciA9IDAuNDU7XG4gICAgICAgIG9uUHVkZGxlU3BsYXNoPy4oKTtcbiAgICAgIH1cbiAgICB9IGVsc2Uge1xuICAgICAgdGhpcy5zcGxhc2hUaW1lciA9IDA7XG4gICAgfVxuXG4gICAgdGhpcy5zcGVlZCA9IFRIUkVFLk1hdGhVdGlscy5jbGFtcCh0aGlzLnNwZWVkLCBtYXhSZXZlcnNlLCBtYXhTcGVlZCk7XG5cbiAgICAvLyBTdGVlcmluZyByZXNwb25zaXZlbmVzcyAoc2xpZ2h0bHkgbG9vc2VyIC8gZHJpZnR5IGluIHJhaW4gb24gc3RvY2sgdGlyZXMpXG4gICAgY29uc3Qgc3BlZWRGYWN0b3IgPSBNYXRoLm1pbigxLCBNYXRoLmFicyh0aGlzLnNwZWVkKSAvIDMuMik7XG4gICAgY29uc3QgcmV2ZXJzZVNpZ24gPSB0aGlzLnNwZWVkIDwgLTAuMiA/IC0xIDogMTtcbiAgICBjb25zdCB0dXJuUmF0ZSA9IDEuOTUgKiAoMC43ICsgMC4zICogcmFpblBlbmFsdHkpO1xuICAgIGNvbnN0IHRhcmdldFN0ZWVyID0gLWVmZmVjdGl2ZVN0ZWVyICogdHVyblJhdGUgKiBzcGVlZEZhY3RvciAqIHJldmVyc2VTaWduO1xuXG4gICAgLy8gV2V0IHJvYWRzIGFkZCBzdWJ0bGUgbGF0ZXJhbCBkcmlmdCBsYWdcbiAgICBjb25zdCBzdGVlckxlcnAgPSBUSFJFRS5NYXRoVXRpbHMubGVycCg5LjAsIDMuOCArIHNwZWMud2V0R3JpcCAqIDQuNSwgd2V0bmVzcyk7XG4gICAgdGhpcy5jdXJyZW50U3RlZXJBbmdsZSA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKHRoaXMuY3VycmVudFN0ZWVyQW5nbGUsIHRhcmdldFN0ZWVyLCBNYXRoLm1pbigxLCBkdCAqIHN0ZWVyTGVycCkpO1xuICAgIHRoaXMuc2xpcFZlbG9jaXR5ID0gVEhSRUUuTWF0aFV0aWxzLmxlcnAodGhpcy5zbGlwVmVsb2NpdHksIDAsIE1hdGgubWluKDEsIGR0ICogNC4wKSk7XG5cbiAgICB0aGlzLmhlYWRpbmcgKz0gKHRoaXMuY3VycmVudFN0ZWVyQW5nbGUgKyB0aGlzLnNsaXBWZWxvY2l0eSkgKiBkdDtcblxuICAgIC8vIE1vdmUgZm9yd2FyZCBhbG9uZyAtWiBsb2NhbCBkaXJlY3Rpb24gKyBhbnkgZGVjYXlpbmcga25vY2tiYWNrIHZlbG9jaXR5XG4gICAgY29uc3QgZm9yd2FyZFggPSAtTWF0aC5zaW4odGhpcy5oZWFkaW5nKTtcbiAgICBjb25zdCBmb3J3YXJkWiA9IC1NYXRoLmNvcyh0aGlzLmhlYWRpbmcpO1xuICAgIGNvbnN0IHN0ZXBEaXN0ID0gdGhpcy5zcGVlZCAqIGR0O1xuICAgIHRoaXMucG9zaXRpb24ueCArPSBmb3J3YXJkWCAqIHN0ZXBEaXN0ICsgdGhpcy5rbm9ja2JhY2tWZWwueCAqIGR0O1xuICAgIHRoaXMucG9zaXRpb24ueiArPSBmb3J3YXJkWiAqIHN0ZXBEaXN0ICsgdGhpcy5rbm9ja2JhY2tWZWwueiAqIGR0O1xuICAgIHRoaXMua25vY2tiYWNrVmVsLm11bHRpcGx5U2NhbGFyKE1hdGguZXhwKC1kdCAqIDYuNSkpO1xuICAgIGlmICh0aGlzLmtub2NrYmFja1ZlbC5sZW5ndGhTcSgpIDwgMC4wMSkge1xuICAgICAgdGhpcy5rbm9ja2JhY2tWZWwuc2V0KDAsIDAsIDApO1xuICAgIH1cbiAgICB0aGlzLmRpc3RhbmNlTSArPSBNYXRoLmFicyhzdGVwRGlzdCk7XG5cbiAgICAvLyBLZWVwIHBsYXllciBzbW9vdGhseSB3aXRoaW4gdGhlIHNjZW5pYyByb2FkICsgc2hvdWxkZXIgY29ycmlkb3JcbiAgICBjb25zdCBuZWFyZXN0ID0gdGhpcy5yb2FkLmdldE5lYXJlc3RTYW1wbGUodGhpcy5wb3NpdGlvbi54LCB0aGlzLnBvc2l0aW9uLnopO1xuICAgIGlmIChNYXRoLmFicyhuZWFyZXN0LmxhdGVyYWxPZmZzZXQpID4gU0hPVUxERVJfTElNSVQpIHtcbiAgICAgIGNvbnN0IGNsYW1wZWRMYXQgPSBNYXRoLnNpZ24obmVhcmVzdC5sYXRlcmFsT2Zmc2V0KSAqIFNIT1VMREVSX0xJTUlUO1xuICAgICAgdGhpcy5wb3NpdGlvbi54ID0gbmVhcmVzdC5zYW1wbGUucG9pbnQueCArIG5lYXJlc3Quc2FtcGxlLnJpZ2h0LnggKiBjbGFtcGVkTGF0O1xuICAgICAgdGhpcy5wb3NpdGlvbi56ID0gbmVhcmVzdC5zYW1wbGUucG9pbnQueiArIG5lYXJlc3Quc2FtcGxlLnJpZ2h0LnogKiBjbGFtcGVkTGF0O1xuICAgICAgdGhpcy5zcGVlZCAqPSAwLjkyO1xuICAgIH1cblxuICAgIC8vIE9mZi1hc3BoYWx0IGdyYXNzeSBzaG91bGRlciBzbG93cyBzbGlnaHRseSB1bmxlc3MgTHYuMyB0aXJlc1xuICAgIGlmIChNYXRoLmFicyhuZWFyZXN0LmxhdGVyYWxPZmZzZXQpID4gNC45ICYmIE1hdGguYWJzKHRoaXMuc3BlZWQpID4gNy41ICYmIHRoaXMudGlyZUxldmVsIDwgMykge1xuICAgICAgdGhpcy5zcGVlZCAqPSBNYXRoLm1heCgwLjg1LCAxIC0gMC44ICogZHQpO1xuICAgIH1cblxuICAgIC8vIEdyb3VuZCBoZWlnaHRcbiAgICBjb25zdCBncm91bmRZID0gdGhpcy5yb2FkLmNvbXB1dGVUZXJyYWluSGVpZ2h0KHRoaXMucG9zaXRpb24ueCwgdGhpcy5wb3NpdGlvbi56KTtcbiAgICBjb25zdCBvbkFzcGhhbHQgPSBNYXRoLmFicyhuZWFyZXN0LmxhdGVyYWxPZmZzZXQpIDw9IDQuNjtcbiAgICB0aGlzLnBvc2l0aW9uLnkgPSBncm91bmRZICsgKG9uQXNwaGFsdCA/IDAuMTIgOiAwLjApO1xuXG4gICAgLy8gRnVlbCAmIEVuZXJneSBnZW50bGUgY29uc3VtcHRpb25cbiAgICBpZiAoTWF0aC5hYnModGhpcy5zcGVlZCkgPiAwLjMpIHtcbiAgICAgIGNvbnN0IGZ1ZWxEcmFpbiA9ICgwLjQ4ICsgKE1hdGguYWJzKHRoaXMuc3BlZWQpIC8gbWF4U3BlZWQpICogMS4xNSkgKiBkdDtcbiAgICAgIHRoaXMuZnVlbCA9IE1hdGgubWF4KDAsIHRoaXMuZnVlbCAtIGZ1ZWxEcmFpbik7XG4gICAgfVxuICAgIGNvbnN0IHdlYXRoZXJFbmVyZ3lNdWx0ID0gd2VhdGhlciA9PT0gJ3JhaW4nID8gMS4zMiA6IHdlYXRoZXIgPT09ICdmb2cnID8gMS4xNSA6IDEuMDtcbiAgICBjb25zdCBlbmVyZ3lEcmFpbiA9ICgwLjQyICsgKE1hdGguYWJzKHRoaXMuc3BlZWQpIC8gbWF4U3BlZWQpICogMC40NSkgKiB3ZWF0aGVyRW5lcmd5TXVsdCAqIGR0O1xuICAgIHRoaXMuZW5lcmd5ID0gTWF0aC5tYXgoMCwgdGhpcy5lbmVyZ3kgLSBlbmVyZ3lEcmFpbik7XG5cbiAgICAvLyBWaXN1YWwgYW5pbWF0aW9uczogbGVhbiwgd2hlZWwgc3BpbiwgaGFuZGxlYmFycywgc2NhcmYgZmx1dHRlciwgaGVhZGxpZ2h0XG4gICAgY29uc3QgdGFyZ2V0TGVhbiA9IFRIUkVFLk1hdGhVdGlscy5jbGFtcChlZmZlY3RpdmVTdGVlciAqIDAuMjggKiBzcGVlZEZhY3RvciwgLTAuMzIsIDAuMzIpO1xuICAgIHRoaXMuY3VycmVudExlYW4gPSBUSFJFRS5NYXRoVXRpbHMubGVycCh0aGlzLmN1cnJlbnRMZWFuLCB0YXJnZXRMZWFuLCBNYXRoLm1pbigxLCBkdCAqIDgpKTtcblxuICAgIHRoaXMud2hlZWxTcGluICs9ICh0aGlzLnNwZWVkIC8gMC4zNCkgKiBkdDtcbiAgICBpZiAodGhpcy53aGVlbEZyb250KSB0aGlzLndoZWVsRnJvbnQucm90YXRpb24ueCA9IC10aGlzLndoZWVsU3BpbjtcbiAgICBpZiAodGhpcy53aGVlbFJlYXIpIHRoaXMud2hlZWxSZWFyLnJvdGF0aW9uLnggPSAtdGhpcy53aGVlbFNwaW47XG4gICAgaWYgKHRoaXMuaGFuZGxlYmFyUGl2b3QpIHtcbiAgICAgIHRoaXMuaGFuZGxlYmFyUGl2b3Qucm90YXRpb24ueSA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKFxuICAgICAgICB0aGlzLmhhbmRsZWJhclBpdm90LnJvdGF0aW9uLnksXG4gICAgICAgIC1lZmZlY3RpdmVTdGVlciAqIDAuMzgsXG4gICAgICAgIE1hdGgubWluKDEsIGR0ICogMTApLFxuICAgICAgKTtcbiAgICB9XG4gICAgaWYgKHRoaXMuc2NhcmZUYWlsKSB7XG4gICAgICBjb25zdCBmbHV0dGVyID0gTWF0aC5zaW4oZWxhcHNlZCAqICg2ICsgTWF0aC5hYnModGhpcy5zcGVlZCkgKiAwLjkpKSAqICgwLjA2ICsgTWF0aC5hYnModGhpcy5zcGVlZCkgKiAwLjAxNSk7XG4gICAgICB0aGlzLnNjYXJmVGFpbC5yb3RhdGlvbi55ID0gZmx1dHRlcjtcbiAgICAgIHRoaXMuc2NhcmZUYWlsLnJvdGF0aW9uLnggPSBNYXRoLm1pbigwLjQ1LCBNYXRoLmFicyh0aGlzLnNwZWVkKSAqIDAuMDI1KTtcbiAgICB9XG5cbiAgICAvLyBUdXJuIGhlYWRsaWdodCBicmlnaHRlciBpbiBmb2cgYW5kIHJhaW5cbiAgICBjb25zdCB0YXJnZXRMaWdodCA9IHdlYXRoZXIgPT09ICdmb2cnID8gMTIwIDogd2VhdGhlciA9PT0gJ3JhaW4nID8gNjUgOiAxMjtcbiAgICB0aGlzLmhlYWRsaWdodC5pbnRlbnNpdHkgPSBUSFJFRS5NYXRoVXRpbHMubGVycCh0aGlzLmhlYWRsaWdodC5pbnRlbnNpdHksIHRhcmdldExpZ2h0LCBNYXRoLm1pbigxLCBkdCAqIDIuNSkpO1xuXG4gICAgdGhpcy5zeW5jVHJhbnNmb3JtKGVsYXBzZWQpO1xuICB9XG5cbiAgcHJpdmF0ZSBzeW5jVHJhbnNmb3JtKGVsYXBzZWQgPSAwKTogdm9pZCB7XG4gICAgdGhpcy5yb290LnBvc2l0aW9uLmNvcHkodGhpcy5wb3NpdGlvbik7XG4gICAgdGhpcy5yb290LnJvdGF0aW9uLnkgPSB0aGlzLmhlYWRpbmc7XG4gICAgY29uc3QgaGl0V29iYmxlID0gdGhpcy5oaXRXb2JibGVUaW1lciA+IDAgPyBNYXRoLnNpbih0aGlzLmhpdFdvYmJsZVRpbWVyICogMzYpICogMC4yMiAqIHRoaXMuaGl0V29iYmxlVGltZXIgOiAwO1xuICAgIHRoaXMubW9kZWxDb250YWluZXIucm90YXRpb24ueiA9IC10aGlzLmN1cnJlbnRMZWFuICsgaGl0V29iYmxlO1xuICAgIC8vIFN1YnRsZSBjb3p5IHN1c3BlbnNpb24gaHVtICsgdGlueSBob3Agb24gYnVtcFxuICAgIGNvbnN0IGJ1bXBIb3AgPSB0aGlzLmhpdFdvYmJsZVRpbWVyID4gMC4zNSA/IE1hdGguc2luKCgodGhpcy5oaXRXb2JibGVUaW1lciAtIDAuMzUpIC8gMC4zNykgKiBNYXRoLlBJKSAqIDAuMTQgOiAwO1xuICAgIGNvbnN0IGJvYiA9IE1hdGguYWJzKHRoaXMuc3BlZWQpID4gMC40ID8gTWF0aC5zaW4oZWxhcHNlZCAqIDE2KSAqIDAuMDE1IDogTWF0aC5zaW4oZWxhcHNlZCAqIDQpICogMC4wMDY7XG4gICAgdGhpcy5tb2RlbENvbnRhaW5lci5wb3NpdGlvbi55ID0gYm9iICsgYnVtcEhvcDtcbiAgfVxuXG4gIHB1YmxpYyBnZXRTcGVlZEttaCgpOiBudW1iZXIge1xuICAgIHJldHVybiBNYXRoLnJvdW5kKE1hdGguYWJzKHRoaXMuc3BlZWQpICogMy42KTtcbiAgfVxufVxuIiwgImltcG9ydCAqIGFzIFRIUkVFIGZyb20gJ3RocmVlJztcblxuZXhwb3J0IGludGVyZmFjZSBSb2FkU2FtcGxlIHtcbiAgdDogbnVtYmVyO1xuICBwb2ludDogVEhSRUUuVmVjdG9yMztcbiAgdGFuZ2VudDogVEhSRUUuVmVjdG9yMztcbiAgcmlnaHQ6IFRIUkVFLlZlY3RvcjM7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgU2NlbmljQXJlYSB7XG4gIHQ6IG51bWJlcjtcbiAgbmFtZUphOiBzdHJpbmc7XG59XG5cbmV4cG9ydCBjb25zdCBTQ0VOSUNfQVJFQVM6IFNjZW5pY0FyZWFbXSA9IFtcbiAgeyB0OiAwLjAsIG5hbWVKYTogJ1x1NjcyOFx1NkYwRlx1MzA4Q1x1NjVFNVx1MzA2RVx1NjhFRScgfSxcbiAgeyB0OiAwLjIsIG5hbWVKYTogJ1x1MzA1Qlx1MzA1Qlx1MzA4OVx1MzA0RVx1NkUxM1x1OEMzNycgfSxcbiAgeyB0OiAwLjQyLCBuYW1lSmE6ICdcdTZFNkZcdTMwNTFcdTMwODBcdTMwOEFcdTZFMjlcdTZDQzlcdTkwRjcnIH0sXG4gIHsgdDogMC42NSwgbmFtZUphOiAnXHU4OThCXHU2Njc0XHUzMDg5XHUzMDU3XHU1Q0UwJyB9LFxuICB7IHQ6IDAuODQsIG5hbWVKYTogJ1x1MzA2OVx1MzA5M1x1MzA1MFx1MzA4QVx1ODMzNlx1NUM0Qlx1OTAxQVx1MzA4QScgfSxcbl07XG5cbmV4cG9ydCBjb25zdCBST0FEX1dJRFRIID0gOS4wO1xuZXhwb3J0IGNvbnN0IFNIT1VMREVSX0xJTUlUID0gMTEuNTtcblxuZXhwb3J0IGNsYXNzIFNjZW5pY1JvYWQge1xuICBwdWJsaWMgcmVhZG9ubHkgY3VydmU6IFRIUkVFLkNhdG11bGxSb21DdXJ2ZTM7XG4gIHB1YmxpYyByZWFkb25seSBzYW1wbGVzOiBSb2FkU2FtcGxlW10gPSBbXTtcbiAgcHVibGljIHJlYWRvbmx5IHNhbXBsZUNvdW50ID0gNDgwO1xuICBwdWJsaWMgcmVhZG9ubHkgdG90YWxMZW5ndGg6IG51bWJlcjtcbiAgcHVibGljIHJlYWRvbmx5IHJvYWRNZXNoOiBUSFJFRS5NZXNoO1xuICBwdWJsaWMgcmVhZG9ubHkgcm9hZE1hdGVyaWFsOiBUSFJFRS5NZXNoU3RhbmRhcmRNYXRlcmlhbDtcbiAgcHVibGljIHJlYWRvbmx5IHRlcnJhaW5NZXNoOiBUSFJFRS5NZXNoO1xuXG4gIGNvbnN0cnVjdG9yKHJvYWRUZXg6IFRIUkVFLlRleHR1cmUsIGdyYXNzVGV4OiBUSFJFRS5UZXh0dXJlKSB7XG4gICAgLy8gU2NlbmljIHdpbmRpbmcgbW91bnRhaW4tdmFsbGV5IGNsb3NlZCBsb29wICh+MTI1MG0gY2lyY3VtZmVyZW5jZSlcbiAgICAvLyBTdGFydHMgb24gYSBnZW50bGUgcGljdHVyZXNxdWUgc3RyYWlnaHRhd2F5IGhlYWRpbmcgLVogc28gb3BlbmluZyBzaWdodGxpbmUgaXMgdW5vYnN0cnVjdGVkXG4gICAgY29uc3QgY29udHJvbFBvaW50cyA9IFtcbiAgICAgIG5ldyBUSFJFRS5WZWN0b3IzKDAsIDEuMCwgMCksXG4gICAgICBuZXcgVEhSRUUuVmVjdG9yMyg2LCAxLjQsIC01OCksXG4gICAgICBuZXcgVEhSRUUuVmVjdG9yMyg0MiwgMy40LCAtMTE4KSxcbiAgICAgIG5ldyBUSFJFRS5WZWN0b3IzKDExNCwgNS44LCAtMTM4KSxcbiAgICAgIG5ldyBUSFJFRS5WZWN0b3IzKDE4MiwgNC40LCAtOTIpLFxuICAgICAgbmV3IFRIUkVFLlZlY3RvcjMoMjA4LCAyLjQsIC0xNCksXG4gICAgICBuZXcgVEhSRUUuVmVjdG9yMygxODQsIDEuOCwgNzIpLFxuICAgICAgbmV3IFRIUkVFLlZlY3RvcjMoMTIyLCA0LjAsIDEzNCksXG4gICAgICBuZXcgVEhSRUUuVmVjdG9yMyg0NCwgNy4yLCAxNTIpLFxuICAgICAgbmV3IFRIUkVFLlZlY3RvcjMoLTQyLCA4LjIsIDEzOCksXG4gICAgICBuZXcgVEhSRUUuVmVjdG9yMygtMTE4LCA2LjAsIDEwMiksXG4gICAgICBuZXcgVEhSRUUuVmVjdG9yMygtMTY0LCAzLjYsIDQ0KSxcbiAgICAgIG5ldyBUSFJFRS5WZWN0b3IzKC0xNjIsIDIuMiwgLTMyKSxcbiAgICAgIG5ldyBUSFJFRS5WZWN0b3IzKC0xMTYsIDIuNCwgLTg0KSxcbiAgICAgIG5ldyBUSFJFRS5WZWN0b3IzKC00OCwgMS42LCAtNzIpLFxuICAgICAgbmV3IFRIUkVFLlZlY3RvcjMoLTgsIDEuMSwgNDYpLFxuICAgIF07XG5cbiAgICB0aGlzLmN1cnZlID0gbmV3IFRIUkVFLkNhdG11bGxSb21DdXJ2ZTMoY29udHJvbFBvaW50cywgdHJ1ZSwgJ2NhdG11bGxyb20nLCAwLjUpO1xuICAgIHRoaXMudG90YWxMZW5ndGggPSB0aGlzLmN1cnZlLmdldExlbmd0aCgpO1xuXG4gICAgY29uc3QgdXAgPSBuZXcgVEhSRUUuVmVjdG9yMygwLCAxLCAwKTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMuc2FtcGxlQ291bnQ7IGkrKykge1xuICAgICAgY29uc3QgdCA9IGkgLyB0aGlzLnNhbXBsZUNvdW50O1xuICAgICAgY29uc3QgcG9pbnQgPSB0aGlzLmN1cnZlLmdldFBvaW50QXQodCk7XG4gICAgICBjb25zdCB0YW5nZW50ID0gdGhpcy5jdXJ2ZS5nZXRUYW5nZW50QXQodCkubm9ybWFsaXplKCk7XG4gICAgICBjb25zdCByaWdodCA9IG5ldyBUSFJFRS5WZWN0b3IzKCkuY3Jvc3NWZWN0b3JzKHRhbmdlbnQsIHVwKS5ub3JtYWxpemUoKTtcbiAgICAgIHRoaXMuc2FtcGxlcy5wdXNoKHsgdCwgcG9pbnQsIHRhbmdlbnQsIHJpZ2h0IH0pO1xuICAgIH1cblxuICAgIC8vIEJ1aWxkIHJvYWQgcmliYm9uIGdlb21ldHJ5XG4gICAgcm9hZFRleC53cmFwUyA9IFRIUkVFLkNsYW1wVG9FZGdlV3JhcHBpbmc7XG4gICAgcm9hZFRleC53cmFwVCA9IFRIUkVFLlJlcGVhdFdyYXBwaW5nO1xuICAgIHJvYWRUZXguY29sb3JTcGFjZSA9IFRIUkVFLlNSR0JDb2xvclNwYWNlO1xuICAgIHJvYWRUZXguYW5pc290cm9weSA9IDg7XG5cbiAgICBjb25zdCByb2FkR2VvID0gdGhpcy5idWlsZFJvYWRHZW9tZXRyeSgpO1xuICAgIHRoaXMucm9hZE1hdGVyaWFsID0gbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHtcbiAgICAgIG1hcDogcm9hZFRleCxcbiAgICAgIHJvdWdobmVzczogMC44NCxcbiAgICAgIG1ldGFsbmVzczogMC4wNSxcbiAgICAgIHBvbHlnb25PZmZzZXQ6IHRydWUsXG4gICAgICBwb2x5Z29uT2Zmc2V0RmFjdG9yOiAtMixcbiAgICAgIHBvbHlnb25PZmZzZXRVbml0czogLTIsXG4gICAgfSk7XG4gICAgdGhpcy5yb2FkTWVzaCA9IG5ldyBUSFJFRS5NZXNoKHJvYWRHZW8sIHRoaXMucm9hZE1hdGVyaWFsKTtcbiAgICB0aGlzLnJvYWRNZXNoLnJlY2VpdmVTaGFkb3cgPSB0cnVlO1xuXG4gICAgLy8gQnVpbGQgc2N1bHB0ZWQgdmFsbGV5IHRlcnJhaW4gYmxlbmRpbmcgc2VhbWxlc3NseSB0byB0aGUgcm9hZFxuICAgIGdyYXNzVGV4LndyYXBTID0gVEhSRUUuUmVwZWF0V3JhcHBpbmc7XG4gICAgZ3Jhc3NUZXgud3JhcFQgPSBUSFJFRS5SZXBlYXRXcmFwcGluZztcbiAgICBncmFzc1RleC5yZXBlYXQuc2V0KDQyLCA0Mik7XG4gICAgZ3Jhc3NUZXguY29sb3JTcGFjZSA9IFRIUkVFLlNSR0JDb2xvclNwYWNlO1xuICAgIGdyYXNzVGV4LmFuaXNvdHJvcHkgPSA4O1xuXG4gICAgY29uc3QgdGVycmFpbkdlbyA9IHRoaXMuYnVpbGRUZXJyYWluR2VvbWV0cnkoKTtcbiAgICBjb25zdCB0ZXJyYWluTWF0ID0gbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHtcbiAgICAgIG1hcDogZ3Jhc3NUZXgsXG4gICAgICByb3VnaG5lc3M6IDAuOTIsXG4gICAgICBtZXRhbG5lc3M6IDAuMCxcbiAgICB9KTtcbiAgICB0aGlzLnRlcnJhaW5NZXNoID0gbmV3IFRIUkVFLk1lc2godGVycmFpbkdlbywgdGVycmFpbk1hdCk7XG4gICAgdGhpcy50ZXJyYWluTWVzaC5yZWNlaXZlU2hhZG93ID0gdHJ1ZTtcbiAgfVxuXG4gIHByaXZhdGUgYnVpbGRSb2FkR2VvbWV0cnkoKTogVEhSRUUuQnVmZmVyR2VvbWV0cnkge1xuICAgIGNvbnN0IHNlZ3MgPSB0aGlzLnNhbXBsZUNvdW50O1xuICAgIGNvbnN0IGhhbGZXID0gUk9BRF9XSURUSCAqIDAuNTtcbiAgICBjb25zdCBwb3NpdGlvbnM6IG51bWJlcltdID0gW107XG4gICAgY29uc3Qgbm9ybWFsczogbnVtYmVyW10gPSBbXTtcbiAgICBjb25zdCB1dnM6IG51bWJlcltdID0gW107XG4gICAgY29uc3QgaW5kaWNlczogbnVtYmVyW10gPSBbXTtcblxuICAgIGNvbnN0IHJlcGVhdFYgPSB0aGlzLnRvdGFsTGVuZ3RoIC8gMTAuMDtcblxuICAgIGZvciAobGV0IGkgPSAwOyBpIDw9IHNlZ3M7IGkrKykge1xuICAgICAgY29uc3Qgc2FtcGxlID0gdGhpcy5zYW1wbGVzW2kgJSBzZWdzXTtcbiAgICAgIGNvbnN0IHYgPSAoaSAvIHNlZ3MpICogcmVwZWF0VjtcblxuICAgICAgY29uc3QgbGVmdFB0ID0gc2FtcGxlLnBvaW50LmNsb25lKCkuYWRkU2NhbGVkVmVjdG9yKHNhbXBsZS5yaWdodCwgLWhhbGZXKTtcbiAgICAgIGNvbnN0IHJpZ2h0UHQgPSBzYW1wbGUucG9pbnQuY2xvbmUoKS5hZGRTY2FsZWRWZWN0b3Ioc2FtcGxlLnJpZ2h0LCBoYWxmVyk7XG5cbiAgICAgIHBvc2l0aW9ucy5wdXNoKGxlZnRQdC54LCBsZWZ0UHQueSArIDAuMTIsIGxlZnRQdC56KTtcbiAgICAgIHBvc2l0aW9ucy5wdXNoKHJpZ2h0UHQueCwgcmlnaHRQdC55ICsgMC4xMiwgcmlnaHRQdC56KTtcblxuICAgICAgbm9ybWFscy5wdXNoKDAsIDEsIDAsIDAsIDEsIDApO1xuICAgICAgdXZzLnB1c2goMCwgdiwgMSwgdik7XG5cbiAgICAgIGlmIChpIDwgc2Vncykge1xuICAgICAgICBjb25zdCBhID0gaSAqIDI7XG4gICAgICAgIGNvbnN0IGIgPSBhICsgMTtcbiAgICAgICAgY29uc3QgYyA9IGEgKyAyO1xuICAgICAgICBjb25zdCBkID0gYSArIDM7XG4gICAgICAgIC8vIENvdW50ZXItY2xvY2t3aXNlIHdpbmRpbmcgdmlld2VkIGZyb20gK1kgc28gRnJvbnRTaWRlIGZhY2VzIHVwd2FyZFxuICAgICAgICBpbmRpY2VzLnB1c2goYSwgYiwgYyk7XG4gICAgICAgIGluZGljZXMucHVzaChiLCBkLCBjKTtcbiAgICAgIH1cbiAgICB9XG5cbiAgICBjb25zdCBnZW8gPSBuZXcgVEhSRUUuQnVmZmVyR2VvbWV0cnkoKTtcbiAgICBnZW8uc2V0QXR0cmlidXRlKCdwb3NpdGlvbicsIG5ldyBUSFJFRS5GbG9hdDMyQnVmZmVyQXR0cmlidXRlKHBvc2l0aW9ucywgMykpO1xuICAgIGdlby5zZXRBdHRyaWJ1dGUoJ25vcm1hbCcsIG5ldyBUSFJFRS5GbG9hdDMyQnVmZmVyQXR0cmlidXRlKG5vcm1hbHMsIDMpKTtcbiAgICBnZW8uc2V0QXR0cmlidXRlKCd1dicsIG5ldyBUSFJFRS5GbG9hdDMyQnVmZmVyQXR0cmlidXRlKHV2cywgMikpO1xuICAgIGdlby5zZXRJbmRleChpbmRpY2VzKTtcbiAgICBnZW8uY29tcHV0ZVZlcnRleE5vcm1hbHMoKTtcbiAgICByZXR1cm4gZ2VvO1xuICB9XG5cbiAgcHJpdmF0ZSBidWlsZFRlcnJhaW5HZW9tZXRyeSgpOiBUSFJFRS5CdWZmZXJHZW9tZXRyeSB7XG4gICAgY29uc3Qgc2l6ZSA9IDYyMDtcbiAgICBjb25zdCBzZWdzID0gMTMwO1xuICAgIGNvbnN0IGdlbyA9IG5ldyBUSFJFRS5QbGFuZUdlb21ldHJ5KHNpemUsIHNpemUsIHNlZ3MsIHNlZ3MpO1xuICAgIGdlby5yb3RhdGVYKC1NYXRoLlBJIC8gMik7XG5cbiAgICBjb25zdCBwb3MgPSBnZW8uYXR0cmlidXRlcy5wb3NpdGlvbjtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHBvcy5jb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCB4ID0gcG9zLmdldFgoaSk7XG4gICAgICBjb25zdCB6ID0gcG9zLmdldFooaSk7XG4gICAgICBjb25zdCB5ID0gdGhpcy5jb21wdXRlVGVycmFpbkhlaWdodCh4LCB6KTtcbiAgICAgIHBvcy5zZXRZKGksIHkpO1xuICAgIH1cbiAgICBnZW8uY29tcHV0ZVZlcnRleE5vcm1hbHMoKTtcbiAgICByZXR1cm4gZ2VvO1xuICB9XG5cbiAgcHJpdmF0ZSByYXdIaWxsTm9pc2UoeDogbnVtYmVyLCB6OiBudW1iZXIpOiBudW1iZXIge1xuICAgIGNvbnN0IGgxID0gTWF0aC5zaW4oeCAqIDAuMDE0ICsgMC41KSAqIE1hdGguY29zKHogKiAwLjAxMyAtIDAuMykgKiAxMC4wO1xuICAgIGNvbnN0IGgyID0gTWF0aC5zaW4oKHggKyB6KSAqIDAuMDI1KSAqIDQuNTtcbiAgICBjb25zdCBoMyA9IE1hdGguY29zKHggKiAwLjA0NSAtIHogKiAwLjAzOCkgKiAxLjg7XG4gICAgLy8gR2VudGxlIG91dGVyIHZhbGxleSByaW0gaGlsbHNcbiAgICBjb25zdCByYWRpYWwgPSBNYXRoLmh5cG90KHggLSAxNSwgeiAtIDE1KTtcbiAgICBjb25zdCByaW0gPSBNYXRoLm1heCgwLCAocmFkaWFsIC0gMTg1KSAqIDAuMTQpO1xuICAgIHJldHVybiAzLjUgKyBoMSArIGgyICsgaDMgKyByaW07XG4gIH1cblxuICBwdWJsaWMgY29tcHV0ZVRlcnJhaW5IZWlnaHQoeDogbnVtYmVyLCB6OiBudW1iZXIpOiBudW1iZXIge1xuICAgIGNvbnN0IG5lYXJlc3QgPSB0aGlzLmdldE5lYXJlc3RTYW1wbGUoeCwgeik7XG4gICAgY29uc3QgZGlzdCA9IG5lYXJlc3QuZGlzdDtcbiAgICBjb25zdCByb2FkWSA9IG5lYXJlc3Quc2FtcGxlLnBvaW50LnkgLSAwLjA1O1xuXG4gICAgLy8gRmxhdCByb2FkYmVkICsgc2hvdWxkZXIgdXAgdG8gOS41bSwgc21vb3RoIGJsZW5kIG91dCB0byAzNm1cbiAgICBpZiAoZGlzdCA8PSA5LjUpIHtcbiAgICAgIHJldHVybiByb2FkWTtcbiAgICB9XG4gICAgY29uc3QgaGlsbFkgPSB0aGlzLnJhd0hpbGxOb2lzZSh4LCB6KTtcbiAgICBjb25zdCBibGVuZCA9IE1hdGgubWluKDEsIChkaXN0IC0gOS41KSAvIDI2LjUpO1xuICAgIGNvbnN0IHNtb290aCA9IGJsZW5kICogYmxlbmQgKiAoMyAtIDIgKiBibGVuZCk7XG4gICAgcmV0dXJuIFRIUkVFLk1hdGhVdGlscy5sZXJwKHJvYWRZLCBoaWxsWSwgc21vb3RoKTtcbiAgfVxuXG4gIHB1YmxpYyBnZXROZWFyZXN0U2FtcGxlKHg6IG51bWJlciwgejogbnVtYmVyKToge1xuICAgIHNhbXBsZTogUm9hZFNhbXBsZTtcbiAgICBpbmRleDogbnVtYmVyO1xuICAgIGRpc3Q6IG51bWJlcjtcbiAgICBsYXRlcmFsT2Zmc2V0OiBudW1iZXI7XG4gIH0ge1xuICAgIGxldCBiZXN0SWR4ID0gMDtcbiAgICBsZXQgYmVzdERpc3RTcSA9IEluZmluaXR5O1xuICAgIC8vIENvYXJzZSBzdHJpZGUgc2VhcmNoIHRoZW4gbG9jYWwgcmVmaW5lIGZvciBzcGVlZFxuICAgIGNvbnN0IHN0cmlkZSA9IDY7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCB0aGlzLnNhbXBsZUNvdW50OyBpICs9IHN0cmlkZSkge1xuICAgICAgY29uc3QgcCA9IHRoaXMuc2FtcGxlc1tpXS5wb2ludDtcbiAgICAgIGNvbnN0IGR4ID0geCAtIHAueDtcbiAgICAgIGNvbnN0IGR6ID0geiAtIHAuejtcbiAgICAgIGNvbnN0IGQyID0gZHggKiBkeCArIGR6ICogZHo7XG4gICAgICBpZiAoZDIgPCBiZXN0RGlzdFNxKSB7XG4gICAgICAgIGJlc3REaXN0U3EgPSBkMjtcbiAgICAgICAgYmVzdElkeCA9IGk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgbGV0IGZpbmFsSWR4ID0gYmVzdElkeDtcbiAgICBmb3IgKGxldCBvZmZzZXQgPSAtc3RyaWRlOyBvZmZzZXQgPD0gc3RyaWRlOyBvZmZzZXQrKykge1xuICAgICAgY29uc3QgaWR4ID0gKGJlc3RJZHggKyBvZmZzZXQgKyB0aGlzLnNhbXBsZUNvdW50KSAlIHRoaXMuc2FtcGxlQ291bnQ7XG4gICAgICBjb25zdCBwID0gdGhpcy5zYW1wbGVzW2lkeF0ucG9pbnQ7XG4gICAgICBjb25zdCBkeCA9IHggLSBwLng7XG4gICAgICBjb25zdCBkeiA9IHogLSBwLno7XG4gICAgICBjb25zdCBkMiA9IGR4ICogZHggKyBkeiAqIGR6O1xuICAgICAgaWYgKGQyIDwgYmVzdERpc3RTcSkge1xuICAgICAgICBiZXN0RGlzdFNxID0gZDI7XG4gICAgICAgIGZpbmFsSWR4ID0gaWR4O1xuICAgICAgfVxuICAgIH1cblxuICAgIGNvbnN0IHNhbXBsZSA9IHRoaXMuc2FtcGxlc1tmaW5hbElkeF07XG4gICAgY29uc3QgZHggPSB4IC0gc2FtcGxlLnBvaW50Lng7XG4gICAgY29uc3QgZHogPSB6IC0gc2FtcGxlLnBvaW50Lno7XG4gICAgY29uc3QgbGF0ZXJhbE9mZnNldCA9IGR4ICogc2FtcGxlLnJpZ2h0LnggKyBkeiAqIHNhbXBsZS5yaWdodC56O1xuICAgIHJldHVybiB7XG4gICAgICBzYW1wbGUsXG4gICAgICBpbmRleDogZmluYWxJZHgsXG4gICAgICBkaXN0OiBNYXRoLnNxcnQoYmVzdERpc3RTcSksXG4gICAgICBsYXRlcmFsT2Zmc2V0LFxuICAgIH07XG4gIH1cblxuICBwdWJsaWMgZ2V0QXJlYU5hbWVBdFQodDogbnVtYmVyKTogc3RyaW5nIHtcbiAgICBjb25zdCBub3JtVCA9ICgodCAlIDEpICsgMSkgJSAxO1xuICAgIGxldCBjdXJyZW50ID0gU0NFTklDX0FSRUFTWzBdLm5hbWVKYTtcbiAgICBmb3IgKGNvbnN0IGFyZWEgb2YgU0NFTklDX0FSRUFTKSB7XG4gICAgICBpZiAobm9ybVQgPj0gYXJlYS50KSB7XG4gICAgICAgIGN1cnJlbnQgPSBhcmVhLm5hbWVKYTtcbiAgICAgIH1cbiAgICB9XG4gICAgcmV0dXJuIGN1cnJlbnQ7XG4gIH1cblxuICBwdWJsaWMgZ2V0UG9pbnRPblJvYWQodDogbnVtYmVyLCBsYXRlcmFsT2Zmc2V0ID0gMCk6IHsgcG9zaXRpb246IFRIUkVFLlZlY3RvcjM7IHRhbmdlbnQ6IFRIUkVFLlZlY3RvcjM7IHJpZ2h0OiBUSFJFRS5WZWN0b3IzIH0ge1xuICAgIGNvbnN0IG5vcm1UID0gKCh0ICUgMSkgKyAxKSAlIDE7XG4gICAgY29uc3QgcG9pbnQgPSB0aGlzLmN1cnZlLmdldFBvaW50QXQobm9ybVQpO1xuICAgIGNvbnN0IHRhbmdlbnQgPSB0aGlzLmN1cnZlLmdldFRhbmdlbnRBdChub3JtVCkubm9ybWFsaXplKCk7XG4gICAgY29uc3QgcmlnaHQgPSBuZXcgVEhSRUUuVmVjdG9yMygpLmNyb3NzVmVjdG9ycyh0YW5nZW50LCBuZXcgVEhSRUUuVmVjdG9yMygwLCAxLCAwKSkubm9ybWFsaXplKCk7XG4gICAgY29uc3QgcG9zaXRpb24gPSBwb2ludC5jbG9uZSgpLmFkZFNjYWxlZFZlY3RvcihyaWdodCwgbGF0ZXJhbE9mZnNldCk7XG4gICAgcG9zaXRpb24ueSA9IHRoaXMuY29tcHV0ZVRlcnJhaW5IZWlnaHQocG9zaXRpb24ueCwgcG9zaXRpb24ueikgKyAoTWF0aC5hYnMobGF0ZXJhbE9mZnNldCkgPD0gUk9BRF9XSURUSCAqIDAuNSA/IDAuMTIgOiAwKTtcbiAgICByZXR1cm4geyBwb3NpdGlvbiwgdGFuZ2VudCwgcmlnaHQgfTtcbiAgfVxufVxuIiwgImV4cG9ydCB0eXBlIEdhbWVTY3JlZW4gPSAndGl0bGUnIHwgJ3BsYXlpbmcnIHwgJ2dhbWVvdmVyJztcblxuZXhwb3J0IHR5cGUgV2VhdGhlclR5cGUgPSAnY2xlYXInIHwgJ3JhaW4nIHwgJ2ZvZyc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgVGlyZVNwZWMge1xuICBsZXZlbDogbnVtYmVyO1xuICBuYW1lSmE6IHN0cmluZztcbiAgbmV4dE5hbWVKYTogc3RyaW5nO1xuICBjb3N0OiBudW1iZXI7XG4gIHdldEdyaXA6IG51bWJlcjtcbiAgcHVkZGxlRHJhZzogbnVtYmVyO1xuICBzcGVlZEJvbnVzOiBudW1iZXI7XG4gIHJpbUNvbG9yOiBudW1iZXI7XG4gIHRpcmVDb2xvcjogbnVtYmVyO1xufVxuXG5leHBvcnQgY29uc3QgVElSRV9TUEVDUzogVGlyZVNwZWNbXSA9IFtcbiAge1xuICAgIGxldmVsOiAxLFxuICAgIG5hbWVKYTogJ1x1MzBDRVx1MzBGQ1x1MzBERVx1MzBFQlx1MzBCRlx1MzBBNFx1MzBFNCcsXG4gICAgbmV4dE5hbWVKYTogJ1x1MzBFQ1x1MzBBNFx1MzBGM1x1MzBCRlx1MzBBNFx1MzBFNCcsXG4gICAgY29zdDogMCxcbiAgICB3ZXRHcmlwOiAwLjYyLFxuICAgIHB1ZGRsZURyYWc6IDAuNDIsXG4gICAgc3BlZWRCb251czogMS4wLFxuICAgIHJpbUNvbG9yOiAweGQ5ZDFiZixcbiAgICB0aXJlQ29sb3I6IDB4MjQyNDI4LFxuICB9LFxuICB7XG4gICAgbGV2ZWw6IDIsXG4gICAgbmFtZUphOiAnXHUzMEVDXHUzMEE0XHUzMEYzXHUzMEJGXHUzMEE0XHUzMEU0JyxcbiAgICBuZXh0TmFtZUphOiAnXHU1MTY4XHU1OTI5XHU1MDE5XHUzMEJGXHUzMEE0XHUzMEU0JyxcbiAgICBjb3N0OiA1LFxuICAgIHdldEdyaXA6IDAuODYsXG4gICAgcHVkZGxlRHJhZzogMC4xOCxcbiAgICBzcGVlZEJvbnVzOiAxLjA1LFxuICAgIHJpbUNvbG9yOiAweDZjYTljOSxcbiAgICB0aXJlQ29sb3I6IDB4MWUyNTJjLFxuICB9LFxuICB7XG4gICAgbGV2ZWw6IDMsXG4gICAgbmFtZUphOiAnXHU1MTY4XHU1OTI5XHU1MDE5XHUzMEJGXHUzMEE0XHUzMEU0JyxcbiAgICBuZXh0TmFtZUphOiAnXHU2NzAwXHU1OTI3XHU1RjM3XHU1MzE2JyxcbiAgICBjb3N0OiAxMixcbiAgICB3ZXRHcmlwOiAxLjAsXG4gICAgcHVkZGxlRHJhZzogMC4wNSxcbiAgICBzcGVlZEJvbnVzOiAxLjEzLFxuICAgIHJpbUNvbG9yOiAweGU2YjQzYyxcbiAgICB0aXJlQ29sb3I6IDB4MjkyNDFlLFxuICB9LFxuXTtcblxuZXhwb3J0IGludGVyZmFjZSBQbGF5ZXJTbmFwc2hvdCB7XG4gIHg6IG51bWJlcjtcbiAgeTogbnVtYmVyO1xuICB6OiBudW1iZXI7XG4gIHNwZWVkS21oOiBudW1iZXI7XG4gIGhlYWRpbmc6IG51bWJlcjtcbiAgZnVlbDogbnVtYmVyO1xuICBlbmVyZ3k6IG51bWJlcjtcbiAgdGlyZUxldmVsOiBudW1iZXI7XG4gIGFjb3JuczogbnVtYmVyO1xuICB0b3RhbEFjb3JuczogbnVtYmVyO1xuICBkaXN0YW5jZUttOiBudW1iZXI7XG4gIGFyZWFOYW1lOiBzdHJpbmc7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgR2FtZVN0YXRlU25hcHNob3Qge1xuICBzY3JlZW46IEdhbWVTY3JlZW47XG4gIHNjb3JlOiBudW1iZXI7XG4gIGhpZ2hTY29yZTogbnVtYmVyO1xuICBsaXZlczogbnVtYmVyO1xuICB3ZWF0aGVyOiBXZWF0aGVyVHlwZTtcbiAgcGF1c2VkOiBib29sZWFuO1xuICBwbGF5ZXI6IFBsYXllclNuYXBzaG90O1xuICBjYW1lcmE/OiB7XG4gICAgeWF3T2Zmc2V0OiBudW1iZXI7XG4gICAgcGl0Y2hPZmZzZXQ6IG51bWJlcjtcbiAgICBpc0RyYWdnaW5nOiBib29sZWFuO1xuICB9O1xuICB0cmFmZmljPzoge1xuICAgIGFjdGl2ZUNvdW50OiBudW1iZXI7XG4gIH07XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgU2F2ZURhdGEge1xuICBzY2hlbWFWZXJzaW9uOiBudW1iZXI7XG4gIGhpZ2hTY29yZTogbnVtYmVyO1xuICBiZXN0RGlzdGFuY2VLbTogbnVtYmVyO1xuICBtdXRlZDogYm9vbGVhbjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBHYW1lSGFuZGxlIHtcbiAgc3RhdGU6IEdhbWVTdGF0ZVNuYXBzaG90O1xuICBzaW0oc2Vjb25kczogbnVtYmVyKTogdm9pZDtcbiAgcGF1c2UoKTogdm9pZDtcbiAgcmVzdW1lKCk6IHZvaWQ7XG4gIHNldFdlYXRoZXIod2VhdGhlcjogV2VhdGhlclR5cGUpOiB2b2lkO1xuICB3YXJwVG9TcG90KGtpbmQ6ICdvbnNlbicgfCAncmVzdCcgfCAnYWNvcm4nIHwgJ2hlZGdlaG9nJyk6IHZvaWQ7XG4gIHNwYXduT25jb21pbmdDYXIoYWhlYWRNZXRlcnM/OiBudW1iZXIsIGtpbmRJbmRleD86IG51bWJlcik6IHZvaWQ7XG59XG5cbmRlY2xhcmUgZ2xvYmFsIHtcbiAgaW50ZXJmYWNlIFdpbmRvdyB7XG4gICAgZ2FtZT86IEdhbWVIYW5kbGU7XG4gICAgcGlsbG93Zm9ydD86IHtcbiAgICAgIHN0b3JhZ2U/OiB7XG4gICAgICAgIGdldDxUID0gdW5rbm93bj4oa2V5OiBzdHJpbmcsIGRlZmF1bHRWYWx1ZT86IFQpOiBQcm9taXNlPFQgfCBudWxsPjtcbiAgICAgICAgc2V0PFQ+KGtleTogc3RyaW5nLCB2YWx1ZTogVCk6IFByb21pc2U8VD47XG4gICAgICAgIGRlbGV0ZShrZXk6IHN0cmluZyk6IFByb21pc2U8dm9pZD47XG4gICAgICAgIG9uQXV0b1NhdmUoXG4gICAgICAgICAgY2FsbGJhY2s6IChyZWFzb246IHN0cmluZykgPT4gUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfCB1bmtub3duIHwgdm9pZCxcbiAgICAgICAgICBvcHRpb25zPzogeyBpbnRlcnZhbE1zPzogbnVtYmVyOyBrZXk/OiBzdHJpbmcgfSxcbiAgICAgICAgKTogKCkgPT4gdm9pZDtcbiAgICAgIH07XG4gICAgICBnYW1lcGFkPzoge1xuICAgICAgICBzZXRDb250cm9scyhjb250cm9sczogUmVjb3JkPHN0cmluZywgdW5rbm93bj4gfCBudWxsKTogdm9pZDtcbiAgICAgIH07XG4gICAgfTtcbiAgfVxufVxuIiwgImltcG9ydCB7IEdhbWVTdGF0ZVNuYXBzaG90LCBUSVJFX1NQRUNTLCBXZWF0aGVyVHlwZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5leHBvcnQgdHlwZSBUb2FzdEtpbmQgPSAnbm9ybWFsJyB8ICd3YXJuJyB8ICdvbnNlbic7XG5cbmNvbnN0IFdFQVRIRVJfTEFCRUxTOiBSZWNvcmQ8V2VhdGhlclR5cGUsIHN0cmluZz4gPSB7XG4gIGNsZWFyOiAnXHUyNjAwIFx1NjY3NFx1MzA4Q1x1RkYwOFx1OEQ3MFx1MzA4QVx1MzA4NFx1MzA1OVx1MzA0NFx1RkYwOScsXG4gIHJhaW46ICdcdTI2MDIgXHU1QzBGXHU5NkU4XHVGRjA4XHUzMDU5XHUzMDc5XHUzMDhBXHUzMDg0XHUzMDU5XHUzMDQ0XHVGRjA5JyxcbiAgZm9nOiAnXHUyNjAxIFx1NjcxRFx1OTcyN1x1RkYwOFx1ODk5Nlx1NzU0Q1x1MzA2Qlx1NkNFOFx1NjEwRlx1RkYwOScsXG59O1xuXG5leHBvcnQgaW50ZXJmYWNlIEh1ZENhbGxiYWNrcyB7XG4gIG9uU3RhcnQ6ICgpID0+IHZvaWQ7XG4gIG9uUmVzdGFydDogKCkgPT4gdm9pZDtcbiAgb25VcGdyYWRlVGlyZTogKCkgPT4gdm9pZDtcbiAgb25Ub2dnbGVNdXRlOiAoKSA9PiB2b2lkO1xufVxuXG5leHBvcnQgY2xhc3MgQ296eUh1ZCB7XG4gIHByaXZhdGUgdWlMYXllciA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd1aS1sYXllcicpITtcbiAgcHJpdmF0ZSB0aXRsZVNjcmVlbiA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCd0aXRsZS1zY3JlZW4nKSE7XG4gIHByaXZhdGUgZ2FtZW92ZXJTY3JlZW4gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZ2FtZW92ZXItc2NyZWVuJykhO1xuICBwcml2YXRlIGdhbWVvdmVyUmVhc29uID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2dhbWVvdmVyLXJlYXNvbicpITtcblxuICBwcml2YXRlIGZ1ZWxCYXIgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZnVlbC1iYXInKSE7XG4gIHByaXZhdGUgZW5lcmd5QmFyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ2VuZXJneS1iYXInKSE7XG4gIHByaXZhdGUgc3BlZWRWYWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc3BlZWQtdmFsJykhO1xuICBwcml2YXRlIGRpc3RWYWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnZGlzdC12YWwnKSE7XG4gIHByaXZhdGUgd2VhdGhlclBpbGwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnd2VhdGhlci1waWxsJykhO1xuICBwcml2YXRlIGFyZWFCYWRnZSA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdhcmVhLWJhZGdlJykhO1xuICBwcml2YXRlIHRvYXN0QmFubmVyID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3RvYXN0LWJhbm5lcicpITtcbiAgcHJpdmF0ZSBhY29yblZhbCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdhY29ybi12YWwnKSE7XG4gIHByaXZhdGUgc2NvcmVWYWwgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc2NvcmUtdmFsJykhO1xuXG4gIHByaXZhdGUgbXV0ZUJ0biA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdtdXRlLWJ0bicpIGFzIEhUTUxCdXR0b25FbGVtZW50O1xuICBwcml2YXRlIHVwZ3JhZGVCdG4gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndXBncmFkZS1idG4nKSBhcyBIVE1MQnV0dG9uRWxlbWVudDtcbiAgcHJpdmF0ZSB1cGdyYWRlVGl0bGUgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgndXBncmFkZS10aXRsZScpITtcbiAgcHJpdmF0ZSB1cGdyYWRlU3ViID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3VwZ3JhZGUtc3ViJykhO1xuXG4gIHByaXZhdGUgc3VtU2NvcmUgPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc3VtLXNjb3JlJykhO1xuICBwcml2YXRlIHN1bUhpZ2ggPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgnc3VtLWhpZ2gnKSE7XG4gIHByaXZhdGUgc3VtQWNvcm5zID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3N1bS1hY29ybnMnKSE7XG4gIHByaXZhdGUgc3VtRGlzdCA9IGRvY3VtZW50LmdldEVsZW1lbnRCeUlkKCdzdW0tZGlzdCcpITtcblxuICBwcml2YXRlIHN0YXJ0QnRuID0gZG9jdW1lbnQuZ2V0RWxlbWVudEJ5SWQoJ3N0YXJ0LWJ0bicpIGFzIEhUTUxCdXR0b25FbGVtZW50O1xuICBwcml2YXRlIHJlc3RhcnRCdG4gPSBkb2N1bWVudC5nZXRFbGVtZW50QnlJZCgncmVzdGFydC1idG4nKSBhcyBIVE1MQnV0dG9uRWxlbWVudDtcblxuICBwcml2YXRlIHRvYXN0VGltZXIgPSAwO1xuXG4gIGNvbnN0cnVjdG9yKGNhbGxiYWNrczogSHVkQ2FsbGJhY2tzKSB7XG4gICAgdGhpcy5zdGFydEJ0bi5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IGNhbGxiYWNrcy5vblN0YXJ0KCkpO1xuICAgIHRoaXMucmVzdGFydEJ0bi5hZGRFdmVudExpc3RlbmVyKCdjbGljaycsICgpID0+IGNhbGxiYWNrcy5vblJlc3RhcnQoKSk7XG4gICAgdGhpcy51cGdyYWRlQnRuLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4gY2FsbGJhY2tzLm9uVXBncmFkZVRpcmUoKSk7XG4gICAgdGhpcy5tdXRlQnRuLmFkZEV2ZW50TGlzdGVuZXIoJ2NsaWNrJywgKCkgPT4gY2FsbGJhY2tzLm9uVG9nZ2xlTXV0ZSgpKTtcbiAgfVxuXG4gIHB1YmxpYyBzaG93VG9hc3QobWVzc2FnZTogc3RyaW5nLCBraW5kOiBUb2FzdEtpbmQgPSAnbm9ybWFsJywgZHVyYXRpb24gPSAzLjIpOiB2b2lkIHtcbiAgICB0aGlzLnRvYXN0QmFubmVyLnRleHRDb250ZW50ID0gbWVzc2FnZTtcbiAgICB0aGlzLnRvYXN0QmFubmVyLmNsYXNzTGlzdC5yZW1vdmUoJ3dhcm4nLCAnb25zZW4nKTtcbiAgICBpZiAoa2luZCA9PT0gJ3dhcm4nKSB0aGlzLnRvYXN0QmFubmVyLmNsYXNzTGlzdC5hZGQoJ3dhcm4nKTtcbiAgICBpZiAoa2luZCA9PT0gJ29uc2VuJykgdGhpcy50b2FzdEJhbm5lci5jbGFzc0xpc3QuYWRkKCdvbnNlbicpO1xuICAgIHRoaXMudG9hc3RCYW5uZXIuY2xhc3NMaXN0LmFkZCgndmlzaWJsZScpO1xuICAgIHRoaXMudG9hc3RUaW1lciA9IGR1cmF0aW9uO1xuICB9XG5cbiAgcHVibGljIHVwZGF0ZVRvYXN0KGR0OiBudW1iZXIpOiB2b2lkIHtcbiAgICBpZiAodGhpcy50b2FzdFRpbWVyID4gMCkge1xuICAgICAgdGhpcy50b2FzdFRpbWVyIC09IGR0O1xuICAgICAgaWYgKHRoaXMudG9hc3RUaW1lciA8PSAwKSB7XG4gICAgICAgIHRoaXMudG9hc3RCYW5uZXIuY2xhc3NMaXN0LnJlbW92ZSgndmlzaWJsZScpO1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyBzZXRNdXRlZEljb24obXV0ZWQ6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICB0aGlzLm11dGVCdG4udGV4dENvbnRlbnQgPSBtdXRlZCA/ICdcdUQ4M0RcdUREMDcnIDogJ1x1RDgzRFx1REQwQSc7XG4gIH1cblxuICBwdWJsaWMgc2hvd0dhbWVPdmVyKHJlYXNvbkphOiBzdHJpbmcsIHN0YXRlOiBHYW1lU3RhdGVTbmFwc2hvdCk6IHZvaWQge1xuICAgIHRoaXMuZ2FtZW92ZXJSZWFzb24udGV4dENvbnRlbnQgPSByZWFzb25KYTtcbiAgICB0aGlzLnN1bVNjb3JlLnRleHRDb250ZW50ID0gU3RyaW5nKHN0YXRlLnNjb3JlKTtcbiAgICB0aGlzLnN1bUhpZ2gudGV4dENvbnRlbnQgPSBTdHJpbmcoc3RhdGUuaGlnaFNjb3JlKTtcbiAgICB0aGlzLnN1bUFjb3Jucy50ZXh0Q29udGVudCA9IGAke3N0YXRlLnBsYXllci50b3RhbEFjb3Juc30gXHU1MDBCYDtcbiAgICB0aGlzLnN1bURpc3QudGV4dENvbnRlbnQgPSBgJHtzdGF0ZS5wbGF5ZXIuZGlzdGFuY2VLbS50b0ZpeGVkKDEpfSBrbWA7XG4gICAgdGhpcy5nYW1lb3ZlclNjcmVlbi5jbGFzc0xpc3QucmVtb3ZlKCdoaWRkZW4nKTtcbiAgfVxuXG4gIHB1YmxpYyBzeW5jKHN0YXRlOiBHYW1lU3RhdGVTbmFwc2hvdCk6IHZvaWQge1xuICAgIGNvbnN0IGlzVGl0bGUgPSBzdGF0ZS5zY3JlZW4gPT09ICd0aXRsZSc7XG4gICAgY29uc3QgaXNHYW1lT3ZlciA9IHN0YXRlLnNjcmVlbiA9PT0gJ2dhbWVvdmVyJztcblxuICAgIHRoaXMudGl0bGVTY3JlZW4uY2xhc3NMaXN0LnRvZ2dsZSgnaGlkZGVuJywgIWlzVGl0bGUpO1xuICAgIHRoaXMudWlMYXllci5jbGFzc0xpc3QudG9nZ2xlKCd0aXRsZS1tb2RlJywgaXNUaXRsZSk7XG4gICAgaWYgKCFpc0dhbWVPdmVyKSB7XG4gICAgICB0aGlzLmdhbWVvdmVyU2NyZWVuLmNsYXNzTGlzdC5hZGQoJ2hpZGRlbicpO1xuICAgIH1cblxuICAgIGNvbnN0IHAgPSBzdGF0ZS5wbGF5ZXI7XG4gICAgY29uc3QgZnVlbFBjdCA9IE1hdGgubWF4KDAsIE1hdGgubWluKDEwMCwgcC5mdWVsKSk7XG4gICAgY29uc3QgZW5lcmd5UGN0ID0gTWF0aC5tYXgoMCwgTWF0aC5taW4oMTAwLCBwLmVuZXJneSkpO1xuXG4gICAgdGhpcy5mdWVsQmFyLnN0eWxlLndpZHRoID0gYCR7ZnVlbFBjdC50b0ZpeGVkKDEpfSVgO1xuICAgIHRoaXMuZnVlbEJhci5jbGFzc0xpc3QudG9nZ2xlKCdsb3cnLCBmdWVsUGN0IDwgMjQpO1xuICAgIHRoaXMuZW5lcmd5QmFyLnN0eWxlLndpZHRoID0gYCR7ZW5lcmd5UGN0LnRvRml4ZWQoMSl9JWA7XG4gICAgdGhpcy5lbmVyZ3lCYXIuY2xhc3NMaXN0LnRvZ2dsZSgnbG93JywgZW5lcmd5UGN0IDwgMjQpO1xuXG4gICAgdGhpcy5zcGVlZFZhbC50ZXh0Q29udGVudCA9IFN0cmluZyhwLnNwZWVkS21oKTtcbiAgICB0aGlzLmRpc3RWYWwudGV4dENvbnRlbnQgPSBgJHtwLmRpc3RhbmNlS20udG9GaXhlZCgxKX0ga21gO1xuICAgIHRoaXMud2VhdGhlclBpbGwudGV4dENvbnRlbnQgPSBXRUFUSEVSX0xBQkVMU1tzdGF0ZS53ZWF0aGVyXTtcbiAgICB0aGlzLmFyZWFCYWRnZS50ZXh0Q29udGVudCA9IHAuYXJlYU5hbWU7XG4gICAgdGhpcy5hY29yblZhbC50ZXh0Q29udGVudCA9IFN0cmluZyhwLmFjb3Jucyk7XG4gICAgdGhpcy5zY29yZVZhbC50ZXh0Q29udGVudCA9IFN0cmluZyhzdGF0ZS5zY29yZSk7XG5cbiAgICAvLyBUaXJlIHVwZ3JhZGUgYnV0dG9uXG4gICAgY29uc3QgY3VycmVudFNwZWMgPSBUSVJFX1NQRUNTW3AudGlyZUxldmVsIC0gMV0gPz8gVElSRV9TUEVDU1swXTtcbiAgICBjb25zdCBuZXh0U3BlYyA9IFRJUkVfU1BFQ1NbcC50aXJlTGV2ZWxdO1xuICAgIGlmIChuZXh0U3BlYykge1xuICAgICAgY29uc3QgY2FuQnV5ID0gcC5hY29ybnMgPj0gbmV4dFNwZWMuY29zdDtcbiAgICAgIHRoaXMudXBncmFkZVRpdGxlLnRleHRDb250ZW50ID0gYFx1MzBCRlx1MzBBNFx1MzBFNCBMdi4ke3AudGlyZUxldmVsfSBcdTIxOTIgJHtuZXh0U3BlYy5uYW1lSmF9IChcdUQ4M0NcdURGMzAke25leHRTcGVjLmNvc3R9KWA7XG4gICAgICB0aGlzLnVwZ3JhZGVTdWIudGV4dENvbnRlbnQgPSBjYW5CdXlcbiAgICAgICAgPyAnXHUzMEFGXHUzMEVBXHUzMEMzXHUzMEFGIC8gW1VdIFx1MzA2N1x1NUYzN1x1NTMxNlx1MzA2N1x1MzA0RFx1MzA3RVx1MzA1OVx1RkYwMSdcbiAgICAgICAgOiBgXHU5NkU4XHUzMEZCXHU2QzM0XHUzMDVGXHUzMDdFXHUzMDhBXHUzMDZFXHUzMDU5XHUzMDc5XHUzMDhBXHU4RUZEXHU2RTFCXHVGRjA4XHUzMDQyXHUzMDY4XHVEODNDXHVERjMwJHtuZXh0U3BlYy5jb3N0IC0gcC5hY29ybnN9XHVGRjA5YDtcbiAgICAgIHRoaXMudXBncmFkZUJ0bi5kaXNhYmxlZCA9ICFjYW5CdXk7XG4gICAgICB0aGlzLnVwZ3JhZGVCdG4uY2xhc3NMaXN0LnRvZ2dsZSgncmVhZHknLCBjYW5CdXkpO1xuICAgIH0gZWxzZSB7XG4gICAgICB0aGlzLnVwZ3JhZGVUaXRsZS50ZXh0Q29udGVudCA9IGBcdTMwQkZcdTMwQTRcdTMwRTQgTHYuJHtjdXJyZW50U3BlYy5sZXZlbH0gJHtjdXJyZW50U3BlYy5uYW1lSmF9YDtcbiAgICAgIHRoaXMudXBncmFkZVN1Yi50ZXh0Q29udGVudCA9ICdcdTk2RThcdTMwNjdcdTMwODJcdTZDMzRcdTMwNUZcdTMwN0VcdTMwOEFcdTMwNjdcdTMwODJcdTMwRDBcdTMwQzNcdTMwQzFcdTMwRUFcdUZGMDEnO1xuICAgICAgdGhpcy51cGdyYWRlQnRuLmRpc2FibGVkID0gdHJ1ZTtcbiAgICAgIHRoaXMudXBncmFkZUJ0bi5jbGFzc0xpc3QucmVtb3ZlKCdyZWFkeScpO1xuICAgIH1cbiAgfVxufVxuIiwgImltcG9ydCB7IFNhdmVEYXRhIH0gZnJvbSAnLi90eXBlcyc7XG5cbmNvbnN0IFNBVkVfS0VZID0gJ3Bhd3Nfb25fdGhlX3BhdGhfc2F2ZV92MSc7XG5cbmNvbnN0IERFRkFVTFRfU0FWRTogU2F2ZURhdGEgPSB7XG4gIHNjaGVtYVZlcnNpb246IDEsXG4gIGhpZ2hTY29yZTogMCxcbiAgYmVzdERpc3RhbmNlS206IDAsXG4gIG11dGVkOiBmYWxzZSxcbn07XG5cbmNvbnN0IG1lbW9yeUZhbGxiYWNrID0gbmV3IE1hcDxzdHJpbmcsIHN0cmluZz4oKTtcblxuZnVuY3Rpb24gcmVhZExvY2FsRmFsbGJhY2soKTogU2F2ZURhdGEgfCBudWxsIHtcbiAgdHJ5IHtcbiAgICBjb25zdCByYXcgPSB3aW5kb3cubG9jYWxTdG9yYWdlPy5nZXRJdGVtKFNBVkVfS0VZKSA/PyBtZW1vcnlGYWxsYmFjay5nZXQoU0FWRV9LRVkpO1xuICAgIGlmICghcmF3KSByZXR1cm4gbnVsbDtcbiAgICByZXR1cm4gSlNPTi5wYXJzZShyYXcpIGFzIFNhdmVEYXRhO1xuICB9IGNhdGNoIHtcbiAgICBjb25zdCByYXcgPSBtZW1vcnlGYWxsYmFjay5nZXQoU0FWRV9LRVkpO1xuICAgIHJldHVybiByYXcgPyAoSlNPTi5wYXJzZShyYXcpIGFzIFNhdmVEYXRhKSA6IG51bGw7XG4gIH1cbn1cblxuZnVuY3Rpb24gd3JpdGVMb2NhbEZhbGxiYWNrKGRhdGE6IFNhdmVEYXRhKTogdm9pZCB7XG4gIGNvbnN0IHNlcmlhbGl6ZWQgPSBKU09OLnN0cmluZ2lmeShkYXRhKTtcbiAgbWVtb3J5RmFsbGJhY2suc2V0KFNBVkVfS0VZLCBzZXJpYWxpemVkKTtcbiAgdHJ5IHtcbiAgICB3aW5kb3cubG9jYWxTdG9yYWdlPy5zZXRJdGVtKFNBVkVfS0VZLCBzZXJpYWxpemVkKTtcbiAgfSBjYXRjaCB7XG4gICAgLy8gU2FuZGJveGVkIGlmcmFtZSBcdTIwMTQga2VlcCBpbiBtZW1vcnkgZmFsbGJhY2tcbiAgfVxufVxuXG5mdW5jdGlvbiBoeWRyYXRlU2F2ZShyYXc6IHVua25vd24pOiBTYXZlRGF0YSB7XG4gIGlmICghcmF3IHx8IHR5cGVvZiByYXcgIT09ICdvYmplY3QnKSB7XG4gICAgcmV0dXJuIHsgLi4uREVGQVVMVF9TQVZFIH07XG4gIH1cbiAgY29uc3Qgb2JqID0gcmF3IGFzIFBhcnRpYWw8U2F2ZURhdGE+O1xuICByZXR1cm4ge1xuICAgIHNjaGVtYVZlcnNpb246IDEsXG4gICAgaGlnaFNjb3JlOiBOdW1iZXIuaXNGaW5pdGUob2JqLmhpZ2hTY29yZSkgPyBNYXRoLm1heCgwLCBOdW1iZXIob2JqLmhpZ2hTY29yZSkpIDogMCxcbiAgICBiZXN0RGlzdGFuY2VLbTogTnVtYmVyLmlzRmluaXRlKG9iai5iZXN0RGlzdGFuY2VLbSkgPyBNYXRoLm1heCgwLCBOdW1iZXIob2JqLmJlc3REaXN0YW5jZUttKSkgOiAwLFxuICAgIG11dGVkOiBCb29sZWFuKG9iai5tdXRlZCksXG4gIH07XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBsb2FkU2F2ZURhdGEoKTogUHJvbWlzZTxTYXZlRGF0YT4ge1xuICBjb25zdCBzdG9yYWdlID0gd2luZG93LnBpbGxvd2ZvcnQ/LnN0b3JhZ2U7XG4gIGlmIChzdG9yYWdlKSB7XG4gICAgdHJ5IHtcbiAgICAgIGNvbnN0IHJlc3VsdCA9IGF3YWl0IFByb21pc2UucmFjZShbXG4gICAgICAgIHN0b3JhZ2UuZ2V0PFNhdmVEYXRhPihTQVZFX0tFWSksXG4gICAgICAgIG5ldyBQcm9taXNlPG51bGw+KChyZXNvbHZlKSA9PiBzZXRUaW1lb3V0KCgpID0+IHJlc29sdmUobnVsbCksIDYwMCkpLFxuICAgICAgXSk7XG4gICAgICByZXR1cm4gaHlkcmF0ZVNhdmUocmVzdWx0KTtcbiAgICB9IGNhdGNoIHtcbiAgICAgIHJldHVybiB7IC4uLkRFRkFVTFRfU0FWRSB9O1xuICAgIH1cbiAgfVxuICByZXR1cm4gaHlkcmF0ZVNhdmUocmVhZExvY2FsRmFsbGJhY2soKSk7XG59XG5cbmV4cG9ydCBhc3luYyBmdW5jdGlvbiBwZXJzaXN0U2F2ZURhdGEoZGF0YTogU2F2ZURhdGEpOiBQcm9taXNlPHZvaWQ+IHtcbiAgY29uc3QgY2xlYW4gPSBoeWRyYXRlU2F2ZShkYXRhKTtcbiAgY29uc3Qgc3RvcmFnZSA9IHdpbmRvdy5waWxsb3dmb3J0Py5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZSkge1xuICAgIHRyeSB7XG4gICAgICBhd2FpdCBzdG9yYWdlLnNldChTQVZFX0tFWSwgY2xlYW4pO1xuICAgICAgcmV0dXJuO1xuICAgIH0gY2F0Y2gge1xuICAgICAgLy8gRmFsbGJhY2sgc2FmZWx5XG4gICAgfVxuICB9XG4gIHdyaXRlTG9jYWxGYWxsYmFjayhjbGVhbik7XG59XG5cbmV4cG9ydCBmdW5jdGlvbiByZWdpc3RlckF1dG9TYXZlKGdldHRlcjogKCkgPT4gU2F2ZURhdGEpOiAoKSA9PiB2b2lkIHtcbiAgY29uc3Qgc3RvcmFnZSA9IHdpbmRvdy5waWxsb3dmb3J0Py5zdG9yYWdlO1xuICBpZiAoc3RvcmFnZT8ub25BdXRvU2F2ZSkge1xuICAgIHJldHVybiBzdG9yYWdlLm9uQXV0b1NhdmUoKCkgPT4gKHsgW1NBVkVfS0VZXTogaHlkcmF0ZVNhdmUoZ2V0dGVyKCkpIH0pLCB7XG4gICAgICBpbnRlcnZhbE1zOiAxMjAwMCxcbiAgICB9KTtcbiAgfVxuICByZXR1cm4gKCkgPT4ge307XG59XG5cbmV4cG9ydCBmdW5jdGlvbiBzZXRUb3VjaENvbnRyb2xzKGFjdGl2ZTogYm9vbGVhbik6IHZvaWQge1xuICBpZiAoIWFjdGl2ZSkge1xuICAgIHdpbmRvdy5waWxsb3dmb3J0Py5nYW1lcGFkPy5zZXRDb250cm9scyhudWxsKTtcbiAgICByZXR1cm47XG4gIH1cbiAgd2luZG93LnBpbGxvd2ZvcnQ/LmdhbWVwYWQ/LnNldENvbnRyb2xzKHtcbiAgICBkcGFkOiAnYXJyb3dzJyxcbiAgICBhOiB7IGxhYmVsOiAnXHUzMEQ5XHUzMEVCJywga2V5OiAnU3BhY2UnIH0sXG4gICAgYjogeyBsYWJlbDogJ1x1NUYzN1x1NTMxNicsIGtleTogJ1UnIH0sXG4gIH0pO1xufVxuIiwgImltcG9ydCAqIGFzIFRIUkVFIGZyb20gJ3RocmVlJztcbmltcG9ydCB7IEdMVEZMb2FkZXIgfSBmcm9tICd0aHJlZS9hZGRvbnMvbG9hZGVycy9HTFRGTG9hZGVyLmpzJztcbmltcG9ydCB7IFNjZW5pY1JvYWQgfSBmcm9tICcuL3JvYWQnO1xuaW1wb3J0IHsgV2VhdGhlclR5cGUgfSBmcm9tICcuL3R5cGVzJztcblxuZXhwb3J0IHR5cGUgVmVoaWNsZUtpbmQgPSAnaGF0Y2hiYWNrJyB8ICdrZWlfdHJ1Y2snIHwgJ2NhbXBlcl92YW4nO1xuXG5pbnRlcmZhY2UgVmVoaWNsZVByb3RvdHlwZSB7XG4gIGtpbmQ6IFZlaGljbGVLaW5kO1xuICBzY2VuZTogVEhSRUUuT2JqZWN0M0Q7XG4gIGhhbGZXaWR0aDogbnVtYmVyO1xuICBoYWxmTGVuZ3RoOiBudW1iZXI7XG4gIHdoZWVsUmFkaXVzOiBudW1iZXI7XG4gIGhlYWRsaWdodFo6IG51bWJlcjtcbiAgaGVhZGxpZ2h0WDogbnVtYmVyO1xuICBoZWFkbGlnaHRZOiBudW1iZXI7XG4gIHBhbGV0dGU6IG51bWJlcltdO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIE9uY29taW5nVmVoaWNsZSB7XG4gIGtpbmQ6IFZlaGljbGVLaW5kO1xuICByb290OiBUSFJFRS5Hcm91cDtcbiAgbW9kZWw6IFRIUkVFLk9iamVjdDNEO1xuICB3aGVlbHM6IFRIUkVFLk9iamVjdDNEW107XG4gIGhlYWRsaWdodE1hdHM6IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsW107XG4gIGJlYW1Db25lczogVEhSRUUuTWVzaFtdO1xuICByb2FkVDogbnVtYmVyO1xuICBsYXRlcmFsOiBudW1iZXI7XG4gIGJhc2VTcGVlZDogbnVtYmVyO1xuICBjdXJyZW50U3BlZWQ6IG51bWJlcjtcbiAgaGFsZldpZHRoOiBudW1iZXI7XG4gIGhhbGZMZW5ndGg6IG51bWJlcjtcbiAgd2hlZWxSYWRpdXM6IG51bWJlcjtcbiAgd2hlZWxTcGluOiBudW1iZXI7XG4gIHBvc2l0aW9uOiBUSFJFRS5WZWN0b3IzO1xuICBmb3J3YXJkOiBUSFJFRS5WZWN0b3IzO1xuICByaWdodDogVEhSRUUuVmVjdG9yMztcbiAgaGl0Q29vbGRvd246IG51bWJlcjtcbiAgYnJha2VUaW1lcjogbnVtYmVyO1xuICBmbGFzaFRpbWVyOiBudW1iZXI7XG4gIGJvYlBoYXNlOiBudW1iZXI7XG59XG5cbmV4cG9ydCBpbnRlcmZhY2UgVHJhZmZpY0NvbGxpc2lvblJlc3VsdCB7XG4gIHZlaGljbGU6IE9uY29taW5nVmVoaWNsZTtcbiAgLyoqIFdvcmxkLXNwYWNlIHBvc2l0aW9uIGNvcnJlY3Rpb24gdG8gc2VwYXJhdGUgYmlrZSBjbGVhbmx5IGZyb20gdGhlIHZlaGljbGUgKi9cbiAgc2VwYXJhdGlvblg6IG51bWJlcjtcbiAgc2VwYXJhdGlvblo6IG51bWJlcjtcbiAgLyoqIE5vcm1hbGl6ZWQga25vY2tiYWNrIGRpcmVjdGlvbiBhd2F5IGZyb20gdGhlIHZlaGljbGUgKi9cbiAgbm9ybWFsWDogbnVtYmVyO1xuICBub3JtYWxaOiBudW1iZXI7XG59XG5cbmNvbnN0IFBST1RPVFlQRV9DT05GSUdTOiB7XG4gIGtpbmQ6IFZlaGljbGVLaW5kO1xuICB1cmw6IHN0cmluZztcbiAgdGFyZ2V0SGVpZ2h0OiBudW1iZXI7XG4gIGhhbGZXaWR0aDogbnVtYmVyO1xuICBoYWxmTGVuZ3RoOiBudW1iZXI7XG4gIHdoZWVsUmFkaXVzOiBudW1iZXI7XG4gIGhlYWRsaWdodFg6IG51bWJlcjtcbiAgaGVhZGxpZ2h0WTogbnVtYmVyO1xuICBoZWFkbGlnaHRaOiBudW1iZXI7XG4gIHBhbGV0dGU6IG51bWJlcltdO1xufVtdID0gW1xuICB7XG4gICAga2luZDogJ2hhdGNoYmFjaycsXG4gICAgdXJsOiAnYXNzZXRzL21vZGVscy9jYXJfaGF0Y2hiYWNrLmdsYicsXG4gICAgdGFyZ2V0SGVpZ2h0OiAxLjU2LFxuICAgIGhhbGZXaWR0aDogMC44NixcbiAgICBoYWxmTGVuZ3RoOiAxLjcyLFxuICAgIHdoZWVsUmFkaXVzOiAwLjMyLFxuICAgIGhlYWRsaWdodFg6IDAuNTQsXG4gICAgaGVhZGxpZ2h0WTogMC42OCxcbiAgICBoZWFkbGlnaHRaOiAtMS42OCxcbiAgICBwYWxldHRlOiBbMHhmMGM5NjYsIDB4ODJjNGE4LCAweGU4OGI3OCwgMHg4NGI4ZDksIDB4YzJhOGQ4XSxcbiAgfSxcbiAge1xuICAgIGtpbmQ6ICdrZWlfdHJ1Y2snLFxuICAgIHVybDogJ2Fzc2V0cy9tb2RlbHMvY2FyX2tlaV90cnVjay5nbGInLFxuICAgIHRhcmdldEhlaWdodDogMS43NixcbiAgICBoYWxmV2lkdGg6IDAuODAsXG4gICAgaGFsZkxlbmd0aDogMS42NixcbiAgICB3aGVlbFJhZGl1czogMC4yOSxcbiAgICBoZWFkbGlnaHRYOiAwLjQ4LFxuICAgIGhlYWRsaWdodFk6IDAuNzgsXG4gICAgaGVhZGxpZ2h0WjogLTEuNjIsXG4gICAgcGFsZXR0ZTogWzB4ZjJlZGUwLCAweGE5YmZhNiwgMHhhOGM2ZDksIDB4ZTZkM2IzXSxcbiAgfSxcbiAge1xuICAgIGtpbmQ6ICdjYW1wZXJfdmFuJyxcbiAgICB1cmw6ICdhc3NldHMvbW9kZWxzL2Nhcl9jYW1wZXJfdmFuLmdsYicsXG4gICAgdGFyZ2V0SGVpZ2h0OiAyLjA4LFxuICAgIGhhbGZXaWR0aDogMC45MCxcbiAgICBoYWxmTGVuZ3RoOiAxLjk2LFxuICAgIHdoZWVsUmFkaXVzOiAwLjM0LFxuICAgIGhlYWRsaWdodFg6IDAuNTYsXG4gICAgaGVhZGxpZ2h0WTogMC43NixcbiAgICBoZWFkbGlnaHRaOiAtMS45NCxcbiAgICBwYWxldHRlOiBbMHg2N2IwYTMsIDB4ZDk3ZDU0LCAweGUwYjI0YywgMHg3NjllYzJdLFxuICB9LFxuXTtcblxuLy8gUmlnaHQtc2lkZSBvcHBvc2luZyBsYW5lIGNlbnRlciAoUk9BRF9XSURUSCA9IDkuMCwgY2VudGVyIGxpbmUgYXQgMCwgcmlnaHQgZWRnZSBhdCArNC41KVxuY29uc3QgT1BQT1NJTkdfTEFORV9DRU5URVIgPSAyLjI1O1xuXG5leHBvcnQgY2xhc3MgT25jb21pbmdUcmFmZmljU3lzdGVtIHtcbiAgcHVibGljIHJlYWRvbmx5IGdyb3VwID0gbmV3IFRIUkVFLkdyb3VwKCk7XG4gIHB1YmxpYyByZWFkb25seSB2ZWhpY2xlczogT25jb21pbmdWZWhpY2xlW10gPSBbXTtcblxuICBwcml2YXRlIHJvYWQ6IFNjZW5pY1JvYWQ7XG4gIHByaXZhdGUgbG9hZGVyID0gbmV3IEdMVEZMb2FkZXIoKTtcbiAgcHJpdmF0ZSBwcm90b3R5cGVzOiBWZWhpY2xlUHJvdG90eXBlW10gPSBbXTtcbiAgcHJpdmF0ZSBiZWFtR2VvOiBUSFJFRS5Db25lR2VvbWV0cnk7XG4gIHByaXZhdGUgYmVhbVRleDogVEhSRUUuQ2FudmFzVGV4dHVyZTtcblxuICBwcml2YXRlIG5leHRTcGF3blRpbWVyID0gNS4wO1xuICBwcml2YXRlIGtpbmRDb3VudGVyID0gMDtcblxuICBjb25zdHJ1Y3Rvcihyb2FkOiBTY2VuaWNSb2FkKSB7XG4gICAgdGhpcy5yb2FkID0gcm9hZDtcbiAgICAvLyBTb2Z0IHRhcGVyZWQgaGVhZGxpZ2h0IGxpZ2h0LWNvbmUgZ2VvbWV0cnkgZXh0ZW5kaW5nIGFsb25nIC1aIGZyb20gdGhlIGxhbXBcbiAgICB0aGlzLmJlYW1HZW8gPSBuZXcgVEhSRUUuQ29uZUdlb21ldHJ5KDAuNzIsIDQuOCwgMTgsIDEsIHRydWUpO1xuICAgIC8vIFNoaWZ0IHRpcCB0byBvcmlnaW4gYW5kIG9yaWVudCBjb25lIHRvIGV4dGVuZCBhbG9uZyAtWlxuICAgIHRoaXMuYmVhbUdlby50cmFuc2xhdGUoMCwgLTIuNCwgMCk7XG4gICAgdGhpcy5iZWFtR2VvLnJvdGF0ZVgoTWF0aC5QSSAvIDIpO1xuXG4gICAgLy8gU21vb3RoIHZlcnRpY2FsIGFscGhhLWZhZGUgdGV4dHVyZSAoYnJpZ2h0IG5lYXIgbGFtcCB0aXAgdj0xLCBmYWRpbmcgc21vb3RobHkgdG8gMCBhdCBmYXIgZW5kIHY9MClcbiAgICBjb25zdCBjYW52YXMgPSBkb2N1bWVudC5jcmVhdGVFbGVtZW50KCdjYW52YXMnKTtcbiAgICBjYW52YXMud2lkdGggPSAxNjtcbiAgICBjYW52YXMuaGVpZ2h0ID0gNjQ7XG4gICAgY29uc3QgY3R4ID0gY2FudmFzLmdldENvbnRleHQoJzJkJykhO1xuICAgIGNvbnN0IGdyYWQgPSBjdHguY3JlYXRlTGluZWFyR3JhZGllbnQoMCwgMCwgMCwgNjQpO1xuICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAuMCwgJ3JnYmEoMjU1LCAyNDYsIDIxMCwgMC45NSknKTtcbiAgICBncmFkLmFkZENvbG9yU3RvcCgwLjM1LCAncmdiYSgyNTUsIDI0NCwgMTk4LCAwLjQ4KScpO1xuICAgIGdyYWQuYWRkQ29sb3JTdG9wKDAuNzUsICdyZ2JhKDI1NSwgMjQwLCAxODgsIDAuMTIpJyk7XG4gICAgZ3JhZC5hZGRDb2xvclN0b3AoMS4wLCAncmdiYSgyNTUsIDI0MCwgMTg4LCAwLjApJyk7XG4gICAgY3R4LmZpbGxTdHlsZSA9IGdyYWQ7XG4gICAgY3R4LmZpbGxSZWN0KDAsIDAsIDE2LCA2NCk7XG4gICAgdGhpcy5iZWFtVGV4ID0gbmV3IFRIUkVFLkNhbnZhc1RleHR1cmUoY2FudmFzKTtcbiAgICB0aGlzLmJlYW1UZXguY29sb3JTcGFjZSA9IFRIUkVFLlNSR0JDb2xvclNwYWNlO1xuICB9XG5cbiAgcHVibGljIGFzeW5jIGxvYWQoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgY29uc3QgbG9hZGVkID0gYXdhaXQgUHJvbWlzZS5hbGwoXG4gICAgICBQUk9UT1RZUEVfQ09ORklHUy5tYXAoYXN5bmMgKGNmZykgPT4ge1xuICAgICAgICBjb25zdCBnbHRmID0gYXdhaXQgdGhpcy5sb2FkZXIubG9hZEFzeW5jKGNmZy51cmwpO1xuICAgICAgICBjb25zdCBzY2VuZSA9IGdsdGYuc2NlbmU7XG4gICAgICAgIGNvbnN0IGJveCA9IG5ldyBUSFJFRS5Cb3gzKCkuc2V0RnJvbU9iamVjdChzY2VuZSk7XG4gICAgICAgIGNvbnN0IHNpemUgPSBuZXcgVEhSRUUuVmVjdG9yMygpO1xuICAgICAgICBib3guZ2V0U2l6ZShzaXplKTtcbiAgICAgICAgaWYgKHNpemUueSA+IDAuMDAxKSB7XG4gICAgICAgICAgY29uc3Qgc2NhbGUgPSBjZmcudGFyZ2V0SGVpZ2h0IC8gc2l6ZS55O1xuICAgICAgICAgIHNjZW5lLnNjYWxlLm11bHRpcGx5U2NhbGFyKHNjYWxlKTtcbiAgICAgICAgfVxuICAgICAgICBjb25zdCBzY2FsZWRCb3ggPSBuZXcgVEhSRUUuQm94MygpLnNldEZyb21PYmplY3Qoc2NlbmUpO1xuICAgICAgICBzY2VuZS5wb3NpdGlvbi55IC09IHNjYWxlZEJveC5taW4ueTtcbiAgICAgICAgc2NlbmUudHJhdmVyc2UoKGNoaWxkKSA9PiB7XG4gICAgICAgICAgaWYgKChjaGlsZCBhcyBUSFJFRS5NZXNoKS5pc01lc2gpIHtcbiAgICAgICAgICAgIGNoaWxkLmNhc3RTaGFkb3cgPSB0cnVlO1xuICAgICAgICAgICAgY2hpbGQucmVjZWl2ZVNoYWRvdyA9IHRydWU7XG4gICAgICAgICAgfVxuICAgICAgICB9KTtcbiAgICAgICAgcmV0dXJuIHtcbiAgICAgICAgICBraW5kOiBjZmcua2luZCxcbiAgICAgICAgICBzY2VuZSxcbiAgICAgICAgICBoYWxmV2lkdGg6IGNmZy5oYWxmV2lkdGgsXG4gICAgICAgICAgaGFsZkxlbmd0aDogY2ZnLmhhbGZMZW5ndGgsXG4gICAgICAgICAgd2hlZWxSYWRpdXM6IGNmZy53aGVlbFJhZGl1cyxcbiAgICAgICAgICBoZWFkbGlnaHRYOiBjZmcuaGVhZGxpZ2h0WCxcbiAgICAgICAgICBoZWFkbGlnaHRZOiBjZmcuaGVhZGxpZ2h0WSxcbiAgICAgICAgICBoZWFkbGlnaHRaOiBjZmcuaGVhZGxpZ2h0WixcbiAgICAgICAgICBwYWxldHRlOiBjZmcucGFsZXR0ZSxcbiAgICAgICAgfTtcbiAgICAgIH0pLFxuICAgICk7XG4gICAgdGhpcy5wcm90b3R5cGVzID0gbG9hZGVkO1xuICB9XG5cbiAgcHVibGljIHJlc2V0KCk6IHZvaWQge1xuICAgIGZvciAoY29uc3QgdiBvZiB0aGlzLnZlaGljbGVzKSB7XG4gICAgICB0aGlzLmRpc3Bvc2VWZWhpY2xlKHYpO1xuICAgIH1cbiAgICB0aGlzLnZlaGljbGVzLmxlbmd0aCA9IDA7XG4gICAgdGhpcy5uZXh0U3Bhd25UaW1lciA9IDUuMDtcbiAgICB0aGlzLmtpbmRDb3VudGVyID0gMDtcbiAgfVxuXG4gIHByaXZhdGUgZGlzcG9zZVZlaGljbGUodjogT25jb21pbmdWZWhpY2xlKTogdm9pZCB7XG4gICAgdGhpcy5ncm91cC5yZW1vdmUodi5yb290KTtcbiAgICBmb3IgKGNvbnN0IGNvbmUgb2Ygdi5iZWFtQ29uZXMpIHtcbiAgICAgIChjb25lLm1hdGVyaWFsIGFzIFRIUkVFLk1hdGVyaWFsKS5kaXNwb3NlKCk7XG4gICAgfVxuICAgIGZvciAoY29uc3QgbWF0IG9mIHYuaGVhZGxpZ2h0TWF0cykge1xuICAgICAgbWF0LmRpc3Bvc2UoKTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgc3Bhd25BaGVhZE9mKHBsYXllclQ6IG51bWJlciwgYWhlYWRNZXRlcnMgPSAxMjIsIGZvcmNlZEtpbmRJZHg/OiBudW1iZXIpOiBPbmNvbWluZ1ZlaGljbGUgfCBudWxsIHtcbiAgICBpZiAodGhpcy5wcm90b3R5cGVzLmxlbmd0aCA9PT0gMCkgcmV0dXJuIG51bGw7XG5cbiAgICBjb25zdCBwcm90b0lkeCA9XG4gICAgICBmb3JjZWRLaW5kSWR4ICE9PSB1bmRlZmluZWRcbiAgICAgICAgPyAoKGZvcmNlZEtpbmRJZHggJSB0aGlzLnByb3RvdHlwZXMubGVuZ3RoKSArIHRoaXMucHJvdG90eXBlcy5sZW5ndGgpICUgdGhpcy5wcm90b3R5cGVzLmxlbmd0aFxuICAgICAgICA6IHRoaXMua2luZENvdW50ZXIrKyAlIHRoaXMucHJvdG90eXBlcy5sZW5ndGg7XG4gICAgY29uc3QgcHJvdG8gPSB0aGlzLnByb3RvdHlwZXNbcHJvdG9JZHhdO1xuXG4gICAgY29uc3Qgc3Bhd25UID0gKCgocGxheWVyVCArIGFoZWFkTWV0ZXJzIC8gdGhpcy5yb2FkLnRvdGFsTGVuZ3RoKSAlIDEpICsgMSkgJSAxO1xuICAgIC8vIEtlZXAgZ2VudGxlIHNwYWNpbmcgYmV0d2VlbiBvbmNvbWluZyB2ZWhpY2xlcyBzbyBpdCBzdGF5cyBwZWFjZWZ1bFxuICAgIGlmIChmb3JjZWRLaW5kSWR4ID09PSB1bmRlZmluZWQpIHtcbiAgICAgIGZvciAoY29uc3QgZXhpc3Rpbmcgb2YgdGhpcy52ZWhpY2xlcykge1xuICAgICAgICBjb25zdCBkVCA9IE1hdGguYWJzKCgoKGV4aXN0aW5nLnJvYWRUIC0gc3Bhd25UICsgMS41KSAlIDEpIC0gMC41KSk7XG4gICAgICAgIGlmIChkVCAqIHRoaXMucm9hZC50b3RhbExlbmd0aCA8IDEwNSkge1xuICAgICAgICAgIHJldHVybiBudWxsO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgfVxuXG4gICAgY29uc3Qgcm9vdCA9IG5ldyBUSFJFRS5Hcm91cCgpO1xuICAgIHJvb3Qucm90YXRpb24ub3JkZXIgPSAnWVhaJztcblxuICAgIGNvbnN0IG1vZGVsID0gcHJvdG8uc2NlbmUuY2xvbmUodHJ1ZSk7XG4gICAgY29uc3QgdGludEhleCA9IHByb3RvLnBhbGV0dGVbTWF0aC5mbG9vcihNYXRoLnJhbmRvbSgpICogcHJvdG8ucGFsZXR0ZS5sZW5ndGgpXTtcbiAgICBjb25zdCB3aGVlbHM6IFRIUkVFLk9iamVjdDNEW10gPSBbXTtcbiAgICBjb25zdCBoZWFkbGlnaHRNYXRzOiBUSFJFRS5NZXNoU3RhbmRhcmRNYXRlcmlhbFtdID0gW107XG5cbiAgICBtb2RlbC50cmF2ZXJzZSgob2JqKSA9PiB7XG4gICAgICBpZiAob2JqLm5hbWUgPT09ICdXaGVlbF9GTCcgfHwgb2JqLm5hbWUgPT09ICdXaGVlbF9GUicgfHwgb2JqLm5hbWUgPT09ICdXaGVlbF9STCcgfHwgb2JqLm5hbWUgPT09ICdXaGVlbF9SUicpIHtcbiAgICAgICAgd2hlZWxzLnB1c2gob2JqKTtcbiAgICAgIH1cbiAgICAgIGlmICgob2JqIGFzIFRIUkVFLk1lc2gpLmlzTWVzaCkge1xuICAgICAgICBjb25zdCBtZXNoID0gb2JqIGFzIFRIUkVFLk1lc2g7XG4gICAgICAgIGNvbnN0IG1hdCA9IG1lc2gubWF0ZXJpYWwgYXMgVEhSRUUuTWVzaFN0YW5kYXJkTWF0ZXJpYWw7XG4gICAgICAgIGlmIChtYXQgJiYgbWF0Lm5hbWUgPT09ICdCb2R5UGFpbnQnKSB7XG4gICAgICAgICAgY29uc3QgY2xvbmVkTWF0ID0gbWF0LmNsb25lKCk7XG4gICAgICAgICAgY2xvbmVkTWF0LmNvbG9yLnNldEhleCh0aW50SGV4KTtcbiAgICAgICAgICBtZXNoLm1hdGVyaWFsID0gY2xvbmVkTWF0O1xuICAgICAgICB9IGVsc2UgaWYgKG1hdCAmJiBtYXQubmFtZSA9PT0gJ0hlYWRsaWdodE1hdCcpIHtcbiAgICAgICAgICBjb25zdCBjbG9uZWRNYXQgPSBtYXQuY2xvbmUoKTtcbiAgICAgICAgICBjbG9uZWRNYXQuZW1pc3NpdmUuc2V0SGV4KDB4ZmZmMWM0KTtcbiAgICAgICAgICBjbG9uZWRNYXQuZW1pc3NpdmVJbnRlbnNpdHkgPSAwLjM1O1xuICAgICAgICAgIG1lc2gubWF0ZXJpYWwgPSBjbG9uZWRNYXQ7XG4gICAgICAgICAgaGVhZGxpZ2h0TWF0cy5wdXNoKGNsb25lZE1hdCk7XG4gICAgICAgIH1cbiAgICAgIH1cbiAgICB9KTtcblxuICAgIHJvb3QuYWRkKG1vZGVsKTtcblxuICAgIC8vIFN1YnRsZSB3YXJtIGhlYWRsaWdodCBiZWFtcyB0aGF0IGxpZ2h0IHVwIHNtb290aGx5IGluIHJhaW4gYW5kIGZvZ1xuICAgIGNvbnN0IGJlYW1Db25lczogVEhSRUUuTWVzaFtdID0gW107XG4gICAgZm9yIChjb25zdCBzaWRlIG9mIFstMSwgMV0pIHtcbiAgICAgIGNvbnN0IGJlYW1NYXQgPSBuZXcgVEhSRUUuTWVzaEJhc2ljTWF0ZXJpYWwoe1xuICAgICAgICBjb2xvcjogMHhmZmY0Y2MsXG4gICAgICAgIG1hcDogdGhpcy5iZWFtVGV4LFxuICAgICAgICB0cmFuc3BhcmVudDogdHJ1ZSxcbiAgICAgICAgb3BhY2l0eTogMCxcbiAgICAgICAgYmxlbmRpbmc6IFRIUkVFLkFkZGl0aXZlQmxlbmRpbmcsXG4gICAgICAgIGRlcHRoV3JpdGU6IGZhbHNlLFxuICAgICAgICBzaWRlOiBUSFJFRS5Gcm9udFNpZGUsXG4gICAgICB9KTtcbiAgICAgIGNvbnN0IGNvbmUgPSBuZXcgVEhSRUUuTWVzaCh0aGlzLmJlYW1HZW8sIGJlYW1NYXQpO1xuICAgICAgY29uZS5wb3NpdGlvbi5zZXQoc2lkZSAqIHByb3RvLmhlYWRsaWdodFgsIHByb3RvLmhlYWRsaWdodFksIHByb3RvLmhlYWRsaWdodFogLSAwLjA0KTtcbiAgICAgIGNvbmUucm90YXRpb24ueCA9IC0wLjA1OyAvLyBHZW50bGUgZG93bndhcmQgYWltIGFsb25nIHRoZSByb2FkXG4gICAgICBjb25lLnZpc2libGUgPSBmYWxzZTtcbiAgICAgIHJvb3QuYWRkKGNvbmUpO1xuICAgICAgYmVhbUNvbmVzLnB1c2goY29uZSk7XG4gICAgfVxuXG4gICAgY29uc3QgbGF0ZXJhbCA9IE9QUE9TSU5HX0xBTkVfQ0VOVEVSICsgKE1hdGgucmFuZG9tKCkgLSAwLjUpICogMC4yNDtcbiAgICBjb25zdCBiYXNlU3BlZWQgPSA5LjggKyBNYXRoLnJhbmRvbSgpICogMi42OyAvLyB+MzVcdTIwMTM0NSBrbS9oIHJlbGF4ZWQgY291bnRyeSBwYWNlXG5cbiAgICBjb25zdCB2ZWhpY2xlOiBPbmNvbWluZ1ZlaGljbGUgPSB7XG4gICAgICBraW5kOiBwcm90by5raW5kLFxuICAgICAgcm9vdCxcbiAgICAgIG1vZGVsLFxuICAgICAgd2hlZWxzLFxuICAgICAgaGVhZGxpZ2h0TWF0cyxcbiAgICAgIGJlYW1Db25lcyxcbiAgICAgIHJvYWRUOiBzcGF3blQsXG4gICAgICBsYXRlcmFsLFxuICAgICAgYmFzZVNwZWVkLFxuICAgICAgY3VycmVudFNwZWVkOiBiYXNlU3BlZWQsXG4gICAgICBoYWxmV2lkdGg6IHByb3RvLmhhbGZXaWR0aCxcbiAgICAgIGhhbGZMZW5ndGg6IHByb3RvLmhhbGZMZW5ndGgsXG4gICAgICB3aGVlbFJhZGl1czogcHJvdG8ud2hlZWxSYWRpdXMsXG4gICAgICB3aGVlbFNwaW46IDAsXG4gICAgICBwb3NpdGlvbjogbmV3IFRIUkVFLlZlY3RvcjMoKSxcbiAgICAgIGZvcndhcmQ6IG5ldyBUSFJFRS5WZWN0b3IzKDAsIDAsIDEpLFxuICAgICAgcmlnaHQ6IG5ldyBUSFJFRS5WZWN0b3IzKC0xLCAwLCAwKSxcbiAgICAgIGhpdENvb2xkb3duOiAwLFxuICAgICAgYnJha2VUaW1lcjogMCxcbiAgICAgIGZsYXNoVGltZXI6IDAsXG4gICAgICBib2JQaGFzZTogTWF0aC5yYW5kb20oKSAqIE1hdGguUEkgKiAyLFxuICAgIH07XG5cbiAgICB0aGlzLnN5bmNWZWhpY2xlVHJhbnNmb3JtKHZlaGljbGUsIDApO1xuICAgIHRoaXMuZ3JvdXAuYWRkKHJvb3QpO1xuICAgIHRoaXMudmVoaWNsZXMucHVzaCh2ZWhpY2xlKTtcbiAgICByZXR1cm4gdmVoaWNsZTtcbiAgfVxuXG4gIHB1YmxpYyBmbGFzaE5lYXJieUhlYWRsaWdodHMoYmlrZVBvczogVEhSRUUuVmVjdG9yMyk6IHZvaWQge1xuICAgIGZvciAoY29uc3QgdiBvZiB0aGlzLnZlaGljbGVzKSB7XG4gICAgICBpZiAodi5wb3NpdGlvbi5kaXN0YW5jZVRvKGJpa2VQb3MpIDwgMzQpIHtcbiAgICAgICAgdi5mbGFzaFRpbWVyID0gMC42O1xuICAgICAgfVxuICAgIH1cbiAgfVxuXG4gIHB1YmxpYyB1cGRhdGUoZHQ6IG51bWJlciwgZWxhcHNlZDogbnVtYmVyLCBwbGF5ZXJQb3M6IFRIUkVFLlZlY3RvcjMsIHdlYXRoZXI6IFdlYXRoZXJUeXBlLCBpc1BsYXlpbmc6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBjb25zdCBuZWFyZXN0ID0gdGhpcy5yb2FkLmdldE5lYXJlc3RTYW1wbGUocGxheWVyUG9zLngsIHBsYXllclBvcy56KTtcbiAgICBjb25zdCBwbGF5ZXJUID0gbmVhcmVzdC5zYW1wbGUudDtcblxuICAgIC8vIE9jY2FzaW9uYWwgKFwiXHU2NjQyXHUzMDA1XCIpIHNwYXduaW5nIG9uIHBlYWNlZnVsIGNvdW50cnkgcm9hZCB3aGlsZSBwbGF5aW5nXG4gICAgaWYgKGlzUGxheWluZyAmJiB0aGlzLnByb3RvdHlwZXMubGVuZ3RoID4gMCkge1xuICAgICAgdGhpcy5uZXh0U3Bhd25UaW1lciAtPSBkdDtcbiAgICAgIGlmICh0aGlzLm5leHRTcGF3blRpbWVyIDw9IDApIHtcbiAgICAgICAgaWYgKHRoaXMudmVoaWNsZXMubGVuZ3RoIDwgMikge1xuICAgICAgICAgIGNvbnN0IHNwYXduRGlzdCA9IDExNSArIE1hdGgucmFuZG9tKCkgKiAyMjtcbiAgICAgICAgICB0aGlzLnNwYXduQWhlYWRPZihwbGF5ZXJULCBzcGF3bkRpc3QpO1xuICAgICAgICB9XG4gICAgICAgIC8vIDlcdTIwMTMxNyBzZWNvbmRzIGJldHdlZW4gc3Bhd25zIGZvciBhIHJlbGF4ZWQsIG9jY2FzaW9uYWwgY291bnRyeXNpZGUgY2FkZW5jZVxuICAgICAgICB0aGlzLm5leHRTcGF3blRpbWVyID0gOS4wICsgTWF0aC5yYW5kb20oKSAqIDguMDtcbiAgICAgIH1cbiAgICB9XG5cbiAgICBjb25zdCB3ZWF0aGVyU3BlZWRNdWx0ID0gd2VhdGhlciA9PT0gJ2ZvZycgPyAwLjgyIDogd2VhdGhlciA9PT0gJ3JhaW4nID8gMC44OCA6IDEuMDtcbiAgICBjb25zdCBiYXNlRW1pc3NpdmUgPSB3ZWF0aGVyID09PSAnZm9nJyA/IDMuMiA6IHdlYXRoZXIgPT09ICdyYWluJyA/IDIuMiA6IDAuMztcbiAgICBjb25zdCBiYXNlQmVhbU9wYWNpdHkgPSB3ZWF0aGVyID09PSAnZm9nJyA/IDAuNDggOiB3ZWF0aGVyID09PSAncmFpbicgPyAwLjMyIDogMC4wO1xuXG4gICAgZm9yIChsZXQgaSA9IHRoaXMudmVoaWNsZXMubGVuZ3RoIC0gMTsgaSA+PSAwOyBpLS0pIHtcbiAgICAgIGNvbnN0IHYgPSB0aGlzLnZlaGljbGVzW2ldO1xuICAgICAgaWYgKHYuaGl0Q29vbGRvd24gPiAwKSB2LmhpdENvb2xkb3duID0gTWF0aC5tYXgoMCwgdi5oaXRDb29sZG93biAtIGR0KTtcbiAgICAgIGlmICh2LmJyYWtlVGltZXIgPiAwKSB2LmJyYWtlVGltZXIgPSBNYXRoLm1heCgwLCB2LmJyYWtlVGltZXIgLSBkdCk7XG4gICAgICBpZiAodi5mbGFzaFRpbWVyID4gMCkgdi5mbGFzaFRpbWVyID0gTWF0aC5tYXgoMCwgdi5mbGFzaFRpbWVyIC0gZHQpO1xuXG4gICAgICBjb25zdCB0YXJnZXRTcGVlZCA9IHYuYmFzZVNwZWVkICogd2VhdGhlclNwZWVkTXVsdCAqICh2LmJyYWtlVGltZXIgPiAwID8gMC40MiA6IDEuMCk7XG4gICAgICB2LmN1cnJlbnRTcGVlZCA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKHYuY3VycmVudFNwZWVkLCB0YXJnZXRTcGVlZCwgTWF0aC5taW4oMSwgZHQgKiA0LjUpKTtcblxuICAgICAgLy8gQWR2YW5jZSBpbiBvcHBvc2luZyBkaXJlY3Rpb24gKGRlY3JlYXNpbmcgcm9hZFQpXG4gICAgICB2LnJvYWRUID0gKCgodi5yb2FkVCAtICh2LmN1cnJlbnRTcGVlZCAvIHRoaXMucm9hZC50b3RhbExlbmd0aCkgKiBkdCkgJSAxKSArIDEpICUgMTtcbiAgICAgIHYud2hlZWxTcGluICs9ICh2LmN1cnJlbnRTcGVlZCAvIHYud2hlZWxSYWRpdXMpICogZHQ7XG5cbiAgICAgIHRoaXMuc3luY1ZlaGljbGVUcmFuc2Zvcm0odiwgZWxhcHNlZCk7XG5cbiAgICAgIC8vIFVwZGF0ZSBoZWFkbGlnaHQgZ2xvdyBhbmQgd2VhdGhlciBiZWFtIGNvbmVzXG4gICAgICBjb25zdCBmbGFzaEJvb3N0ID0gdi5mbGFzaFRpbWVyID4gMCAmJiBNYXRoLnNpbih2LmZsYXNoVGltZXIgKiAyOCkgPiAwID8gMi4yIDogMDtcbiAgICAgIGNvbnN0IGVtaXNzaXZlVGFyZ2V0ID0gYmFzZUVtaXNzaXZlICsgZmxhc2hCb29zdDtcbiAgICAgIGZvciAoY29uc3QgbWF0IG9mIHYuaGVhZGxpZ2h0TWF0cykge1xuICAgICAgICBtYXQuZW1pc3NpdmVJbnRlbnNpdHkgPSBUSFJFRS5NYXRoVXRpbHMubGVycChtYXQuZW1pc3NpdmVJbnRlbnNpdHksIGVtaXNzaXZlVGFyZ2V0LCBNYXRoLm1pbigxLCBkdCAqIDYpKTtcbiAgICAgIH1cbiAgICAgIGNvbnN0IGJlYW1UYXJnZXQgPSBNYXRoLm1pbigwLjMyLCBiYXNlQmVhbU9wYWNpdHkgKyAoZmxhc2hCb29zdCA+IDAgPyAwLjEyIDogMCkpO1xuICAgICAgZm9yIChjb25zdCBjb25lIG9mIHYuYmVhbUNvbmVzKSB7XG4gICAgICAgIGNvbnN0IG1hdCA9IGNvbmUubWF0ZXJpYWwgYXMgVEhSRUUuTWVzaEJhc2ljTWF0ZXJpYWw7XG4gICAgICAgIG1hdC5vcGFjaXR5ID0gVEhSRUUuTWF0aFV0aWxzLmxlcnAobWF0Lm9wYWNpdHksIGJlYW1UYXJnZXQsIE1hdGgubWluKDEsIGR0ICogNSkpO1xuICAgICAgICBjb25lLnZpc2libGUgPSBtYXQub3BhY2l0eSA+IDAuMDE1O1xuICAgICAgfVxuXG4gICAgICAvLyBEZXNwYXduIGNsZWFubHkgb25jZSB3ZWxsIGJlaGluZCB0aGUgcGxheWVyIChvciBmYXIgYXdheSBhZnRlciBhIHdhcnApXG4gICAgICBjb25zdCBkZWx0YVQgPSAoKCh2LnJvYWRUIC0gcGxheWVyVCArIDEuNSkgJSAxKSAtIDAuNSk7XG4gICAgICBjb25zdCBzaWduZWRBaGVhZE1ldGVycyA9IGRlbHRhVCAqIHRoaXMucm9hZC50b3RhbExlbmd0aDtcbiAgICAgIGlmIChzaWduZWRBaGVhZE1ldGVycyA8IC00MiB8fCBzaWduZWRBaGVhZE1ldGVycyA+IDE5NSkge1xuICAgICAgICB0aGlzLmRpc3Bvc2VWZWhpY2xlKHYpO1xuICAgICAgICB0aGlzLnZlaGljbGVzLnNwbGljZShpLCAxKTtcbiAgICAgIH1cbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHN5bmNWZWhpY2xlVHJhbnNmb3JtKHY6IE9uY29taW5nVmVoaWNsZSwgZWxhcHNlZDogbnVtYmVyKTogdm9pZCB7XG4gICAgY29uc3Qgc3RlcFQgPSAyLjIgLyB0aGlzLnJvYWQudG90YWxMZW5ndGg7XG4gICAgY29uc3Qgbm93SW5mbyA9IHRoaXMucm9hZC5nZXRQb2ludE9uUm9hZCh2LnJvYWRULCB2LmxhdGVyYWwpO1xuICAgIGNvbnN0IGFoZWFkSW5mbyA9IHRoaXMucm9hZC5nZXRQb2ludE9uUm9hZCh2LnJvYWRUIC0gc3RlcFQsIHYubGF0ZXJhbCk7XG5cbiAgICB2LnBvc2l0aW9uLmNvcHkobm93SW5mby5wb3NpdGlvbik7XG4gICAgdi5yb290LnBvc2l0aW9uLmNvcHkodi5wb3NpdGlvbik7XG5cbiAgICBjb25zdCBkaXIgPSBhaGVhZEluZm8ucG9zaXRpb24uY2xvbmUoKS5zdWIobm93SW5mby5wb3NpdGlvbik7XG4gICAgY29uc3QgaG9yaXogPSBNYXRoLmh5cG90KGRpci54LCBkaXIueik7XG4gICAgaWYgKGhvcml6ID4gMC4wMDEpIHtcbiAgICAgIHYuZm9yd2FyZC5jb3B5KGRpcikubm9ybWFsaXplKCk7XG4gICAgICB2LnJpZ2h0LmNyb3NzVmVjdG9ycyh2LmZvcndhcmQsIG5ldyBUSFJFRS5WZWN0b3IzKDAsIDEsIDApKS5ub3JtYWxpemUoKTtcbiAgICAgIC8vIE1vZGVsIGZvcndhcmQgaXMgbG9jYWwgLVpcbiAgICAgIHYucm9vdC5yb3RhdGlvbi55ID0gTWF0aC5hdGFuMigtZGlyLngsIC1kaXIueik7XG4gICAgICB2LnJvb3Qucm90YXRpb24ueCA9IFRIUkVFLk1hdGhVdGlscy5jbGFtcChNYXRoLmF0YW4yKGRpci55LCBob3JpeiksIC0wLjI1LCAwLjI1KTtcbiAgICB9XG5cbiAgICAvLyBTdWJ0bGUgY296eSBzdXNwZW5zaW9uIGJvYiAmIHdoZWVsIHJvdGF0aW9uXG4gICAgdi5tb2RlbC5wb3NpdGlvbi55ID0gTWF0aC5zaW4oZWxhcHNlZCAqIDExICsgdi5ib2JQaGFzZSkgKiAwLjAxNDtcbiAgICBmb3IgKGNvbnN0IHcgb2Ygdi53aGVlbHMpIHtcbiAgICAgIHcucm90YXRpb24ueCA9IC12LndoZWVsU3BpbjtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgY2hlY2tCaWtlQ29sbGlzaW9uKGJpa2VQb3M6IFRIUkVFLlZlY3RvcjMsIGJpa2VSYWRpdXMgPSAwLjY4KTogVHJhZmZpY0NvbGxpc2lvblJlc3VsdCB8IG51bGwge1xuICAgIGZvciAoY29uc3QgdiBvZiB0aGlzLnZlaGljbGVzKSB7XG4gICAgICBpZiAodi5oaXRDb29sZG93biA+IDApIGNvbnRpbnVlO1xuXG4gICAgICBjb25zdCByZWxYID0gYmlrZVBvcy54IC0gdi5wb3NpdGlvbi54O1xuICAgICAgY29uc3QgcmVsWiA9IGJpa2VQb3MueiAtIHYucG9zaXRpb24uejtcbiAgICAgIC8vIFF1aWNrIGJyb2FkLXBoYXNlIGNoZWNrXG4gICAgICBpZiAocmVsWCAqIHJlbFggKyByZWxaICogcmVsWiA+IDE2KSBjb250aW51ZTtcblxuICAgICAgLy8gUHJvamVjdCBpbnRvIHZlaGljbGUncyBsb2NhbCBYWiBmcmFtZVxuICAgICAgY29uc3QgbG9jYWxYID0gcmVsWCAqIHYucmlnaHQueCArIHJlbFogKiB2LnJpZ2h0Lno7XG4gICAgICBjb25zdCBsb2NhbFogPSByZWxYICogdi5mb3J3YXJkLnggKyByZWxaICogdi5mb3J3YXJkLno7XG5cbiAgICAgIGNvbnN0IGNsYW1wZWRYID0gVEhSRUUuTWF0aFV0aWxzLmNsYW1wKGxvY2FsWCwgLXYuaGFsZldpZHRoLCB2LmhhbGZXaWR0aCk7XG4gICAgICBjb25zdCBjbGFtcGVkWiA9IFRIUkVFLk1hdGhVdGlscy5jbGFtcChsb2NhbFosIC12LmhhbGZMZW5ndGgsIHYuaGFsZkxlbmd0aCk7XG5cbiAgICAgIGNvbnN0IGR4ID0gbG9jYWxYIC0gY2xhbXBlZFg7XG4gICAgICBjb25zdCBkeiA9IGxvY2FsWiAtIGNsYW1wZWRaO1xuICAgICAgY29uc3QgZGlzdFNxID0gZHggKiBkeCArIGR6ICogZHo7XG5cbiAgICAgIGlmIChkaXN0U3EgPCBiaWtlUmFkaXVzICogYmlrZVJhZGl1cykge1xuICAgICAgICB2LmhpdENvb2xkb3duID0gMS42NTtcbiAgICAgICAgdi5icmFrZVRpbWVyID0gMC45O1xuICAgICAgICB2LmZsYXNoVGltZXIgPSAwLjY1O1xuXG4gICAgICAgIGxldCBueExvY2FsID0gMDtcbiAgICAgICAgbGV0IG56TG9jYWwgPSAwO1xuICAgICAgICBsZXQgcHVzaERpc3QgPSAwO1xuXG4gICAgICAgIGlmIChkaXN0U3EgPiAwLjAwMDEpIHtcbiAgICAgICAgICBjb25zdCBkaXN0ID0gTWF0aC5zcXJ0KGRpc3RTcSk7XG4gICAgICAgICAgbnhMb2NhbCA9IGR4IC8gZGlzdDtcbiAgICAgICAgICBuekxvY2FsID0gZHogLyBkaXN0O1xuICAgICAgICAgIHB1c2hEaXN0ID0gYmlrZVJhZGl1cyAtIGRpc3QgKyAwLjM1O1xuICAgICAgICB9IGVsc2Uge1xuICAgICAgICAgIC8vIEJpa2UgY2VudGVyIGlzIGluc2lkZSBib3g6IHB1c2ggdG93YXJkIHRoZSBwbGF5ZXIncyBsZWZ0IGxhbmUgKCt2LnJpZ2h0IGlzIHBsYXllcidzIGxlZnQhKVxuICAgICAgICAgIC8vIE5vdGU6IHYuZm9yd2FyZCA9IC1yb2FkVGFuZ2VudCwgc28gdi5yaWdodCA9ICgtcm9hZFRhbmdlbnQpIHggdXAgPSAtcm9hZFJpZ2h0IChwbGF5ZXIncyBsZWZ0IGxhbmUhKVxuICAgICAgICAgIG54TG9jYWwgPSAxO1xuICAgICAgICAgIG56TG9jYWwgPSAwLjM1O1xuICAgICAgICAgIGNvbnN0IGxlbiA9IE1hdGguaHlwb3QobnhMb2NhbCwgbnpMb2NhbCk7XG4gICAgICAgICAgbnhMb2NhbCAvPSBsZW47XG4gICAgICAgICAgbnpMb2NhbCAvPSBsZW47XG4gICAgICAgICAgcHVzaERpc3QgPSB2LmhhbGZXaWR0aCAtIE1hdGguYWJzKGxvY2FsWCkgKyBiaWtlUmFkaXVzICsgMC4zNTtcbiAgICAgICAgfVxuXG4gICAgICAgIC8vIENvbnZlcnQgbG9jYWwgbm9ybWFsIHRvIHdvcmxkIFhaXG4gICAgICAgIGxldCBub3JtYWxYID0gbnhMb2NhbCAqIHYucmlnaHQueCArIG56TG9jYWwgKiB2LmZvcndhcmQueDtcbiAgICAgICAgbGV0IG5vcm1hbFogPSBueExvY2FsICogdi5yaWdodC56ICsgbnpMb2NhbCAqIHYuZm9yd2FyZC56O1xuICAgICAgICBjb25zdCBuTGVuID0gTWF0aC5oeXBvdChub3JtYWxYLCBub3JtYWxaKSB8fCAxO1xuICAgICAgICBub3JtYWxYIC89IG5MZW47XG4gICAgICAgIG5vcm1hbFogLz0gbkxlbjtcblxuICAgICAgICByZXR1cm4ge1xuICAgICAgICAgIHZlaGljbGU6IHYsXG4gICAgICAgICAgc2VwYXJhdGlvblg6IG5vcm1hbFggKiBwdXNoRGlzdCxcbiAgICAgICAgICBzZXBhcmF0aW9uWjogbm9ybWFsWiAqIHB1c2hEaXN0LFxuICAgICAgICAgIG5vcm1hbFgsXG4gICAgICAgICAgbm9ybWFsWixcbiAgICAgICAgfTtcbiAgICAgIH1cbiAgICB9XG4gICAgcmV0dXJuIG51bGw7XG4gIH1cbn1cbiIsICJpbXBvcnQgKiBhcyBUSFJFRSBmcm9tICd0aHJlZSc7XG5pbXBvcnQgeyBXZWF0aGVyVHlwZSB9IGZyb20gJy4vdHlwZXMnO1xuXG5pbnRlcmZhY2UgV2VhdGhlclZpc3VhbHMge1xuICBza3k6IFRIUkVFLkNvbG9yO1xuICBmb2dDb2xvcjogVEhSRUUuQ29sb3I7XG4gIGZvZ0RlbnNpdHk6IG51bWJlcjtcbiAgc3VuQ29sb3I6IFRIUkVFLkNvbG9yO1xuICBzdW5JbnRlbnNpdHk6IG51bWJlcjtcbiAgaGVtaVNreTogVEhSRUUuQ29sb3I7XG4gIGhlbWlHcm91bmQ6IFRIUkVFLkNvbG9yO1xuICBoZW1pSW50ZW5zaXR5OiBudW1iZXI7XG4gIHJvYWRSb3VnaG5lc3M6IG51bWJlcjtcbn1cblxuY29uc3QgV0VBVEhFUl9QUkVTRVRTOiBSZWNvcmQ8V2VhdGhlclR5cGUsIFdlYXRoZXJWaXN1YWxzPiA9IHtcbiAgY2xlYXI6IHtcbiAgICBza3k6IG5ldyBUSFJFRS5Db2xvcigweDliZDJlOCksXG4gICAgZm9nQ29sb3I6IG5ldyBUSFJFRS5Db2xvcigweGQ5ZWJkOCksXG4gICAgZm9nRGVuc2l0eTogMC4wMDM4LFxuICAgIHN1bkNvbG9yOiBuZXcgVEhSRUUuQ29sb3IoMHhmZmYxZDApLFxuICAgIHN1bkludGVuc2l0eTogMy4xLFxuICAgIGhlbWlTa3k6IG5ldyBUSFJFRS5Db2xvcigweGJjZTNmNyksXG4gICAgaGVtaUdyb3VuZDogbmV3IFRIUkVFLkNvbG9yKDB4N2Q4ZjU4KSxcbiAgICBoZW1pSW50ZW5zaXR5OiAxLjU1LFxuICAgIHJvYWRSb3VnaG5lc3M6IDAuODUsXG4gIH0sXG4gIHJhaW46IHtcbiAgICBza3k6IG5ldyBUSFJFRS5Db2xvcigweDdjOTNhMyksXG4gICAgZm9nQ29sb3I6IG5ldyBUSFJFRS5Db2xvcigweDkyYTZiMyksXG4gICAgZm9nRGVuc2l0eTogMC4wMDg1LFxuICAgIHN1bkNvbG9yOiBuZXcgVEhSRUUuQ29sb3IoMHhkMmUxZjApLFxuICAgIHN1bkludGVuc2l0eTogMS40NSxcbiAgICBoZW1pU2t5OiBuZXcgVEhSRUUuQ29sb3IoMHg5ZmI2YzcpLFxuICAgIGhlbWlHcm91bmQ6IG5ldyBUSFJFRS5Db2xvcigweDVhNjg1MiksXG4gICAgaGVtaUludGVuc2l0eTogMS4zNSxcbiAgICByb2FkUm91Z2huZXNzOiAwLjM0LFxuICB9LFxuICBmb2c6IHtcbiAgICBza3k6IG5ldyBUSFJFRS5Db2xvcigweGQ4ZTBkOCksXG4gICAgZm9nQ29sb3I6IG5ldyBUSFJFRS5Db2xvcigweGRkZTZkZSksXG4gICAgZm9nRGVuc2l0eTogMC4wMjI1LFxuICAgIHN1bkNvbG9yOiBuZXcgVEhSRUUuQ29sb3IoMHhmN2VhZDIpLFxuICAgIHN1bkludGVuc2l0eTogMS42NSxcbiAgICBoZW1pU2t5OiBuZXcgVEhSRUUuQ29sb3IoMHhkY2U2ZGYpLFxuICAgIGhlbWlHcm91bmQ6IG5ldyBUSFJFRS5Db2xvcigweDdlOGE3MiksXG4gICAgaGVtaUludGVuc2l0eTogMS40NSxcbiAgICByb2FkUm91Z2huZXNzOiAwLjcwLFxuICB9LFxufTtcblxuY29uc3QgV0VBVEhFUl9TRVFVRU5DRTogV2VhdGhlclR5cGVbXSA9IFsnY2xlYXInLCAncmFpbicsICdjbGVhcicsICdmb2cnXTtcblxuZXhwb3J0IGNsYXNzIFdlYXRoZXJTeXN0ZW0ge1xuICBwdWJsaWMgY3VycmVudDogV2VhdGhlclR5cGUgPSAnY2xlYXInO1xuICBwdWJsaWMgd2V0bmVzcyA9IDA7IC8vIDAgPSBkcnksIDEgPSBzb2FrZWRcbiAgcHJpdmF0ZSBjeWNsZUlkeCA9IDA7XG4gIHByaXZhdGUgdGltZXIgPSAwO1xuICBwcml2YXRlIHJlYWRvbmx5IHBoYXNlRHVyYXRpb24gPSAzNjsgLy8gc2Vjb25kcyBwZXIgd2VhdGhlciBwaGFzZVxuXG4gIHByaXZhdGUgc2NlbmU6IFRIUkVFLlNjZW5lO1xuICBwcml2YXRlIHN1bjogVEhSRUUuRGlyZWN0aW9uYWxMaWdodDtcbiAgcHJpdmF0ZSBoZW1pOiBUSFJFRS5IZW1pc3BoZXJlTGlnaHQ7XG4gIHByaXZhdGUgZm9nOiBUSFJFRS5Gb2dFeHAyO1xuICBwcml2YXRlIHJvYWRNYXQ6IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsO1xuXG4gIHByaXZhdGUgcmFpbkxpbmVzOiBUSFJFRS5MaW5lU2VnbWVudHM7XG4gIHByaXZhdGUgcmFpbk1hdDogVEhSRUUuTGluZUJhc2ljTWF0ZXJpYWw7XG4gIHByaXZhdGUgcmFpblBvc2l0aW9uczogRmxvYXQzMkFycmF5O1xuICBwcml2YXRlIHJlYWRvbmx5IHJhaW5Db3VudCA9IDUyMDtcbiAgcHJpdmF0ZSByYWluT3BhY2l0eSA9IDA7XG5cbiAgcHJpdmF0ZSBvbkNoYW5nZT86ICh3ZWF0aGVyOiBXZWF0aGVyVHlwZSkgPT4gdm9pZDtcblxuICBjb25zdHJ1Y3RvcihcbiAgICBzY2VuZTogVEhSRUUuU2NlbmUsXG4gICAgc3VuOiBUSFJFRS5EaXJlY3Rpb25hbExpZ2h0LFxuICAgIGhlbWk6IFRIUkVFLkhlbWlzcGhlcmVMaWdodCxcbiAgICByb2FkTWF0OiBUSFJFRS5NZXNoU3RhbmRhcmRNYXRlcmlhbCxcbiAgICBvbkNoYW5nZT86ICh3ZWF0aGVyOiBXZWF0aGVyVHlwZSkgPT4gdm9pZCxcbiAgKSB7XG4gICAgdGhpcy5zY2VuZSA9IHNjZW5lO1xuICAgIHRoaXMuc3VuID0gc3VuO1xuICAgIHRoaXMuaGVtaSA9IGhlbWk7XG4gICAgdGhpcy5yb2FkTWF0ID0gcm9hZE1hdDtcbiAgICB0aGlzLm9uQ2hhbmdlID0gb25DaGFuZ2U7XG5cbiAgICBjb25zdCBwcmVzZXQgPSBXRUFUSEVSX1BSRVNFVFMuY2xlYXI7XG4gICAgdGhpcy5zY2VuZS5iYWNrZ3JvdW5kID0gcHJlc2V0LnNreS5jbG9uZSgpO1xuICAgIHRoaXMuZm9nID0gbmV3IFRIUkVFLkZvZ0V4cDIocHJlc2V0LmZvZ0NvbG9yLmdldEhleCgpLCBwcmVzZXQuZm9nRGVuc2l0eSk7XG4gICAgdGhpcy5zY2VuZS5mb2cgPSB0aGlzLmZvZztcblxuICAgIC8vIFNsZW5kZXIgZmFsbGluZyByYWluIHN0cmVha3Mgc3Vycm91bmRpbmcgdGhlIHBsYXllclxuICAgIGNvbnN0IGdlbyA9IG5ldyBUSFJFRS5CdWZmZXJHZW9tZXRyeSgpO1xuICAgIHRoaXMucmFpblBvc2l0aW9ucyA9IG5ldyBGbG9hdDMyQXJyYXkodGhpcy5yYWluQ291bnQgKiA2KTtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMucmFpbkNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IHJ4ID0gKE1hdGgucmFuZG9tKCkgLSAwLjUpICogNDQ7XG4gICAgICBjb25zdCByeSA9IE1hdGgucmFuZG9tKCkgKiAyMjtcbiAgICAgIGNvbnN0IHJ6ID0gKE1hdGgucmFuZG9tKCkgLSAwLjUpICogNDQ7XG4gICAgICBjb25zdCBpZHggPSBpICogNjtcbiAgICAgIHRoaXMucmFpblBvc2l0aW9uc1tpZHhdID0gcng7XG4gICAgICB0aGlzLnJhaW5Qb3NpdGlvbnNbaWR4ICsgMV0gPSByeTtcbiAgICAgIHRoaXMucmFpblBvc2l0aW9uc1tpZHggKyAyXSA9IHJ6O1xuICAgICAgdGhpcy5yYWluUG9zaXRpb25zW2lkeCArIDNdID0gcnggLSAwLjA4O1xuICAgICAgdGhpcy5yYWluUG9zaXRpb25zW2lkeCArIDRdID0gcnkgLSAwLjg1O1xuICAgICAgdGhpcy5yYWluUG9zaXRpb25zW2lkeCArIDVdID0gcno7XG4gICAgfVxuICAgIGdlby5zZXRBdHRyaWJ1dGUoJ3Bvc2l0aW9uJywgbmV3IFRIUkVFLkJ1ZmZlckF0dHJpYnV0ZSh0aGlzLnJhaW5Qb3NpdGlvbnMsIDMpKTtcbiAgICB0aGlzLnJhaW5NYXQgPSBuZXcgVEhSRUUuTGluZUJhc2ljTWF0ZXJpYWwoe1xuICAgICAgY29sb3I6IDB4ZGJlZWZmLFxuICAgICAgdHJhbnNwYXJlbnQ6IHRydWUsXG4gICAgICBvcGFjaXR5OiAwLFxuICAgICAgZGVwdGhXcml0ZTogZmFsc2UsXG4gICAgfSk7XG4gICAgdGhpcy5yYWluTGluZXMgPSBuZXcgVEhSRUUuTGluZVNlZ21lbnRzKGdlbywgdGhpcy5yYWluTWF0KTtcbiAgICB0aGlzLnJhaW5MaW5lcy5mcnVzdHVtQ3VsbGVkID0gZmFsc2U7XG4gICAgdGhpcy5zY2VuZS5hZGQodGhpcy5yYWluTGluZXMpO1xuICB9XG5cbiAgcHVibGljIHJlc2V0KCk6IHZvaWQge1xuICAgIHRoaXMuY3ljbGVJZHggPSAwO1xuICAgIHRoaXMudGltZXIgPSAwO1xuICAgIHRoaXMuc2V0V2VhdGhlcignY2xlYXInLCB0cnVlKTtcbiAgfVxuXG4gIHB1YmxpYyBzZXRXZWF0aGVyKHdlYXRoZXI6IFdlYXRoZXJUeXBlLCBpbW1lZGlhdGUgPSBmYWxzZSk6IHZvaWQge1xuICAgIGNvbnN0IGNoYW5nZWQgPSB0aGlzLmN1cnJlbnQgIT09IHdlYXRoZXI7XG4gICAgdGhpcy5jdXJyZW50ID0gd2VhdGhlcjtcbiAgICB0aGlzLnRpbWVyID0gMDtcbiAgICBpZiAoaW1tZWRpYXRlKSB7XG4gICAgICBjb25zdCBwID0gV0VBVEhFUl9QUkVTRVRTW3dlYXRoZXJdO1xuICAgICAgKHRoaXMuc2NlbmUuYmFja2dyb3VuZCBhcyBUSFJFRS5Db2xvcikuY29weShwLnNreSk7XG4gICAgICB0aGlzLmZvZy5jb2xvci5jb3B5KHAuZm9nQ29sb3IpO1xuICAgICAgdGhpcy5mb2cuZGVuc2l0eSA9IHAuZm9nRGVuc2l0eTtcbiAgICAgIHRoaXMuc3VuLmNvbG9yLmNvcHkocC5zdW5Db2xvcik7XG4gICAgICB0aGlzLnN1bi5pbnRlbnNpdHkgPSBwLnN1bkludGVuc2l0eTtcbiAgICAgIHRoaXMuaGVtaS5jb2xvci5jb3B5KHAuaGVtaVNreSk7XG4gICAgICB0aGlzLmhlbWkuZ3JvdW5kQ29sb3IuY29weShwLmhlbWlHcm91bmQpO1xuICAgICAgdGhpcy5oZW1pLmludGVuc2l0eSA9IHAuaGVtaUludGVuc2l0eTtcbiAgICAgIHRoaXMucm9hZE1hdC5yb3VnaG5lc3MgPSBwLnJvYWRSb3VnaG5lc3M7XG4gICAgICB0aGlzLndldG5lc3MgPSB3ZWF0aGVyID09PSAncmFpbicgPyAxIDogMDtcbiAgICAgIHRoaXMucmFpbk9wYWNpdHkgPSB3ZWF0aGVyID09PSAncmFpbicgPyAwLjU1IDogMDtcbiAgICAgIHRoaXMucmFpbk1hdC5vcGFjaXR5ID0gdGhpcy5yYWluT3BhY2l0eTtcbiAgICB9XG4gICAgaWYgKGNoYW5nZWQgJiYgdGhpcy5vbkNoYW5nZSkge1xuICAgICAgdGhpcy5vbkNoYW5nZSh3ZWF0aGVyKTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgdXBkYXRlKGR0OiBudW1iZXIsIGZvY3VzUG9zOiBUSFJFRS5WZWN0b3IzLCBhdXRvQ3ljbGU6IGJvb2xlYW4pOiB2b2lkIHtcbiAgICBpZiAoYXV0b0N5Y2xlKSB7XG4gICAgICB0aGlzLnRpbWVyICs9IGR0O1xuICAgICAgaWYgKHRoaXMudGltZXIgPj0gdGhpcy5waGFzZUR1cmF0aW9uKSB7XG4gICAgICAgIHRoaXMudGltZXIgPSAwO1xuICAgICAgICB0aGlzLmN5Y2xlSWR4ID0gKHRoaXMuY3ljbGVJZHggKyAxKSAlIFdFQVRIRVJfU0VRVUVOQ0UubGVuZ3RoO1xuICAgICAgICB0aGlzLnNldFdlYXRoZXIoV0VBVEhFUl9TRVFVRU5DRVt0aGlzLmN5Y2xlSWR4XSk7XG4gICAgICB9XG4gICAgfVxuXG4gICAgY29uc3QgdGFyZ2V0ID0gV0VBVEhFUl9QUkVTRVRTW3RoaXMuY3VycmVudF07XG4gICAgY29uc3QgcmF0ZSA9IE1hdGgubWluKDEsIGR0ICogMC44NSk7XG5cbiAgICAodGhpcy5zY2VuZS5iYWNrZ3JvdW5kIGFzIFRIUkVFLkNvbG9yKS5sZXJwKHRhcmdldC5za3ksIHJhdGUpO1xuICAgIHRoaXMuZm9nLmNvbG9yLmxlcnAodGFyZ2V0LmZvZ0NvbG9yLCByYXRlKTtcbiAgICB0aGlzLmZvZy5kZW5zaXR5ID0gVEhSRUUuTWF0aFV0aWxzLmxlcnAodGhpcy5mb2cuZGVuc2l0eSwgdGFyZ2V0LmZvZ0RlbnNpdHksIHJhdGUpO1xuICAgIHRoaXMuc3VuLmNvbG9yLmxlcnAodGFyZ2V0LnN1bkNvbG9yLCByYXRlKTtcbiAgICB0aGlzLnN1bi5pbnRlbnNpdHkgPSBUSFJFRS5NYXRoVXRpbHMubGVycCh0aGlzLnN1bi5pbnRlbnNpdHksIHRhcmdldC5zdW5JbnRlbnNpdHksIHJhdGUpO1xuICAgIHRoaXMuaGVtaS5jb2xvci5sZXJwKHRhcmdldC5oZW1pU2t5LCByYXRlKTtcbiAgICB0aGlzLmhlbWkuZ3JvdW5kQ29sb3IubGVycCh0YXJnZXQuaGVtaUdyb3VuZCwgcmF0ZSk7XG4gICAgdGhpcy5oZW1pLmludGVuc2l0eSA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKHRoaXMuaGVtaS5pbnRlbnNpdHksIHRhcmdldC5oZW1pSW50ZW5zaXR5LCByYXRlKTtcbiAgICB0aGlzLnJvYWRNYXQucm91Z2huZXNzID0gVEhSRUUuTWF0aFV0aWxzLmxlcnAodGhpcy5yb2FkTWF0LnJvdWdobmVzcywgdGFyZ2V0LnJvYWRSb3VnaG5lc3MsIHJhdGUpO1xuXG4gICAgY29uc3QgdGFyZ2V0V2V0ID0gdGhpcy5jdXJyZW50ID09PSAncmFpbicgPyAxLjAgOiAwLjA7XG4gICAgdGhpcy53ZXRuZXNzID0gVEhSRUUuTWF0aFV0aWxzLmxlcnAodGhpcy53ZXRuZXNzLCB0YXJnZXRXZXQsIGR0ICogMC40NSk7XG5cbiAgICBjb25zdCB0YXJnZXRSYWluT3AgPSB0aGlzLmN1cnJlbnQgPT09ICdyYWluJyA/IDAuNTUgOiAwLjA7XG4gICAgdGhpcy5yYWluT3BhY2l0eSA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKHRoaXMucmFpbk9wYWNpdHksIHRhcmdldFJhaW5PcCwgZHQgKiAxLjQpO1xuICAgIHRoaXMucmFpbk1hdC5vcGFjaXR5ID0gdGhpcy5yYWluT3BhY2l0eTtcbiAgICB0aGlzLnJhaW5MaW5lcy52aXNpYmxlID0gdGhpcy5yYWluT3BhY2l0eSA+IDAuMDI7XG5cbiAgICBpZiAodGhpcy5yYWluTGluZXMudmlzaWJsZSkge1xuICAgICAgdGhpcy5yYWluTGluZXMucG9zaXRpb24uc2V0KGZvY3VzUG9zLngsIGZvY3VzUG9zLnksIGZvY3VzUG9zLnopO1xuICAgICAgY29uc3QgcG9zQXR0ciA9IHRoaXMucmFpbkxpbmVzLmdlb21ldHJ5LmF0dHJpYnV0ZXMucG9zaXRpb24gYXMgVEhSRUUuQnVmZmVyQXR0cmlidXRlO1xuICAgICAgY29uc3QgZHJvcCA9IDI4ICogZHQ7XG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8IHRoaXMucmFpbkNvdW50OyBpKyspIHtcbiAgICAgICAgY29uc3QgaWR4ID0gaSAqIDY7XG4gICAgICAgIGxldCB5ID0gdGhpcy5yYWluUG9zaXRpb25zW2lkeCArIDFdIC0gZHJvcDtcbiAgICAgICAgaWYgKHkgPCAtMSkge1xuICAgICAgICAgIHkgPSAyMCArIE1hdGgucmFuZG9tKCkgKiA0O1xuICAgICAgICB9XG4gICAgICAgIHRoaXMucmFpblBvc2l0aW9uc1tpZHggKyAxXSA9IHk7XG4gICAgICAgIHRoaXMucmFpblBvc2l0aW9uc1tpZHggKyA0XSA9IHkgLSAwLjg1O1xuICAgICAgfVxuICAgICAgcG9zQXR0ci5uZWVkc1VwZGF0ZSA9IHRydWU7XG4gICAgfVxuICB9XG59XG4iLCAiaW1wb3J0ICogYXMgVEhSRUUgZnJvbSAndGhyZWUnO1xuaW1wb3J0IHsgR0xURkxvYWRlciB9IGZyb20gJ3RocmVlL2FkZG9ucy9sb2FkZXJzL0dMVEZMb2FkZXIuanMnO1xuaW1wb3J0IHsgUk9BRF9XSURUSCwgU2NlbmljUm9hZCB9IGZyb20gJy4vcm9hZCc7XG5cbmV4cG9ydCBpbnRlcmZhY2UgQWNvcm5JdGVtIHtcbiAgbWVzaDogVEhSRUUuT2JqZWN0M0Q7XG4gIGJhc2VZOiBudW1iZXI7XG4gIHBvc2l0aW9uOiBUSFJFRS5WZWN0b3IzO1xuICBjb2xsZWN0ZWQ6IGJvb2xlYW47XG4gIHJlc3Bhd25UaW1lcjogbnVtYmVyO1xuICBwaGFzZTogbnVtYmVyO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIEhlZGdlaG9nRW50aXR5IHtcbiAgbWVzaDogVEhSRUUuT2JqZWN0M0Q7XG4gIHJvYWRUOiBudW1iZXI7XG4gIGxhdGVyYWw6IG51bWJlcjtcbiAgZGlyOiBudW1iZXI7XG4gIHNwZWVkOiBudW1iZXI7XG4gIG1heExhdGVyYWw6IG51bWJlcjtcbiAgcGF1c2VUaW1lcjogbnVtYmVyO1xuICBidW1wQ29vbGRvd246IG51bWJlcjtcbiAgd29iYmxlUGhhc2U6IG51bWJlcjtcbn1cblxuZXhwb3J0IGludGVyZmFjZSBTZXJ2aWNlU3BvdCB7XG4gIGtpbmQ6ICdvbnNlbicgfCAncmVzdCc7XG4gIG5hbWVKYTogc3RyaW5nO1xuICBwb3NpdGlvbjogVEhSRUUuVmVjdG9yMztcbiAgem9uZUNlbnRlcjogVEhSRUUuVmVjdG9yMztcbiAgcmFkaXVzOiBudW1iZXI7XG4gIHJvYWRUOiBudW1iZXI7XG4gIHN0ZWFtUGFydGljbGVzPzogeyBtZXNoOiBUSFJFRS5NZXNoOyBvZmZzZXQ6IFRIUkVFLlZlY3RvcjM7IHBoYXNlOiBudW1iZXI7IHNwZWVkOiBudW1iZXIgfVtdO1xufVxuXG5leHBvcnQgaW50ZXJmYWNlIFB1ZGRsZVpvbmUge1xuICBtZXNoOiBUSFJFRS5NZXNoO1xuICBwb3NpdGlvbjogVEhSRUUuVmVjdG9yMztcbiAgYmFzZVJhZGl1czogbnVtYmVyO1xuICBhY3RpdmVSYWRpdXM6IG51bWJlcjtcbn1cblxuZnVuY3Rpb24gZ3JvdW5kQW5kU2hhZG93KG9iajogVEhSRUUuT2JqZWN0M0QsIHRhcmdldEhlaWdodD86IG51bWJlcik6IFRIUkVFLk9iamVjdDNEIHtcbiAgY29uc3QgYm94ID0gbmV3IFRIUkVFLkJveDMoKS5zZXRGcm9tT2JqZWN0KG9iaik7XG4gIGNvbnN0IHNpemUgPSBuZXcgVEhSRUUuVmVjdG9yMygpO1xuICBib3guZ2V0U2l6ZShzaXplKTtcbiAgaWYgKHRhcmdldEhlaWdodCAmJiBzaXplLnkgPiAwLjAwMSkge1xuICAgIGNvbnN0IHNjYWxlID0gdGFyZ2V0SGVpZ2h0IC8gc2l6ZS55O1xuICAgIG9iai5zY2FsZS5tdWx0aXBseVNjYWxhcihzY2FsZSk7XG4gIH1cbiAgY29uc3Qgc2NhbGVkQm94ID0gbmV3IFRIUkVFLkJveDMoKS5zZXRGcm9tT2JqZWN0KG9iaik7XG4gIG9iai5wb3NpdGlvbi55IC09IHNjYWxlZEJveC5taW4ueTtcbiAgb2JqLnRyYXZlcnNlKChjaGlsZCkgPT4ge1xuICAgIGlmICgoY2hpbGQgYXMgVEhSRUUuTWVzaCkuaXNNZXNoKSB7XG4gICAgICBjaGlsZC5jYXN0U2hhZG93ID0gdHJ1ZTtcbiAgICAgIGNoaWxkLnJlY2VpdmVTaGFkb3cgPSB0cnVlO1xuICAgIH1cbiAgfSk7XG4gIHJldHVybiBvYmo7XG59XG5cbmV4cG9ydCBjbGFzcyBTY2VuaWNXb3JsZCB7XG4gIHB1YmxpYyByZWFkb25seSBncm91cCA9IG5ldyBUSFJFRS5Hcm91cCgpO1xuICBwdWJsaWMgcmVhZG9ubHkgYWNvcm5zOiBBY29ybkl0ZW1bXSA9IFtdO1xuICBwdWJsaWMgcmVhZG9ubHkgaGVkZ2Vob2dzOiBIZWRnZWhvZ0VudGl0eVtdID0gW107XG4gIHB1YmxpYyByZWFkb25seSBzcG90czogU2VydmljZVNwb3RbXSA9IFtdO1xuICBwdWJsaWMgcmVhZG9ubHkgcHVkZGxlczogUHVkZGxlWm9uZVtdID0gW107XG5cbiAgcHJpdmF0ZSByb2FkOiBTY2VuaWNSb2FkO1xuICBwcml2YXRlIGxvYWRlciA9IG5ldyBHTFRGTG9hZGVyKCk7XG5cbiAgY29uc3RydWN0b3Iocm9hZDogU2NlbmljUm9hZCkge1xuICAgIHRoaXMucm9hZCA9IHJvYWQ7XG4gIH1cblxuICBwdWJsaWMgYXN5bmMgcG9wdWxhdGUoKTogUHJvbWlzZTx2b2lkPiB7XG4gICAgY29uc3QgW3BpbmVHbHRmLCBhdXR1bW5HbHRmLCBhY29ybkdsdGYsIGhvZ0dsdGYsIG9uc2VuR2x0ZiwgcmVzdEdsdGZdID0gYXdhaXQgUHJvbWlzZS5hbGwoW1xuICAgICAgdGhpcy5sb2FkZXIubG9hZEFzeW5jKCdhc3NldHMvbW9kZWxzL3BpbmVfdHJlZS5nbGInKSxcbiAgICAgIHRoaXMubG9hZGVyLmxvYWRBc3luYygnYXNzZXRzL21vZGVscy9hdXR1bW5fdHJlZS5nbGInKSxcbiAgICAgIHRoaXMubG9hZGVyLmxvYWRBc3luYygnYXNzZXRzL21vZGVscy9nb2xkZW5fYWNvcm4uZ2xiJyksXG4gICAgICB0aGlzLmxvYWRlci5sb2FkQXN5bmMoJ2Fzc2V0cy9tb2RlbHMvaGVkZ2Vob2cuZ2xiJyksXG4gICAgICB0aGlzLmxvYWRlci5sb2FkQXN5bmMoJ2Fzc2V0cy9tb2RlbHMvb25zZW5fc3BvdC5nbGInKSxcbiAgICAgIHRoaXMubG9hZGVyLmxvYWRBc3luYygnYXNzZXRzL21vZGVscy9yZXN0X3N0b3AuZ2xiJyksXG4gICAgXSk7XG5cbiAgICBjb25zdCBwaW5lUHJvdG8gPSBncm91bmRBbmRTaGFkb3cocGluZUdsdGYuc2NlbmUsIDcuMik7XG4gICAgY29uc3QgYXV0dW1uUHJvdG8gPSBncm91bmRBbmRTaGFkb3coYXV0dW1uR2x0Zi5zY2VuZSwgNi4yKTtcbiAgICBjb25zdCBhY29yblByb3RvID0gZ3JvdW5kQW5kU2hhZG93KGFjb3JuR2x0Zi5zY2VuZSwgMC45NSk7XG4gICAgY29uc3QgaG9nUHJvdG8gPSBncm91bmRBbmRTaGFkb3coaG9nR2x0Zi5zY2VuZSwgMC43Mik7XG4gICAgY29uc3Qgb25zZW5Qcm90byA9IGdyb3VuZEFuZFNoYWRvdyhvbnNlbkdsdGYuc2NlbmUsIDMuOCk7XG4gICAgY29uc3QgcmVzdFByb3RvID0gZ3JvdW5kQW5kU2hhZG93KHJlc3RHbHRmLnNjZW5lLCA0LjIpO1xuXG4gICAgdGhpcy5wbGFjZVNlcnZpY2VTcG90cyhvbnNlblByb3RvLCByZXN0UHJvdG8pO1xuICAgIHRoaXMucGxhY2VUcmVlcyhwaW5lUHJvdG8sIGF1dHVtblByb3RvKTtcbiAgICB0aGlzLnBsYWNlTWlsZXBvc3RzKCk7XG4gICAgdGhpcy5wbGFjZUFjb3JucyhhY29yblByb3RvKTtcbiAgICB0aGlzLnBsYWNlSGVkZ2Vob2dzKGhvZ1Byb3RvKTtcbiAgICB0aGlzLnBsYWNlUHVkZGxlcygpO1xuICB9XG5cbiAgcHJpdmF0ZSBwbGFjZVNlcnZpY2VTcG90cyhvbnNlblByb3RvOiBUSFJFRS5PYmplY3QzRCwgcmVzdFByb3RvOiBUSFJFRS5PYmplY3QzRCk6IHZvaWQge1xuICAgIGNvbnN0IHJlc3RDb25maWdzID0gW1xuICAgICAgeyB0OiAwLjE0LCBzaWRlOiAxLCBuYW1lSmE6ICdcdTY3MjhcdTZGMEZcdTMwOENcdTY1RTUgXHU0RjExXHU2MUE5XHU2MjQwJyB9LFxuICAgICAgeyB0OiAwLjU0LCBzaWRlOiAtMSwgbmFtZUphOiAnXHU1Q0UwXHUzMDZFXHU3RDY2XHU2Q0I5XHUzMEI5XHUzMEJGXHUzMEYzXHUzMEM5JyB9LFxuICAgICAgeyB0OiAwLjg2LCBzaWRlOiAxLCBuYW1lSmE6ICdcdTMwNjlcdTMwOTNcdTMwNTBcdTMwOEFcdTgzMzZcdTVDNEIgXHU0RjExXHU2MUE5XHU2MjQwJyB9LFxuICAgIF07XG4gICAgY29uc3Qgb25zZW5Db25maWdzID0gW1xuICAgICAgeyB0OiAwLjM0LCBzaWRlOiAxLCBuYW1lSmE6ICdcdTMwNUJcdTMwNUJcdTMwODlcdTMwNEVcdTk3MzJcdTU5MjlcdTZFMjlcdTZDQzknIH0sXG4gICAgICB7IHQ6IDAuNjgsIHNpZGU6IC0xLCBuYW1lSmE6ICdcdTg5OEJcdTY2NzRcdTMwODlcdTMwNTdcdTMwNkVcdTZFNkYnIH0sXG4gICAgICB7IHQ6IDAuOTQsIHNpZGU6IC0xLCBuYW1lSmE6ICdcdTY4RUVcdTMwNEJcdTMwNTJcdTZFMjlcdTZDQzknIH0sXG4gICAgXTtcblxuICAgIGNvbnN0IHJpbmdHZW8gPSBuZXcgVEhSRUUuUmluZ0dlb21ldHJ5KDMuNCwgMy44NSwgMjgpO1xuICAgIHJpbmdHZW8ucm90YXRlWCgtTWF0aC5QSSAvIDIpO1xuXG4gICAgY29uc3Qgc3RlYW1HZW8gPSBuZXcgVEhSRUUuU3BoZXJlR2VvbWV0cnkoMC40MiwgOCwgNik7XG4gICAgY29uc3Qgc3RlYW1NYXQgPSBuZXcgVEhSRUUuTWVzaEJhc2ljTWF0ZXJpYWwoe1xuICAgICAgY29sb3I6IDB4ZmZmZmZmLFxuICAgICAgdHJhbnNwYXJlbnQ6IHRydWUsXG4gICAgICBvcGFjaXR5OiAwLjQ1LFxuICAgICAgZGVwdGhXcml0ZTogZmFsc2UsXG4gICAgfSk7XG5cbiAgICBmb3IgKGNvbnN0IGNmZyBvZiByZXN0Q29uZmlncykge1xuICAgICAgY29uc3Qgcm9hZEluZm8gPSB0aGlzLnJvYWQuZ2V0UG9pbnRPblJvYWQoY2ZnLnQsIGNmZy5zaWRlICogOC44KTtcbiAgICAgIGNvbnN0IHpvbmVJbmZvID0gdGhpcy5yb2FkLmdldFBvaW50T25Sb2FkKGNmZy50LCBjZmcuc2lkZSAqIDQuNCk7XG4gICAgICBjb25zdCBtb2RlbCA9IHJlc3RQcm90by5jbG9uZSh0cnVlKTtcbiAgICAgIG1vZGVsLnBvc2l0aW9uLmNvcHkocm9hZEluZm8ucG9zaXRpb24pO1xuICAgICAgY29uc3QgZmFjZURpciA9IHJvYWRJbmZvLnJpZ2h0LmNsb25lKCkubXVsdGlwbHlTY2FsYXIoLWNmZy5zaWRlKTtcbiAgICAgIG1vZGVsLnJvdGF0aW9uLnkgPSBNYXRoLmF0YW4yKGZhY2VEaXIueCwgZmFjZURpci56KTtcbiAgICAgIHRoaXMuZ3JvdXAuYWRkKG1vZGVsKTtcblxuICAgICAgLy8gU3VidGxlIGdvbGRlbiBncm91bmQgcHVsbC1vdmVyIG1hcmtlclxuICAgICAgY29uc3QgcmluZ01hdCA9IG5ldyBUSFJFRS5NZXNoQmFzaWNNYXRlcmlhbCh7XG4gICAgICAgIGNvbG9yOiAweGYwYjUzYSxcbiAgICAgICAgdHJhbnNwYXJlbnQ6IHRydWUsXG4gICAgICAgIG9wYWNpdHk6IDAuNTUsXG4gICAgICAgIHNpZGU6IFRIUkVFLkRvdWJsZVNpZGUsXG4gICAgICB9KTtcbiAgICAgIGNvbnN0IHJpbmcgPSBuZXcgVEhSRUUuTWVzaChyaW5nR2VvLCByaW5nTWF0KTtcbiAgICAgIHJpbmcucG9zaXRpb24uc2V0KHpvbmVJbmZvLnBvc2l0aW9uLngsIHpvbmVJbmZvLnBvc2l0aW9uLnkgKyAwLjA4LCB6b25lSW5mby5wb3NpdGlvbi56KTtcbiAgICAgIHRoaXMuZ3JvdXAuYWRkKHJpbmcpO1xuXG4gICAgICB0aGlzLnNwb3RzLnB1c2goe1xuICAgICAgICBraW5kOiAncmVzdCcsXG4gICAgICAgIG5hbWVKYTogY2ZnLm5hbWVKYSxcbiAgICAgICAgcG9zaXRpb246IHJvYWRJbmZvLnBvc2l0aW9uLmNsb25lKCksXG4gICAgICAgIHpvbmVDZW50ZXI6IHpvbmVJbmZvLnBvc2l0aW9uLmNsb25lKCksXG4gICAgICAgIHJhZGl1czogNS44LFxuICAgICAgICByb2FkVDogY2ZnLnQsXG4gICAgICB9KTtcbiAgICB9XG5cbiAgICBmb3IgKGNvbnN0IGNmZyBvZiBvbnNlbkNvbmZpZ3MpIHtcbiAgICAgIGNvbnN0IHJvYWRJbmZvID0gdGhpcy5yb2FkLmdldFBvaW50T25Sb2FkKGNmZy50LCBjZmcuc2lkZSAqIDkuNSk7XG4gICAgICBjb25zdCB6b25lSW5mbyA9IHRoaXMucm9hZC5nZXRQb2ludE9uUm9hZChjZmcudCwgY2ZnLnNpZGUgKiA0LjgpO1xuICAgICAgY29uc3QgbW9kZWwgPSBvbnNlblByb3RvLmNsb25lKHRydWUpO1xuICAgICAgbW9kZWwucG9zaXRpb24uY29weShyb2FkSW5mby5wb3NpdGlvbik7XG4gICAgICBjb25zdCBmYWNlRGlyID0gcm9hZEluZm8ucmlnaHQuY2xvbmUoKS5tdWx0aXBseVNjYWxhcigtY2ZnLnNpZGUpO1xuICAgICAgbW9kZWwucm90YXRpb24ueSA9IE1hdGguYXRhbjIoZmFjZURpci54LCBmYWNlRGlyLnopO1xuICAgICAgdGhpcy5ncm91cC5hZGQobW9kZWwpO1xuXG4gICAgICBjb25zdCByaW5nTWF0ID0gbmV3IFRIUkVFLk1lc2hCYXNpY01hdGVyaWFsKHtcbiAgICAgICAgY29sb3I6IDB4NDViOGNjLFxuICAgICAgICB0cmFuc3BhcmVudDogdHJ1ZSxcbiAgICAgICAgb3BhY2l0eTogMC41NSxcbiAgICAgICAgc2lkZTogVEhSRUUuRG91YmxlU2lkZSxcbiAgICAgIH0pO1xuICAgICAgY29uc3QgcmluZyA9IG5ldyBUSFJFRS5NZXNoKHJpbmdHZW8sIHJpbmdNYXQpO1xuICAgICAgcmluZy5wb3NpdGlvbi5zZXQoem9uZUluZm8ucG9zaXRpb24ueCwgem9uZUluZm8ucG9zaXRpb24ueSArIDAuMDgsIHpvbmVJbmZvLnBvc2l0aW9uLnopO1xuICAgICAgdGhpcy5ncm91cC5hZGQocmluZyk7XG5cbiAgICAgIC8vIFJpc2luZyB3YXJtIHN0ZWFtIHB1ZmZzIGFib3ZlIHRoZSBob3Qgc3ByaW5nXG4gICAgICBjb25zdCBzdGVhbVBhcnRpY2xlczogeyBtZXNoOiBUSFJFRS5NZXNoOyBvZmZzZXQ6IFRIUkVFLlZlY3RvcjM7IHBoYXNlOiBudW1iZXI7IHNwZWVkOiBudW1iZXIgfVtdID0gW107XG4gICAgICBmb3IgKGxldCBpID0gMDsgaSA8IDg7IGkrKykge1xuICAgICAgICBjb25zdCBwdWZmID0gbmV3IFRIUkVFLk1lc2goc3RlYW1HZW8sIHN0ZWFtTWF0LmNsb25lKCkpO1xuICAgICAgICBjb25zdCBhbmdsZSA9IChpIC8gOCkgKiBNYXRoLlBJICogMjtcbiAgICAgICAgY29uc3QgcmFkID0gMC42ICsgKGkgJSAzKSAqIDAuNTU7XG4gICAgICAgIGNvbnN0IG9mZnNldCA9IG5ldyBUSFJFRS5WZWN0b3IzKE1hdGguY29zKGFuZ2xlKSAqIHJhZCwgMC44LCBNYXRoLnNpbihhbmdsZSkgKiByYWQpO1xuICAgICAgICBwdWZmLnBvc2l0aW9uLmNvcHkocm9hZEluZm8ucG9zaXRpb24pLmFkZChvZmZzZXQpO1xuICAgICAgICB0aGlzLmdyb3VwLmFkZChwdWZmKTtcbiAgICAgICAgc3RlYW1QYXJ0aWNsZXMucHVzaCh7XG4gICAgICAgICAgbWVzaDogcHVmZixcbiAgICAgICAgICBvZmZzZXQsXG4gICAgICAgICAgcGhhc2U6IChpIC8gOCkgKiBNYXRoLlBJICogMixcbiAgICAgICAgICBzcGVlZDogMC42NSArIChpICUgMykgKiAwLjE4LFxuICAgICAgICB9KTtcbiAgICAgIH1cblxuICAgICAgdGhpcy5zcG90cy5wdXNoKHtcbiAgICAgICAga2luZDogJ29uc2VuJyxcbiAgICAgICAgbmFtZUphOiBjZmcubmFtZUphLFxuICAgICAgICBwb3NpdGlvbjogcm9hZEluZm8ucG9zaXRpb24uY2xvbmUoKSxcbiAgICAgICAgem9uZUNlbnRlcjogem9uZUluZm8ucG9zaXRpb24uY2xvbmUoKSxcbiAgICAgICAgcmFkaXVzOiA2LjIsXG4gICAgICAgIHJvYWRUOiBjZmcudCxcbiAgICAgICAgc3RlYW1QYXJ0aWNsZXMsXG4gICAgICB9KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHBsYWNlVHJlZXMocGluZVByb3RvOiBUSFJFRS5PYmplY3QzRCwgYXV0dW1uUHJvdG86IFRIUkVFLk9iamVjdDNEKTogdm9pZCB7XG4gICAgLy8gRGV0ZXJtaW5pc3RpYyBwc2V1ZG8tcmFuZG9tIGhlbHBlciBzbyBsYXlvdXQgaXMgc3RhYmxlIGFjcm9zcyBydW5zXG4gICAgbGV0IHNlZWQgPSAxMzM3O1xuICAgIGNvbnN0IHJhbmQgPSAoKSA9PiB7XG4gICAgICBzZWVkID0gKHNlZWQgKiAxNjgwNykgJSAyMTQ3NDgzNjQ3O1xuICAgICAgcmV0dXJuIChzZWVkIC0gMSkgLyAyMTQ3NDgzNjQ2O1xuICAgIH07XG5cbiAgICBjb25zdCBwbGFjZWQ6IFRIUkVFLlZlY3RvcjNbXSA9IFtdO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgMjQwOyBpKyspIHtcbiAgICAgIGNvbnN0IHggPSAocmFuZCgpIC0gMC41KSAqIDQ5MDtcbiAgICAgIGNvbnN0IHogPSAocmFuZCgpIC0gMC41KSAqIDQzMDtcbiAgICAgIGNvbnN0IG5lYXJlc3QgPSB0aGlzLnJvYWQuZ2V0TmVhcmVzdFNhbXBsZSh4LCB6KTtcbiAgICAgIC8vIEtlZXAgcm9hZCAmIHNob3VsZGVycyBjbGVhciwgcGx1cyBjbGVhciBhcm91bmQgc2VydmljZSBzcG90c1xuICAgICAgaWYgKG5lYXJlc3QuZGlzdCA8IDEzLjUpIGNvbnRpbnVlO1xuXG4gICAgICBsZXQgdG9vQ2xvc2VUb1Nwb3QgPSBmYWxzZTtcbiAgICAgIGZvciAoY29uc3QgcyBvZiB0aGlzLnNwb3RzKSB7XG4gICAgICAgIGlmIChNYXRoLmh5cG90KHggLSBzLnBvc2l0aW9uLngsIHogLSBzLnBvc2l0aW9uLnopIDwgMTIuNSkge1xuICAgICAgICAgIHRvb0Nsb3NlVG9TcG90ID0gdHJ1ZTtcbiAgICAgICAgICBicmVhaztcbiAgICAgICAgfVxuICAgICAgfVxuICAgICAgaWYgKHRvb0Nsb3NlVG9TcG90KSBjb250aW51ZTtcblxuICAgICAgbGV0IHRvb0Nsb3NlVG9UcmVlID0gZmFsc2U7XG4gICAgICBmb3IgKGNvbnN0IHAgb2YgcGxhY2VkKSB7XG4gICAgICAgIGlmIChNYXRoLmh5cG90KHggLSBwLngsIHogLSBwLnopIDwgNy41KSB7XG4gICAgICAgICAgdG9vQ2xvc2VUb1RyZWUgPSB0cnVlO1xuICAgICAgICAgIGJyZWFrO1xuICAgICAgICB9XG4gICAgICB9XG4gICAgICBpZiAodG9vQ2xvc2VUb1RyZWUpIGNvbnRpbnVlO1xuXG4gICAgICBjb25zdCB5ID0gdGhpcy5yb2FkLmNvbXB1dGVUZXJyYWluSGVpZ2h0KHgsIHopO1xuICAgICAgY29uc3QgaXNBdXR1bW4gPSByYW5kKCkgPCAwLjM2O1xuICAgICAgY29uc3QgdHJlZSA9IChpc0F1dHVtbiA/IGF1dHVtblByb3RvIDogcGluZVByb3RvKS5jbG9uZSh0cnVlKTtcbiAgICAgIGNvbnN0IHNjYWxlID0gMC44ICsgcmFuZCgpICogMC41NTtcbiAgICAgIHRyZWUuc2NhbGUubXVsdGlwbHlTY2FsYXIoc2NhbGUpO1xuICAgICAgdHJlZS5wb3NpdGlvbi5zZXQoeCwgeSAtIDAuMTIsIHopO1xuICAgICAgdHJlZS5yb3RhdGlvbi55ID0gcmFuZCgpICogTWF0aC5QSSAqIDI7XG4gICAgICB0aGlzLmdyb3VwLmFkZCh0cmVlKTtcbiAgICAgIHBsYWNlZC5wdXNoKG5ldyBUSFJFRS5WZWN0b3IzKHgsIHksIHopKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHBsYWNlTWlsZXBvc3RzKCk6IHZvaWQge1xuICAgIGNvbnN0IHBvc3RHZW8gPSBuZXcgVEhSRUUuQ3lsaW5kZXJHZW9tZXRyeSgwLjExLCAwLjEzLCAxLjE1LCA3KTtcbiAgICBjb25zdCBwb3N0TWF0ID0gbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHsgY29sb3I6IDB4N2M1MzMzLCByb3VnaG5lc3M6IDAuODUgfSk7XG4gICAgY29uc3QgY2FwR2VvID0gbmV3IFRIUkVFLlNwaGVyZUdlb21ldHJ5KDAuMTMsIDgsIDYpO1xuICAgIGNvbnN0IGNhcE1hdCA9IG5ldyBUSFJFRS5NZXNoU3RhbmRhcmRNYXRlcmlhbCh7XG4gICAgICBjb2xvcjogMHhmN2UzYTgsXG4gICAgICBlbWlzc2l2ZTogMHhkOWE4MzQsXG4gICAgICBlbWlzc2l2ZUludGVuc2l0eTogMC4zNSxcbiAgICAgIHJvdWdobmVzczogMC40LFxuICAgIH0pO1xuXG4gICAgY29uc3QgY291bnQgPSA0ODtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICAgIGNvbnN0IHQgPSBpIC8gY291bnQ7XG4gICAgICBjb25zdCBzaWRlID0gaSAlIDIgPT09IDAgPyAxIDogLTE7XG4gICAgICBjb25zdCBpbmZvID0gdGhpcy5yb2FkLmdldFBvaW50T25Sb2FkKHQsIHNpZGUgKiAoUk9BRF9XSURUSCAqIDAuNSArIDEuMDUpKTtcbiAgICAgIC8vIFNraXAgaWYgcmlnaHQgaW4gZnJvbnQgb2YgYSBzZXJ2aWNlIHNwb3RcbiAgICAgIGxldCBza2lwID0gZmFsc2U7XG4gICAgICBmb3IgKGNvbnN0IHMgb2YgdGhpcy5zcG90cykge1xuICAgICAgICBpZiAoaW5mby5wb3NpdGlvbi5kaXN0YW5jZVRvKHMuem9uZUNlbnRlcikgPCA4LjUpIHtcbiAgICAgICAgICBza2lwID0gdHJ1ZTtcbiAgICAgICAgICBicmVhaztcbiAgICAgICAgfVxuICAgICAgfVxuICAgICAgaWYgKHNraXApIGNvbnRpbnVlO1xuXG4gICAgICBjb25zdCBwb3N0ID0gbmV3IFRIUkVFLk1lc2gocG9zdEdlbywgcG9zdE1hdCk7XG4gICAgICBwb3N0LnBvc2l0aW9uLnNldChpbmZvLnBvc2l0aW9uLngsIGluZm8ucG9zaXRpb24ueSArIDAuNTUsIGluZm8ucG9zaXRpb24ueik7XG4gICAgICBwb3N0LmNhc3RTaGFkb3cgPSB0cnVlO1xuICAgICAgdGhpcy5ncm91cC5hZGQocG9zdCk7XG5cbiAgICAgIGNvbnN0IGNhcCA9IG5ldyBUSFJFRS5NZXNoKGNhcEdlbywgY2FwTWF0KTtcbiAgICAgIGNhcC5wb3NpdGlvbi5zZXQoaW5mby5wb3NpdGlvbi54LCBpbmZvLnBvc2l0aW9uLnkgKyAxLjE1LCBpbmZvLnBvc2l0aW9uLnopO1xuICAgICAgdGhpcy5ncm91cC5hZGQoY2FwKTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHBsYWNlQWNvcm5zKGFjb3JuUHJvdG86IFRIUkVFLk9iamVjdDNEKTogdm9pZCB7XG4gICAgY29uc3QgY291bnQgPSAzNjtcbiAgICBmb3IgKGxldCBpID0gMDsgaSA8IGNvdW50OyBpKyspIHtcbiAgICAgIC8vIExlYXZlIGZpcnN0IDIlIGNsZWFyIHNvIHRoZSBvcGVuaW5nIHNwYXduIHNpZ2h0bGluZSBpcyBzdXBlciBjbGVhbixcbiAgICAgIC8vIHRoZW4gcHV0IHRoZSBmaXJzdCBzaGlueSBnb2xkZW4gYWNvcm4gY2xlYXJseSB2aXNpYmxlIGFoZWFkIVxuICAgICAgY29uc3QgdCA9ICgwLjAyNSArIChpIC8gY291bnQpICogMC45NikgJSAxO1xuICAgICAgY29uc3QgbGFuZU9mZnNldHMgPSBbLTIuNiwgMC4wLCAyLjYsIC0xLjgsIDEuOF07XG4gICAgICBjb25zdCBsYXQgPSBsYW5lT2Zmc2V0c1tpICUgbGFuZU9mZnNldHMubGVuZ3RoXTtcbiAgICAgIGNvbnN0IGluZm8gPSB0aGlzLnJvYWQuZ2V0UG9pbnRPblJvYWQodCwgbGF0KTtcblxuICAgICAgY29uc3QgbWVzaCA9IGFjb3JuUHJvdG8uY2xvbmUodHJ1ZSk7XG4gICAgICBjb25zdCBiYXNlWSA9IGluZm8ucG9zaXRpb24ueSArIDAuNjU7XG4gICAgICBtZXNoLnBvc2l0aW9uLnNldChpbmZvLnBvc2l0aW9uLngsIGJhc2VZLCBpbmZvLnBvc2l0aW9uLnopO1xuICAgICAgdGhpcy5ncm91cC5hZGQobWVzaCk7XG5cbiAgICAgIHRoaXMuYWNvcm5zLnB1c2goe1xuICAgICAgICBtZXNoLFxuICAgICAgICBiYXNlWSxcbiAgICAgICAgcG9zaXRpb246IG5ldyBUSFJFRS5WZWN0b3IzKGluZm8ucG9zaXRpb24ueCwgYmFzZVksIGluZm8ucG9zaXRpb24ueiksXG4gICAgICAgIGNvbGxlY3RlZDogZmFsc2UsXG4gICAgICAgIHJlc3Bhd25UaW1lcjogMCxcbiAgICAgICAgcGhhc2U6IGkgKiAwLjcsXG4gICAgICB9KTtcbiAgICB9XG4gIH1cblxuICBwcml2YXRlIHBsYWNlSGVkZ2Vob2dzKGhvZ1Byb3RvOiBUSFJFRS5PYmplY3QzRCk6IHZvaWQge1xuICAgIGNvbnN0IHRMaXN0ID0gWzAuMDksIDAuMTksIDAuMjgsIDAuMzksIDAuNDksIDAuNjAsIDAuNzIsIDAuODEsIDAuOTAsIDAuOTZdO1xuICAgIGZvciAobGV0IGkgPSAwOyBpIDwgdExpc3QubGVuZ3RoOyBpKyspIHtcbiAgICAgIGNvbnN0IHJvYWRUID0gdExpc3RbaV07XG4gICAgICBjb25zdCBsYXRlcmFsID0gaSAlIDIgPT09IDAgPyAtMy40IDogMy40O1xuICAgICAgY29uc3QgaW5mbyA9IHRoaXMucm9hZC5nZXRQb2ludE9uUm9hZChyb2FkVCwgbGF0ZXJhbCk7XG4gICAgICBjb25zdCBtZXNoID0gaG9nUHJvdG8uY2xvbmUodHJ1ZSk7XG4gICAgICBtZXNoLnBvc2l0aW9uLmNvcHkoaW5mby5wb3NpdGlvbik7XG4gICAgICB0aGlzLmdyb3VwLmFkZChtZXNoKTtcblxuICAgICAgdGhpcy5oZWRnZWhvZ3MucHVzaCh7XG4gICAgICAgIG1lc2gsXG4gICAgICAgIHJvYWRULFxuICAgICAgICBsYXRlcmFsLFxuICAgICAgICBkaXI6IGkgJSAyID09PSAwID8gMSA6IC0xLFxuICAgICAgICBzcGVlZDogMS4wNSArIChpICUgMykgKiAwLjI1LFxuICAgICAgICBtYXhMYXRlcmFsOiBST0FEX1dJRFRIICogMC40NixcbiAgICAgICAgcGF1c2VUaW1lcjogMCxcbiAgICAgICAgYnVtcENvb2xkb3duOiAwLFxuICAgICAgICB3b2JibGVQaGFzZTogaSAqIDEuMSxcbiAgICAgIH0pO1xuICAgIH1cbiAgfVxuXG4gIHByaXZhdGUgcGxhY2VQdWRkbGVzKCk6IHZvaWQge1xuICAgIGNvbnN0IHB1ZGRsZUdlbyA9IG5ldyBUSFJFRS5DaXJjbGVHZW9tZXRyeSgxLCAyMCk7XG4gICAgcHVkZGxlR2VvLnJvdGF0ZVgoLU1hdGguUEkgLyAyKTtcblxuICAgIGNvbnN0IGNvdW50ID0gMTg7XG4gICAgZm9yIChsZXQgaSA9IDA7IGkgPCBjb3VudDsgaSsrKSB7XG4gICAgICBjb25zdCB0ID0gKDAuMDU1ICsgKGkgLyBjb3VudCkgKiAwLjkyKSAlIDE7XG4gICAgICBjb25zdCBsYXQgPSAoKGkgJSAzKSAtIDEpICogMS45NTtcbiAgICAgIGNvbnN0IGluZm8gPSB0aGlzLnJvYWQuZ2V0UG9pbnRPblJvYWQodCwgbGF0KTtcbiAgICAgIGNvbnN0IGJhc2VSYWRpdXMgPSAxLjkgKyAoaSAlIDMpICogMC41NTtcblxuICAgICAgY29uc3QgbWF0ID0gbmV3IFRIUkVFLk1lc2hTdGFuZGFyZE1hdGVyaWFsKHtcbiAgICAgICAgY29sb3I6IDB4NGI3NDhmLFxuICAgICAgICByb3VnaG5lc3M6IDAuMDgsXG4gICAgICAgIG1ldGFsbmVzczogMC40NSxcbiAgICAgICAgdHJhbnNwYXJlbnQ6IHRydWUsXG4gICAgICAgIG9wYWNpdHk6IDAuNjIsXG4gICAgICB9KTtcbiAgICAgIGNvbnN0IG1lc2ggPSBuZXcgVEhSRUUuTWVzaChwdWRkbGVHZW8sIG1hdCk7XG4gICAgICBtZXNoLnBvc2l0aW9uLnNldChpbmZvLnBvc2l0aW9uLngsIGluZm8ucG9zaXRpb24ueSArIDAuMDksIGluZm8ucG9zaXRpb24ueik7XG4gICAgICBtZXNoLnNjYWxlLnNldChiYXNlUmFkaXVzICogMC40NSwgMSwgYmFzZVJhZGl1cyAqIDAuNDUpO1xuICAgICAgbWVzaC5yZWNlaXZlU2hhZG93ID0gdHJ1ZTtcbiAgICAgIHRoaXMuZ3JvdXAuYWRkKG1lc2gpO1xuXG4gICAgICB0aGlzLnB1ZGRsZXMucHVzaCh7XG4gICAgICAgIG1lc2gsXG4gICAgICAgIHBvc2l0aW9uOiBpbmZvLnBvc2l0aW9uLmNsb25lKCksXG4gICAgICAgIGJhc2VSYWRpdXMsXG4gICAgICAgIGFjdGl2ZVJhZGl1czogYmFzZVJhZGl1cyAqIDAuNDUsXG4gICAgICB9KTtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgcmVzZXRFbnRpdGllcygpOiB2b2lkIHtcbiAgICBmb3IgKGNvbnN0IGEgb2YgdGhpcy5hY29ybnMpIHtcbiAgICAgIGEuY29sbGVjdGVkID0gZmFsc2U7XG4gICAgICBhLnJlc3Bhd25UaW1lciA9IDA7XG4gICAgICBhLm1lc2gudmlzaWJsZSA9IHRydWU7XG4gICAgfVxuICAgIGZvciAoY29uc3QgaCBvZiB0aGlzLmhlZGdlaG9ncykge1xuICAgICAgaC5wYXVzZVRpbWVyID0gMDtcbiAgICAgIGguYnVtcENvb2xkb3duID0gMDtcbiAgICB9XG4gIH1cblxuICBwdWJsaWMgdXBkYXRlKGR0OiBudW1iZXIsIGVsYXBzZWQ6IG51bWJlciwgd2V0bmVzczogbnVtYmVyKTogdm9pZCB7XG4gICAgLy8gQW5pbWF0ZSBnb2xkZW4gYWNvcm5zIChzcGluICsgYm9iICsgZ2VudGxlIHJlc3Bhd24gYWZ0ZXIgNjVzKVxuICAgIGZvciAoY29uc3QgYSBvZiB0aGlzLmFjb3Jucykge1xuICAgICAgaWYgKGEuY29sbGVjdGVkKSB7XG4gICAgICAgIGEucmVzcGF3blRpbWVyIC09IGR0O1xuICAgICAgICBpZiAoYS5yZXNwYXduVGltZXIgPD0gMCkge1xuICAgICAgICAgIGEuY29sbGVjdGVkID0gZmFsc2U7XG4gICAgICAgICAgYS5tZXNoLnZpc2libGUgPSB0cnVlO1xuICAgICAgICB9XG4gICAgICAgIGNvbnRpbnVlO1xuICAgICAgfVxuICAgICAgYS5tZXNoLnJvdGF0aW9uLnkgPSBlbGFwc2VkICogMi4xICsgYS5waGFzZTtcbiAgICAgIGEubWVzaC5wb3NpdGlvbi55ID0gYS5iYXNlWSArIE1hdGguc2luKGVsYXBzZWQgKiAyLjggKyBhLnBoYXNlKSAqIDAuMTY7XG4gICAgfVxuXG4gICAgLy8gQW5pbWF0ZSB3YW5kZXJpbmcgaGVkZ2Vob2dzIGFjcm9zcyB0aGUgcm9hZFxuICAgIGZvciAoY29uc3QgaCBvZiB0aGlzLmhlZGdlaG9ncykge1xuICAgICAgaWYgKGguYnVtcENvb2xkb3duID4gMCkgaC5idW1wQ29vbGRvd24gLT0gZHQ7XG4gICAgICBpZiAoaC5wYXVzZVRpbWVyID4gMCkge1xuICAgICAgICBoLnBhdXNlVGltZXIgLT0gZHQ7XG4gICAgICAgIC8vIEN1dGUgbmVydm91cyBob3Agd2hpbGUgcGF1c2VkIGZvciBiZWxsXG4gICAgICAgIGgubWVzaC5wb3NpdGlvbi55ID0gdGhpcy5yb2FkLmdldFBvaW50T25Sb2FkKGgucm9hZFQsIGgubGF0ZXJhbCkucG9zaXRpb24ueSArIE1hdGguYWJzKE1hdGguc2luKGVsYXBzZWQgKiAxMikpICogMC4xNDtcbiAgICAgICAgY29udGludWU7XG4gICAgICB9XG4gICAgICBoLmxhdGVyYWwgKz0gaC5kaXIgKiBoLnNwZWVkICogZHQ7XG4gICAgICBpZiAoaC5sYXRlcmFsID4gaC5tYXhMYXRlcmFsKSB7XG4gICAgICAgIGgubGF0ZXJhbCA9IGgubWF4TGF0ZXJhbDtcbiAgICAgICAgaC5kaXIgPSAtMTtcbiAgICAgIH0gZWxzZSBpZiAoaC5sYXRlcmFsIDwgLWgubWF4TGF0ZXJhbCkge1xuICAgICAgICBoLmxhdGVyYWwgPSAtaC5tYXhMYXRlcmFsO1xuICAgICAgICBoLmRpciA9IDE7XG4gICAgICB9XG4gICAgICBjb25zdCBpbmZvID0gdGhpcy5yb2FkLmdldFBvaW50T25Sb2FkKGgucm9hZFQsIGgubGF0ZXJhbCk7XG4gICAgICBoLm1lc2gucG9zaXRpb24uY29weShpbmZvLnBvc2l0aW9uKTtcbiAgICAgIGNvbnN0IG1vdmVEaXIgPSBpbmZvLnJpZ2h0LmNsb25lKCkubXVsdGlwbHlTY2FsYXIoaC5kaXIpO1xuICAgICAgLy8gSGVkZ2Vob2cgbW9kZWwgZmFjZXMgK1kgaW4gQmxlbmRlciAtPiAtWiBpbiBnbFRGLCBzbyBhZGQgUEkgdG8gYWxpZ24gZmFjaW5nXG4gICAgICBoLm1lc2gucm90YXRpb24ueSA9IE1hdGguYXRhbjIobW92ZURpci54LCBtb3ZlRGlyLnopICsgTWF0aC5QSTtcbiAgICAgIGgud29iYmxlUGhhc2UgKz0gZHQgKiA5O1xuICAgICAgaC5tZXNoLnJvdGF0aW9uLnogPSBNYXRoLnNpbihoLndvYmJsZVBoYXNlKSAqIDAuMDg7XG4gICAgfVxuXG4gICAgLy8gQW5pbWF0ZSByaXNpbmcgb25zZW4gc3RlYW1cbiAgICBmb3IgKGNvbnN0IHNwb3Qgb2YgdGhpcy5zcG90cykge1xuICAgICAgaWYgKCFzcG90LnN0ZWFtUGFydGljbGVzKSBjb250aW51ZTtcbiAgICAgIGZvciAoY29uc3QgcCBvZiBzcG90LnN0ZWFtUGFydGljbGVzKSB7XG4gICAgICAgIGNvbnN0IGN5Y2xlID0gKGVsYXBzZWQgKiBwLnNwZWVkICsgcC5waGFzZSkgJSAxO1xuICAgICAgICBwLm1lc2gucG9zaXRpb24uc2V0KFxuICAgICAgICAgIHNwb3QucG9zaXRpb24ueCArIHAub2Zmc2V0LnggKyBNYXRoLnNpbihlbGFwc2VkICogMS40ICsgcC5waGFzZSkgKiAwLjMsXG4gICAgICAgICAgc3BvdC5wb3NpdGlvbi55ICsgMC41ICsgY3ljbGUgKiAzLjQsXG4gICAgICAgICAgc3BvdC5wb3NpdGlvbi56ICsgcC5vZmZzZXQueixcbiAgICAgICAgKTtcbiAgICAgICAgY29uc3QgcyA9IDAuNTUgKyBjeWNsZSAqIDEuMjU7XG4gICAgICAgIHAubWVzaC5zY2FsZS5zZXRTY2FsYXIocyk7XG4gICAgICAgIGNvbnN0IG1hdCA9IHAubWVzaC5tYXRlcmlhbCBhcyBUSFJFRS5NZXNoQmFzaWNNYXRlcmlhbDtcbiAgICAgICAgbWF0Lm9wYWNpdHkgPSBNYXRoLnNpbihjeWNsZSAqIE1hdGguUEkpICogMC40MjtcbiAgICAgIH1cbiAgICB9XG5cbiAgICAvLyBTY2FsZSBwdWRkbGVzIHdpdGggcmFpbiB3ZXRuZXNzIChzbWFsbCBkYW1wIHBhdGNoZXMgd2hlbiBzdW5ueSwgZGVlcCB3aWRlIHB1ZGRsZXMgd2hlbiByYWluaW5nKVxuICAgIGNvbnN0IHB1ZGRsZUZhY3RvciA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKDAuMzIsIDEuMTUsIHdldG5lc3MpO1xuICAgIGZvciAoY29uc3QgcHVkIG9mIHRoaXMucHVkZGxlcykge1xuICAgICAgY29uc3QgdGFyZ2V0UiA9IHB1ZC5iYXNlUmFkaXVzICogcHVkZGxlRmFjdG9yO1xuICAgICAgcHVkLmFjdGl2ZVJhZGl1cyA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKHB1ZC5hY3RpdmVSYWRpdXMsIHRhcmdldFIsIE1hdGgubWluKDEsIGR0ICogMS4yKSk7XG4gICAgICBwdWQubWVzaC5zY2FsZS5zZXQocHVkLmFjdGl2ZVJhZGl1cywgMSwgcHVkLmFjdGl2ZVJhZGl1cyAqIDAuNzgpO1xuICAgICAgY29uc3QgbWF0ID0gcHVkLm1lc2gubWF0ZXJpYWwgYXMgVEhSRUUuTWVzaFN0YW5kYXJkTWF0ZXJpYWw7XG4gICAgICBtYXQub3BhY2l0eSA9IFRIUkVFLk1hdGhVdGlscy5sZXJwKDAuMjgsIDAuNzgsIHdldG5lc3MpO1xuICAgIH1cbiAgfVxufVxuIl0sCiAgIm1hcHBpbmdzIjogIjtBQUFBLFlBQVlBLFlBQVc7OztBQ0l2QixJQUFNLFdBQW9DO0FBQUEsRUFDeEMsT0FBTztBQUFBLEVBQ1AsT0FBTztBQUFBLEVBQ1AsU0FBUztBQUFBLEVBQ1QsTUFBTTtBQUFBLEVBQ04sTUFBTTtBQUFBLEVBQ04sWUFBWTtBQUFBLEVBQ1osUUFBUTtBQUFBLEVBQ1IsTUFBTTtBQUNSO0FBRU8sSUFBTSxlQUFOLE1BQW1CO0FBQUEsRUFDaEIsTUFBMkI7QUFBQSxFQUMzQixhQUE4QjtBQUFBLEVBQzlCLFdBQW9DO0FBQUEsRUFDcEMsYUFBYSxvQkFBSSxJQUEwQjtBQUFBLEVBQzNDLFlBQW1DO0FBQUEsRUFDbkMsYUFBb0M7QUFBQSxFQUNwQyxhQUE4QjtBQUFBLEVBQzlCLFdBQTRCO0FBQUEsRUFDNUIsV0FBVztBQUFBLEVBQ1gsUUFBUTtBQUFBLEVBQ1IsaUJBQWlCO0FBQUEsRUFFbEIsVUFBbUI7QUFDeEIsV0FBTyxLQUFLO0FBQUEsRUFDZDtBQUFBLEVBRU8sU0FBUyxNQUFxQjtBQUNuQyxTQUFLLFFBQVE7QUFDYixRQUFJLEtBQUssY0FBYyxLQUFLLEtBQUs7QUFDL0IsV0FBSyxXQUFXLEtBQUssZ0JBQWdCLE9BQU8sSUFBSSxHQUFHLEtBQUssSUFBSSxhQUFhLElBQUk7QUFBQSxJQUMvRTtBQUNBLFFBQUksS0FBSyxVQUFVO0FBQ2pCLFdBQUssU0FBUyxTQUFTLE9BQU8sSUFBSTtBQUFBLElBQ3BDO0FBQUEsRUFDRjtBQUFBLEVBRU8sU0FBZTtBQUNwQixRQUFJLENBQUMsS0FBSyxLQUFLO0FBQ2IsWUFBTSxXQUFXLE9BQU8sZ0JBQWlCLE9BQWtFO0FBQzNHLFVBQUksQ0FBQyxTQUFVO0FBQ2YsV0FBSyxNQUFNLElBQUksU0FBUztBQUN4QixXQUFLLGFBQWEsS0FBSyxJQUFJLFdBQVc7QUFDdEMsV0FBSyxXQUFXLEtBQUssUUFBUSxLQUFLLFFBQVEsSUFBSTtBQUM5QyxXQUFLLFdBQVcsUUFBUSxLQUFLLElBQUksV0FBVztBQUM1QyxXQUFLLG9CQUFvQjtBQUFBLElBQzNCO0FBRUEsUUFBSSxLQUFLLElBQUksVUFBVSxhQUFhO0FBQ2xDLFdBQUssSUFBSSxPQUFPLEVBQUUsTUFBTSxNQUFNO0FBQUEsTUFBQyxDQUFDO0FBQUEsSUFDbEM7QUFFQSxRQUFJLENBQUMsS0FBSyxnQkFBZ0I7QUFDeEIsV0FBSyxpQkFBaUI7QUFDdEIsV0FBSyxlQUFlO0FBQUEsSUFDdEI7QUFFQSxRQUFJLENBQUMsS0FBSyxVQUFVO0FBQ2xCLFlBQU0sUUFBUSxJQUFJLE1BQU0sOEJBQThCO0FBQ3RELFlBQU0sT0FBTztBQUNiLFlBQU0sU0FBUyxLQUFLLFFBQVEsSUFBSTtBQUNoQyxZQUFNLEtBQUssRUFBRSxNQUFNLE1BQU07QUFBQSxNQUFDLENBQUM7QUFDM0IsV0FBSyxXQUFXO0FBQUEsSUFDbEIsV0FBVyxLQUFLLFNBQVMsUUFBUTtBQUMvQixXQUFLLFNBQVMsS0FBSyxFQUFFLE1BQU0sTUFBTTtBQUFBLE1BQUMsQ0FBQztBQUFBLElBQ3JDO0FBRUEsU0FBSyxXQUFXO0FBQUEsRUFDbEI7QUFBQSxFQUVRLHNCQUE0QjtBQUNsQyxRQUFJLENBQUMsS0FBSyxPQUFPLENBQUMsS0FBSyxXQUFZO0FBR25DLFVBQU0sU0FBUyxLQUFLLElBQUksbUJBQW1CO0FBQzNDLFdBQU8sT0FBTztBQUNkLFdBQU8sVUFBVSxRQUFRO0FBRXpCLFNBQUssYUFBYSxLQUFLLElBQUksV0FBVztBQUN0QyxTQUFLLFdBQVcsS0FBSyxRQUFRO0FBRTdCLFNBQUssWUFBWSxLQUFLLElBQUksaUJBQWlCO0FBQzNDLFNBQUssVUFBVSxPQUFPO0FBQ3RCLFNBQUssVUFBVSxVQUFVLFFBQVE7QUFFakMsU0FBSyxhQUFhLEtBQUssSUFBSSxpQkFBaUI7QUFDNUMsU0FBSyxXQUFXLE9BQU87QUFDdkIsU0FBSyxXQUFXLFVBQVUsUUFBUTtBQUVsQyxVQUFNLFVBQVUsS0FBSyxJQUFJLFdBQVc7QUFDcEMsWUFBUSxLQUFLLFFBQVE7QUFFckIsU0FBSyxVQUFVLFFBQVEsTUFBTTtBQUM3QixTQUFLLFdBQVcsUUFBUSxPQUFPO0FBQy9CLFlBQVEsUUFBUSxNQUFNO0FBQ3RCLFdBQU8sUUFBUSxLQUFLLFVBQVU7QUFDOUIsU0FBSyxXQUFXLFFBQVEsS0FBSyxVQUFVO0FBRXZDLFNBQUssVUFBVSxNQUFNO0FBQ3JCLFNBQUssV0FBVyxNQUFNO0FBR3RCLFVBQU0sU0FBUyxLQUFLLElBQUksYUFBYTtBQUNyQyxVQUFNLFdBQVcsS0FBSyxJQUFJLGFBQWEsR0FBRyxRQUFRLEtBQUssSUFBSSxVQUFVO0FBQ3JFLFVBQU0sT0FBTyxTQUFTLGVBQWUsQ0FBQztBQUN0QyxRQUFJLE9BQU87QUFDWCxhQUFTLElBQUksR0FBRyxJQUFJLFFBQVEsS0FBSztBQUMvQixZQUFNLFFBQVEsS0FBSyxPQUFPLElBQUksSUFBSTtBQUNsQyxjQUFRLE9BQU8sT0FBTyxTQUFTO0FBQy9CLFdBQUssQ0FBQyxJQUFJLE9BQU87QUFBQSxJQUNuQjtBQUNBLFVBQU0sV0FBVyxLQUFLLElBQUksbUJBQW1CO0FBQzdDLGFBQVMsU0FBUztBQUNsQixhQUFTLE9BQU87QUFFaEIsVUFBTSxhQUFhLEtBQUssSUFBSSxtQkFBbUI7QUFDL0MsZUFBVyxPQUFPO0FBQ2xCLGVBQVcsVUFBVSxRQUFRO0FBQzdCLGVBQVcsRUFBRSxRQUFRO0FBRXJCLFNBQUssV0FBVyxLQUFLLElBQUksV0FBVztBQUNwQyxTQUFLLFNBQVMsS0FBSyxRQUFRO0FBRTNCLGFBQVMsUUFBUSxVQUFVO0FBQzNCLGVBQVcsUUFBUSxLQUFLLFFBQVE7QUFDaEMsU0FBSyxTQUFTLFFBQVEsS0FBSyxVQUFVO0FBQ3JDLGFBQVMsTUFBTTtBQUFBLEVBQ2pCO0FBQUEsRUFFQSxNQUFjLGlCQUFnQztBQUM1QyxRQUFJLENBQUMsS0FBSyxJQUFLO0FBQ2YsVUFBTSxVQUFVLE9BQU8sUUFBUSxRQUFRO0FBQ3ZDLFVBQU0sUUFBUTtBQUFBLE1BQ1osUUFBUSxJQUFJLE9BQU8sQ0FBQyxNQUFNLEdBQUcsTUFBTTtBQUNqQyxZQUFJO0FBQ0YsZ0JBQU0sTUFBTSxNQUFNLE1BQU0sR0FBRztBQUMzQixjQUFJLENBQUMsSUFBSSxHQUFJO0FBQ2IsZ0JBQU0sTUFBTSxNQUFNLElBQUksWUFBWTtBQUNsQyxjQUFJLENBQUMsS0FBSyxJQUFLO0FBQ2YsZ0JBQU0sVUFBVSxNQUFNLEtBQUssSUFBSSxnQkFBZ0IsR0FBRztBQUNsRCxlQUFLLFdBQVcsSUFBSSxNQUFNLE9BQU87QUFBQSxRQUNuQyxRQUFRO0FBQUEsUUFFUjtBQUFBLE1BQ0YsQ0FBQztBQUFBLElBQ0g7QUFBQSxFQUNGO0FBQUEsRUFFTyxRQUFRLE1BQWUsU0FBUyxNQUFZO0FBQ2pELFFBQUksQ0FBQyxLQUFLLFlBQVksS0FBSyxTQUFTLENBQUMsS0FBSyxPQUFPLENBQUMsS0FBSyxXQUFZO0FBQ25FLFVBQU0sTUFBTSxLQUFLLFdBQVcsSUFBSSxJQUFJO0FBQ3BDLFFBQUksQ0FBQyxJQUFLO0FBQ1YsVUFBTSxNQUFNLEtBQUssSUFBSSxtQkFBbUI7QUFDeEMsUUFBSSxTQUFTO0FBQ2IsVUFBTSxJQUFJLEtBQUssSUFBSSxXQUFXO0FBQzlCLE1BQUUsS0FBSyxRQUFRO0FBQ2YsUUFBSSxRQUFRLENBQUM7QUFDYixNQUFFLFFBQVEsS0FBSyxVQUFVO0FBQ3pCLFFBQUksTUFBTTtBQUFBLEVBQ1o7QUFBQSxFQUVPLGlCQUFpQixZQUFvQixTQUFzQixTQUF3QjtBQUN4RixRQUFJLENBQUMsS0FBSyxZQUFZLENBQUMsS0FBSyxPQUFPLENBQUMsS0FBSyxjQUFjLENBQUMsS0FBSyxhQUFhLENBQUMsS0FBSyxjQUFjLENBQUMsS0FBSyxVQUFVO0FBQzVHO0FBQUEsSUFDRjtBQUNBLFVBQU0sTUFBTSxLQUFLLElBQUk7QUFDckIsVUFBTSxVQUFVLEtBQUssSUFBSSxHQUFHLEtBQUssSUFBSSxLQUFLLFVBQVUsQ0FBQztBQUNyRCxVQUFNLGtCQUFrQixVQUFVLFFBQVEsVUFBVSxRQUFRO0FBQzVELFVBQU0sV0FBVyxLQUFLLFVBQVU7QUFDaEMsU0FBSyxXQUFXLEtBQUssZ0JBQWdCLGlCQUFpQixLQUFLLElBQUk7QUFDL0QsU0FBSyxVQUFVLFVBQVUsZ0JBQWdCLFVBQVUsS0FBSyxJQUFJO0FBQzVELFNBQUssV0FBVyxVQUFVLGdCQUFnQixXQUFXLE1BQU0sS0FBSyxJQUFJO0FBRXBFLFVBQU0sZ0JBQWdCLFlBQVksU0FBUyxRQUFRLFlBQVksUUFBUSxRQUFRO0FBQy9FLFNBQUssU0FBUyxLQUFLLGdCQUFnQixVQUFVLGdCQUFnQixHQUFLLEtBQUssSUFBSTtBQUFBLEVBQzdFO0FBQ0Y7OztBQ3JMQSxZQUFZQyxZQUFXO0FBQ3ZCLFNBQVMsa0JBQWtCOzs7QUNEM0IsWUFBWSxXQUFXO0FBY2hCLElBQU0sZUFBNkI7QUFBQSxFQUN4QyxFQUFFLEdBQUcsR0FBSyxRQUFRLHVDQUFTO0FBQUEsRUFDM0IsRUFBRSxHQUFHLEtBQUssUUFBUSx1Q0FBUztBQUFBLEVBQzNCLEVBQUUsR0FBRyxNQUFNLFFBQVEsNkNBQVU7QUFBQSxFQUM3QixFQUFFLEdBQUcsTUFBTSxRQUFRLGlDQUFRO0FBQUEsRUFDM0IsRUFBRSxHQUFHLE1BQU0sUUFBUSxtREFBVztBQUNoQztBQUVPLElBQU0sYUFBYTtBQUNuQixJQUFNLGlCQUFpQjtBQUV2QixJQUFNLGFBQU4sTUFBaUI7QUFBQSxFQUNOO0FBQUEsRUFDQSxVQUF3QixDQUFDO0FBQUEsRUFDekIsY0FBYztBQUFBLEVBQ2Q7QUFBQSxFQUNBO0FBQUEsRUFDQTtBQUFBLEVBQ0E7QUFBQSxFQUVoQixZQUFZLFNBQXdCLFVBQXlCO0FBRzNELFVBQU0sZ0JBQWdCO0FBQUEsTUFDcEIsSUFBVSxjQUFRLEdBQUcsR0FBSyxDQUFDO0FBQUEsTUFDM0IsSUFBVSxjQUFRLEdBQUcsS0FBSyxHQUFHO0FBQUEsTUFDN0IsSUFBVSxjQUFRLElBQUksS0FBSyxJQUFJO0FBQUEsTUFDL0IsSUFBVSxjQUFRLEtBQUssS0FBSyxJQUFJO0FBQUEsTUFDaEMsSUFBVSxjQUFRLEtBQUssS0FBSyxHQUFHO0FBQUEsTUFDL0IsSUFBVSxjQUFRLEtBQUssS0FBSyxHQUFHO0FBQUEsTUFDL0IsSUFBVSxjQUFRLEtBQUssS0FBSyxFQUFFO0FBQUEsTUFDOUIsSUFBVSxjQUFRLEtBQUssR0FBSyxHQUFHO0FBQUEsTUFDL0IsSUFBVSxjQUFRLElBQUksS0FBSyxHQUFHO0FBQUEsTUFDOUIsSUFBVSxjQUFRLEtBQUssS0FBSyxHQUFHO0FBQUEsTUFDL0IsSUFBVSxjQUFRLE1BQU0sR0FBSyxHQUFHO0FBQUEsTUFDaEMsSUFBVSxjQUFRLE1BQU0sS0FBSyxFQUFFO0FBQUEsTUFDL0IsSUFBVSxjQUFRLE1BQU0sS0FBSyxHQUFHO0FBQUEsTUFDaEMsSUFBVSxjQUFRLE1BQU0sS0FBSyxHQUFHO0FBQUEsTUFDaEMsSUFBVSxjQUFRLEtBQUssS0FBSyxHQUFHO0FBQUEsTUFDL0IsSUFBVSxjQUFRLElBQUksS0FBSyxFQUFFO0FBQUEsSUFDL0I7QUFFQSxTQUFLLFFBQVEsSUFBVSx1QkFBaUIsZUFBZSxNQUFNLGNBQWMsR0FBRztBQUM5RSxTQUFLLGNBQWMsS0FBSyxNQUFNLFVBQVU7QUFFeEMsVUFBTSxLQUFLLElBQVUsY0FBUSxHQUFHLEdBQUcsQ0FBQztBQUNwQyxhQUFTLElBQUksR0FBRyxJQUFJLEtBQUssYUFBYSxLQUFLO0FBQ3pDLFlBQU0sSUFBSSxJQUFJLEtBQUs7QUFDbkIsWUFBTSxRQUFRLEtBQUssTUFBTSxXQUFXLENBQUM7QUFDckMsWUFBTSxVQUFVLEtBQUssTUFBTSxhQUFhLENBQUMsRUFBRSxVQUFVO0FBQ3JELFlBQU0sUUFBUSxJQUFVLGNBQVEsRUFBRSxhQUFhLFNBQVMsRUFBRSxFQUFFLFVBQVU7QUFDdEUsV0FBSyxRQUFRLEtBQUssRUFBRSxHQUFHLE9BQU8sU0FBUyxNQUFNLENBQUM7QUFBQSxJQUNoRDtBQUdBLFlBQVEsUUFBYztBQUN0QixZQUFRLFFBQWM7QUFDdEIsWUFBUSxhQUFtQjtBQUMzQixZQUFRLGFBQWE7QUFFckIsVUFBTSxVQUFVLEtBQUssa0JBQWtCO0FBQ3ZDLFNBQUssZUFBZSxJQUFVLDJCQUFxQjtBQUFBLE1BQ2pELEtBQUs7QUFBQSxNQUNMLFdBQVc7QUFBQSxNQUNYLFdBQVc7QUFBQSxNQUNYLGVBQWU7QUFBQSxNQUNmLHFCQUFxQjtBQUFBLE1BQ3JCLG9CQUFvQjtBQUFBLElBQ3RCLENBQUM7QUFDRCxTQUFLLFdBQVcsSUFBVSxXQUFLLFNBQVMsS0FBSyxZQUFZO0FBQ3pELFNBQUssU0FBUyxnQkFBZ0I7QUFHOUIsYUFBUyxRQUFjO0FBQ3ZCLGFBQVMsUUFBYztBQUN2QixhQUFTLE9BQU8sSUFBSSxJQUFJLEVBQUU7QUFDMUIsYUFBUyxhQUFtQjtBQUM1QixhQUFTLGFBQWE7QUFFdEIsVUFBTSxhQUFhLEtBQUsscUJBQXFCO0FBQzdDLFVBQU0sYUFBYSxJQUFVLDJCQUFxQjtBQUFBLE1BQ2hELEtBQUs7QUFBQSxNQUNMLFdBQVc7QUFBQSxNQUNYLFdBQVc7QUFBQSxJQUNiLENBQUM7QUFDRCxTQUFLLGNBQWMsSUFBVSxXQUFLLFlBQVksVUFBVTtBQUN4RCxTQUFLLFlBQVksZ0JBQWdCO0FBQUEsRUFDbkM7QUFBQSxFQUVRLG9CQUEwQztBQUNoRCxVQUFNLE9BQU8sS0FBSztBQUNsQixVQUFNLFFBQVEsYUFBYTtBQUMzQixVQUFNLFlBQXNCLENBQUM7QUFDN0IsVUFBTSxVQUFvQixDQUFDO0FBQzNCLFVBQU0sTUFBZ0IsQ0FBQztBQUN2QixVQUFNLFVBQW9CLENBQUM7QUFFM0IsVUFBTSxVQUFVLEtBQUssY0FBYztBQUVuQyxhQUFTLElBQUksR0FBRyxLQUFLLE1BQU0sS0FBSztBQUM5QixZQUFNLFNBQVMsS0FBSyxRQUFRLElBQUksSUFBSTtBQUNwQyxZQUFNLElBQUssSUFBSSxPQUFRO0FBRXZCLFlBQU0sU0FBUyxPQUFPLE1BQU0sTUFBTSxFQUFFLGdCQUFnQixPQUFPLE9BQU8sQ0FBQyxLQUFLO0FBQ3hFLFlBQU0sVUFBVSxPQUFPLE1BQU0sTUFBTSxFQUFFLGdCQUFnQixPQUFPLE9BQU8sS0FBSztBQUV4RSxnQkFBVSxLQUFLLE9BQU8sR0FBRyxPQUFPLElBQUksTUFBTSxPQUFPLENBQUM7QUFDbEQsZ0JBQVUsS0FBSyxRQUFRLEdBQUcsUUFBUSxJQUFJLE1BQU0sUUFBUSxDQUFDO0FBRXJELGNBQVEsS0FBSyxHQUFHLEdBQUcsR0FBRyxHQUFHLEdBQUcsQ0FBQztBQUM3QixVQUFJLEtBQUssR0FBRyxHQUFHLEdBQUcsQ0FBQztBQUVuQixVQUFJLElBQUksTUFBTTtBQUNaLGNBQU0sSUFBSSxJQUFJO0FBQ2QsY0FBTSxJQUFJLElBQUk7QUFDZCxjQUFNLElBQUksSUFBSTtBQUNkLGNBQU0sSUFBSSxJQUFJO0FBRWQsZ0JBQVEsS0FBSyxHQUFHLEdBQUcsQ0FBQztBQUNwQixnQkFBUSxLQUFLLEdBQUcsR0FBRyxDQUFDO0FBQUEsTUFDdEI7QUFBQSxJQUNGO0FBRUEsVUFBTSxNQUFNLElBQVUscUJBQWU7QUFDckMsUUFBSSxhQUFhLFlBQVksSUFBVSw2QkFBdUIsV0FBVyxDQUFDLENBQUM7QUFDM0UsUUFBSSxhQUFhLFVBQVUsSUFBVSw2QkFBdUIsU0FBUyxDQUFDLENBQUM7QUFDdkUsUUFBSSxhQUFhLE1BQU0sSUFBVSw2QkFBdUIsS0FBSyxDQUFDLENBQUM7QUFDL0QsUUFBSSxTQUFTLE9BQU87QUFDcEIsUUFBSSxxQkFBcUI7QUFDekIsV0FBTztBQUFBLEVBQ1Q7QUFBQSxFQUVRLHVCQUE2QztBQUNuRCxVQUFNLE9BQU87QUFDYixVQUFNLE9BQU87QUFDYixVQUFNLE1BQU0sSUFBVSxvQkFBYyxNQUFNLE1BQU0sTUFBTSxJQUFJO0FBQzFELFFBQUksUUFBUSxDQUFDLEtBQUssS0FBSyxDQUFDO0FBRXhCLFVBQU0sTUFBTSxJQUFJLFdBQVc7QUFDM0IsYUFBUyxJQUFJLEdBQUcsSUFBSSxJQUFJLE9BQU8sS0FBSztBQUNsQyxZQUFNLElBQUksSUFBSSxLQUFLLENBQUM7QUFDcEIsWUFBTSxJQUFJLElBQUksS0FBSyxDQUFDO0FBQ3BCLFlBQU0sSUFBSSxLQUFLLHFCQUFxQixHQUFHLENBQUM7QUFDeEMsVUFBSSxLQUFLLEdBQUcsQ0FBQztBQUFBLElBQ2Y7QUFDQSxRQUFJLHFCQUFxQjtBQUN6QixXQUFPO0FBQUEsRUFDVDtBQUFBLEVBRVEsYUFBYSxHQUFXLEdBQW1CO0FBQ2pELFVBQU0sS0FBSyxLQUFLLElBQUksSUFBSSxRQUFRLEdBQUcsSUFBSSxLQUFLLElBQUksSUFBSSxRQUFRLEdBQUcsSUFBSTtBQUNuRSxVQUFNLEtBQUssS0FBSyxLQUFLLElBQUksS0FBSyxLQUFLLElBQUk7QUFDdkMsVUFBTSxLQUFLLEtBQUssSUFBSSxJQUFJLFFBQVEsSUFBSSxLQUFLLElBQUk7QUFFN0MsVUFBTSxTQUFTLEtBQUssTUFBTSxJQUFJLElBQUksSUFBSSxFQUFFO0FBQ3hDLFVBQU0sTUFBTSxLQUFLLElBQUksSUFBSSxTQUFTLE9BQU8sSUFBSTtBQUM3QyxXQUFPLE1BQU0sS0FBSyxLQUFLLEtBQUs7QUFBQSxFQUM5QjtBQUFBLEVBRU8scUJBQXFCLEdBQVcsR0FBbUI7QUFDeEQsVUFBTSxVQUFVLEtBQUssaUJBQWlCLEdBQUcsQ0FBQztBQUMxQyxVQUFNLE9BQU8sUUFBUTtBQUNyQixVQUFNLFFBQVEsUUFBUSxPQUFPLE1BQU0sSUFBSTtBQUd2QyxRQUFJLFFBQVEsS0FBSztBQUNmLGFBQU87QUFBQSxJQUNUO0FBQ0EsVUFBTSxRQUFRLEtBQUssYUFBYSxHQUFHLENBQUM7QUFDcEMsVUFBTSxRQUFRLEtBQUssSUFBSSxJQUFJLE9BQU8sT0FBTyxJQUFJO0FBQzdDLFVBQU0sU0FBUyxRQUFRLFNBQVMsSUFBSSxJQUFJO0FBQ3hDLFdBQWEsZ0JBQVUsS0FBSyxPQUFPLE9BQU8sTUFBTTtBQUFBLEVBQ2xEO0FBQUEsRUFFTyxpQkFBaUIsR0FBVyxHQUtqQztBQUNBLFFBQUksVUFBVTtBQUNkLFFBQUksYUFBYTtBQUVqQixVQUFNLFNBQVM7QUFDZixhQUFTLElBQUksR0FBRyxJQUFJLEtBQUssYUFBYSxLQUFLLFFBQVE7QUFDakQsWUFBTSxJQUFJLEtBQUssUUFBUSxDQUFDLEVBQUU7QUFDMUIsWUFBTUMsTUFBSyxJQUFJLEVBQUU7QUFDakIsWUFBTUMsTUFBSyxJQUFJLEVBQUU7QUFDakIsWUFBTSxLQUFLRCxNQUFLQSxNQUFLQyxNQUFLQTtBQUMxQixVQUFJLEtBQUssWUFBWTtBQUNuQixxQkFBYTtBQUNiLGtCQUFVO0FBQUEsTUFDWjtBQUFBLElBQ0Y7QUFFQSxRQUFJLFdBQVc7QUFDZixhQUFTLFNBQVMsQ0FBQyxRQUFRLFVBQVUsUUFBUSxVQUFVO0FBQ3JELFlBQU0sT0FBTyxVQUFVLFNBQVMsS0FBSyxlQUFlLEtBQUs7QUFDekQsWUFBTSxJQUFJLEtBQUssUUFBUSxHQUFHLEVBQUU7QUFDNUIsWUFBTUQsTUFBSyxJQUFJLEVBQUU7QUFDakIsWUFBTUMsTUFBSyxJQUFJLEVBQUU7QUFDakIsWUFBTSxLQUFLRCxNQUFLQSxNQUFLQyxNQUFLQTtBQUMxQixVQUFJLEtBQUssWUFBWTtBQUNuQixxQkFBYTtBQUNiLG1CQUFXO0FBQUEsTUFDYjtBQUFBLElBQ0Y7QUFFQSxVQUFNLFNBQVMsS0FBSyxRQUFRLFFBQVE7QUFDcEMsVUFBTSxLQUFLLElBQUksT0FBTyxNQUFNO0FBQzVCLFVBQU0sS0FBSyxJQUFJLE9BQU8sTUFBTTtBQUM1QixVQUFNLGdCQUFnQixLQUFLLE9BQU8sTUFBTSxJQUFJLEtBQUssT0FBTyxNQUFNO0FBQzlELFdBQU87QUFBQSxNQUNMO0FBQUEsTUFDQSxPQUFPO0FBQUEsTUFDUCxNQUFNLEtBQUssS0FBSyxVQUFVO0FBQUEsTUFDMUI7QUFBQSxJQUNGO0FBQUEsRUFDRjtBQUFBLEVBRU8sZUFBZSxHQUFtQjtBQUN2QyxVQUFNLFNBQVUsSUFBSSxJQUFLLEtBQUs7QUFDOUIsUUFBSSxVQUFVLGFBQWEsQ0FBQyxFQUFFO0FBQzlCLGVBQVcsUUFBUSxjQUFjO0FBQy9CLFVBQUksU0FBUyxLQUFLLEdBQUc7QUFDbkIsa0JBQVUsS0FBSztBQUFBLE1BQ2pCO0FBQUEsSUFDRjtBQUNBLFdBQU87QUFBQSxFQUNUO0FBQUEsRUFFTyxlQUFlLEdBQVcsZ0JBQWdCLEdBQThFO0FBQzdILFVBQU0sU0FBVSxJQUFJLElBQUssS0FBSztBQUM5QixVQUFNLFFBQVEsS0FBSyxNQUFNLFdBQVcsS0FBSztBQUN6QyxVQUFNLFVBQVUsS0FBSyxNQUFNLGFBQWEsS0FBSyxFQUFFLFVBQVU7QUFDekQsVUFBTSxRQUFRLElBQVUsY0FBUSxFQUFFLGFBQWEsU0FBUyxJQUFVLGNBQVEsR0FBRyxHQUFHLENBQUMsQ0FBQyxFQUFFLFVBQVU7QUFDOUYsVUFBTSxXQUFXLE1BQU0sTUFBTSxFQUFFLGdCQUFnQixPQUFPLGFBQWE7QUFDbkUsYUFBUyxJQUFJLEtBQUsscUJBQXFCLFNBQVMsR0FBRyxTQUFTLENBQUMsS0FBSyxLQUFLLElBQUksYUFBYSxLQUFLLGFBQWEsTUFBTSxPQUFPO0FBQ3ZILFdBQU8sRUFBRSxVQUFVLFNBQVMsTUFBTTtBQUFBLEVBQ3BDO0FBQ0Y7OztBQzlPTyxJQUFNLGFBQXlCO0FBQUEsRUFDcEM7QUFBQSxJQUNFLE9BQU87QUFBQSxJQUNQLFFBQVE7QUFBQSxJQUNSLFlBQVk7QUFBQSxJQUNaLE1BQU07QUFBQSxJQUNOLFNBQVM7QUFBQSxJQUNULFlBQVk7QUFBQSxJQUNaLFlBQVk7QUFBQSxJQUNaLFVBQVU7QUFBQSxJQUNWLFdBQVc7QUFBQSxFQUNiO0FBQUEsRUFDQTtBQUFBLElBQ0UsT0FBTztBQUFBLElBQ1AsUUFBUTtBQUFBLElBQ1IsWUFBWTtBQUFBLElBQ1osTUFBTTtBQUFBLElBQ04sU0FBUztBQUFBLElBQ1QsWUFBWTtBQUFBLElBQ1osWUFBWTtBQUFBLElBQ1osVUFBVTtBQUFBLElBQ1YsV0FBVztBQUFBLEVBQ2I7QUFBQSxFQUNBO0FBQUEsSUFDRSxPQUFPO0FBQUEsSUFDUCxRQUFRO0FBQUEsSUFDUixZQUFZO0FBQUEsSUFDWixNQUFNO0FBQUEsSUFDTixTQUFTO0FBQUEsSUFDVCxZQUFZO0FBQUEsSUFDWixZQUFZO0FBQUEsSUFDWixVQUFVO0FBQUEsSUFDVixXQUFXO0FBQUEsRUFDYjtBQUNGOzs7QUZ4Q08sSUFBTSxnQkFBTixNQUFvQjtBQUFBLEVBQ1QsT0FBTyxJQUFVLGFBQU07QUFBQSxFQUN2QixpQkFBaUIsSUFBVSxhQUFNO0FBQUEsRUFDMUMsV0FBVyxJQUFVLGVBQVE7QUFBQSxFQUM3QixVQUFVO0FBQUE7QUFBQSxFQUNWLFFBQVE7QUFBQTtBQUFBLEVBQ1IsWUFBWTtBQUFBLEVBQ1osT0FBTztBQUFBLEVBQ1AsU0FBUztBQUFBLEVBQ1QsWUFBWTtBQUFBLEVBQ1osV0FBVztBQUFBLEVBRVYsYUFBb0M7QUFBQSxFQUNwQyxZQUFtQztBQUFBLEVBQ25DLGlCQUF3QztBQUFBLEVBQ3hDLFlBQW1DO0FBQUEsRUFDbkMsYUFBMkIsQ0FBQztBQUFBLEVBQzVCLFlBQTBCLENBQUM7QUFBQSxFQUMzQjtBQUFBLEVBQ0Esa0JBQWtCLElBQVUsZ0JBQVM7QUFBQSxFQUVyQyxjQUFjO0FBQUEsRUFDZCxvQkFBb0I7QUFBQSxFQUNwQixZQUFZO0FBQUEsRUFDWixlQUFlO0FBQUEsRUFDZixjQUFjO0FBQUEsRUFDZCxZQUFZO0FBQUEsRUFDWixpQkFBaUI7QUFBQSxFQUNqQixlQUFlLElBQVUsZUFBUTtBQUFBLEVBRWpDO0FBQUEsRUFFUixZQUFZLE1BQWtCO0FBQzVCLFNBQUssT0FBTztBQUNaLFNBQUssS0FBSyxJQUFJLEtBQUssY0FBYztBQUdqQyxTQUFLLFlBQVksSUFBVSxpQkFBVSxVQUFVLEdBQUcsSUFBSSxLQUFLLEtBQUssS0FBSyxNQUFNLEdBQUc7QUFDOUUsU0FBSyxVQUFVLFNBQVMsSUFBSSxHQUFHLE1BQU0sS0FBSztBQUMxQyxTQUFLLGdCQUFnQixTQUFTLElBQUksR0FBRyxLQUFLLEdBQUc7QUFDN0MsU0FBSyxLQUFLLElBQUksS0FBSyxTQUFTO0FBQzVCLFNBQUssS0FBSyxJQUFJLEtBQUssZUFBZTtBQUNsQyxTQUFLLFVBQVUsU0FBUyxLQUFLO0FBQUEsRUFDL0I7QUFBQSxFQUVBLE1BQWEsT0FBc0I7QUFDakMsVUFBTSxTQUFTLElBQUksV0FBVztBQUM5QixVQUFNLE9BQU8sTUFBTSxPQUFPLFVBQVUsNkJBQTZCO0FBQ2pFLFVBQU0sUUFBUSxLQUFLO0FBR25CLFVBQU0sTUFBTSxJQUFVLFlBQUssRUFBRSxjQUFjLEtBQUs7QUFDaEQsVUFBTSxPQUFPLElBQVUsZUFBUTtBQUMvQixRQUFJLFFBQVEsSUFBSTtBQUNoQixRQUFJLEtBQUssSUFBSSxNQUFPO0FBQ2xCLFlBQU0sSUFBSSxPQUFPLEtBQUs7QUFDdEIsWUFBTSxNQUFNLGVBQWUsQ0FBQztBQUFBLElBQzlCO0FBQ0EsVUFBTSxZQUFZLElBQVUsWUFBSyxFQUFFLGNBQWMsS0FBSztBQUN0RCxVQUFNLFNBQVMsS0FBSyxVQUFVLElBQUk7QUFFbEMsVUFBTSxTQUFTLENBQUMsUUFBUTtBQUN0QixVQUFLLElBQW1CLFFBQVE7QUFDOUIsY0FBTSxPQUFPO0FBQ2IsYUFBSyxhQUFhO0FBQ2xCLGFBQUssZ0JBQWdCO0FBQ3JCLFlBQUksS0FBSyxLQUFLLFNBQVMsTUFBTSxHQUFHO0FBQzlCLGVBQUssV0FBVyxLQUFLLElBQUk7QUFBQSxRQUMzQixXQUFXLEtBQUssS0FBSyxTQUFTLEtBQUssR0FBRztBQUNwQyxlQUFLLFVBQVUsS0FBSyxJQUFJO0FBQUEsUUFDMUI7QUFBQSxNQUNGO0FBQ0EsVUFBSSxJQUFJLFNBQVMsYUFBYyxNQUFLLGFBQWE7QUFDakQsVUFBSSxJQUFJLFNBQVMsWUFBYSxNQUFLLFlBQVk7QUFDL0MsVUFBSSxJQUFJLFNBQVMsaUJBQWtCLE1BQUssaUJBQWlCO0FBQ3pELFVBQUksSUFBSSxTQUFTLGlCQUFrQixNQUFLLFlBQVk7QUFBQSxJQUN0RCxDQUFDO0FBRUQsU0FBSyxlQUFlLElBQUksS0FBSztBQUM3QixTQUFLLGlCQUFpQjtBQUN0QixTQUFLLGFBQWE7QUFBQSxFQUNwQjtBQUFBLEVBRU8sZUFBcUI7QUFFMUIsVUFBTSxRQUFRLEtBQUssS0FBSyxlQUFlLEdBQUssS0FBSztBQUNqRCxTQUFLLFNBQVMsS0FBSyxNQUFNLFFBQVE7QUFFakMsU0FBSyxVQUFVLEtBQUssTUFBTSxDQUFDLE1BQU0sUUFBUSxHQUFHLENBQUMsTUFBTSxRQUFRLENBQUM7QUFDNUQsU0FBSyxRQUFRO0FBQ2IsU0FBSyxPQUFPO0FBQ1osU0FBSyxTQUFTO0FBQ2QsU0FBSyxZQUFZO0FBQ2pCLFNBQUssWUFBWTtBQUNqQixTQUFLLGNBQWM7QUFDbkIsU0FBSyxvQkFBb0I7QUFDekIsU0FBSyxlQUFlO0FBQ3BCLFNBQUssWUFBWTtBQUNqQixTQUFLLGlCQUFpQjtBQUN0QixTQUFLLGFBQWEsSUFBSSxHQUFHLEdBQUcsQ0FBQztBQUM3QixTQUFLLFdBQVc7QUFDaEIsU0FBSyxpQkFBaUI7QUFDdEIsU0FBSyxjQUFjO0FBQUEsRUFDckI7QUFBQSxFQUVPLGVBQXdCO0FBQzdCLFFBQUksS0FBSyxhQUFhLFdBQVcsT0FBUSxRQUFPO0FBQ2hELFNBQUs7QUFDTCxTQUFLLGlCQUFpQjtBQUN0QixXQUFPO0FBQUEsRUFDVDtBQUFBLEVBRVEsbUJBQXlCO0FBQy9CLFVBQU0sT0FBTyxXQUFXLEtBQUssWUFBWSxDQUFDLEtBQUssV0FBVyxDQUFDO0FBQzNELGVBQVcsS0FBSyxLQUFLLFlBQVk7QUFDL0IsWUFBTSxNQUFNLEVBQUU7QUFDZCxVQUFJLEtBQUssT0FBTztBQUNkLFlBQUksTUFBTSxPQUFPLEtBQUssU0FBUztBQUFBLE1BQ2pDO0FBQUEsSUFDRjtBQUNBLGVBQVcsS0FBSyxLQUFLLFdBQVc7QUFDOUIsWUFBTSxNQUFNLEVBQUU7QUFDZCxVQUFJLEtBQUssT0FBTztBQUNkLFlBQUksTUFBTSxPQUFPLEtBQUssUUFBUTtBQUFBLE1BQ2hDO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7QUFBQSxFQUVPLGtCQUF3QjtBQUM3QixTQUFLLFFBQVEsS0FBSyxJQUFJLElBQUksS0FBSyxRQUFRLElBQUk7QUFDM0MsU0FBSyxpQkFBaUI7QUFDdEIsU0FBSyxTQUFTLEtBQUssSUFBSSxHQUFHLEtBQUssU0FBUyxDQUFDO0FBQUEsRUFDM0M7QUFBQSxFQUVPLGlCQUFpQixhQUFxQixhQUFxQixTQUFpQixTQUF1QjtBQUV4RyxTQUFLLFNBQVMsS0FBSztBQUNuQixTQUFLLFNBQVMsS0FBSztBQUVuQixTQUFLLFFBQVEsS0FBSyxJQUFJLE1BQU0sS0FBSyxJQUFJLEtBQUssUUFBUSxNQUFNLEdBQUcsQ0FBQztBQUM1RCxTQUFLLGFBQWEsSUFBSSxVQUFVLEtBQUssR0FBRyxVQUFVLEdBQUc7QUFDckQsU0FBSyxZQUFZO0FBQ2pCLFNBQUssaUJBQWlCO0FBQ3RCLFNBQUssU0FBUyxLQUFLLElBQUksR0FBRyxLQUFLLFNBQVMsRUFBRTtBQUFBLEVBQzVDO0FBQUEsRUFFTyxPQUNMLElBQ0EsU0FDQSxPQUNBLFNBQ0EsU0FDQSxnQkFDTTtBQUNOLFVBQU0sT0FBTyxXQUFXLEtBQUssWUFBWSxDQUFDLEtBQUssV0FBVyxDQUFDO0FBQzNELFVBQU0sV0FBVyxPQUFPLEtBQUs7QUFDN0IsVUFBTSxhQUFhO0FBRW5CLFFBQUksS0FBSyxZQUFZLEVBQUcsTUFBSyxZQUFZLEtBQUssSUFBSSxHQUFHLEtBQUssWUFBWSxFQUFFO0FBQ3hFLFFBQUksS0FBSyxpQkFBaUIsRUFBRyxNQUFLLGlCQUFpQixLQUFLLElBQUksR0FBRyxLQUFLLGlCQUFpQixFQUFFO0FBRXZGLFVBQU0sb0JBQW9CLEtBQUssWUFBWSxJQUFJLE1BQU0sV0FBVyxPQUFPLE1BQU07QUFDN0UsVUFBTSxpQkFBaUIsS0FBSyxZQUFZLElBQUksTUFBTSxRQUFRLE9BQU8sTUFBTTtBQUd2RSxVQUFNLGNBQW9CLGlCQUFVLEtBQUssR0FBSyxLQUFLLFNBQVMsT0FBTztBQUNuRSxVQUFNLFlBQVksT0FBTztBQUN6QixVQUFNLFlBQVksS0FBTztBQUV6QixRQUFJLEtBQUssT0FBTyxLQUFLLEtBQUssU0FBUyxHQUFHO0FBQ3BDLFVBQUksb0JBQW9CLE1BQU07QUFDNUIsYUFBSyxTQUFTLFlBQVksb0JBQW9CO0FBQUEsTUFDaEQsV0FBVyxvQkFBb0IsT0FBTztBQUNwQyxZQUFJLEtBQUssUUFBUSxLQUFLO0FBQ3BCLGVBQUssU0FBUyxZQUFZLG9CQUFvQjtBQUFBLFFBQ2hELE9BQU87QUFDTCxlQUFLLFNBQVMsSUFBTSxvQkFBb0I7QUFBQSxRQUMxQztBQUFBLE1BQ0YsT0FBTztBQUVMLGNBQU0sT0FBTyxLQUFLLEtBQUssS0FBSyxLQUFLLElBQUksS0FBSyxJQUFJLEtBQUssSUFBSSxLQUFLLEtBQUssR0FBRyxNQUFNLEVBQUU7QUFDNUUsYUFBSyxTQUFTO0FBQUEsTUFDaEI7QUFBQSxJQUNGLE9BQU87QUFFTCxZQUFNLE9BQU8sS0FBSyxLQUFLLEtBQUssS0FBSyxJQUFJLEtBQUssSUFBSSxLQUFLLElBQUksS0FBSyxLQUFLLEdBQUcsSUFBTSxFQUFFO0FBQzVFLFdBQUssU0FBUztBQUFBLElBQ2hCO0FBR0EsUUFBSSxLQUFLLFlBQVksS0FBSyxJQUFJLEtBQUssS0FBSyxJQUFJLEdBQUs7QUFDL0MsV0FBSyxTQUFTLEtBQUssSUFBSSxLQUFLLElBQUksS0FBSyxhQUFhLEtBQUssR0FBRztBQUMxRCxXQUFLLGdCQUFnQixLQUFLLElBQUksVUFBVSxFQUFFLElBQUksS0FBSyxhQUFhLE1BQU07QUFDdEUsV0FBSyxlQUFlO0FBQ3BCLFVBQUksS0FBSyxlQUFlLEdBQUc7QUFDekIsYUFBSyxjQUFjO0FBQ25CLHlCQUFpQjtBQUFBLE1BQ25CO0FBQUEsSUFDRixPQUFPO0FBQ0wsV0FBSyxjQUFjO0FBQUEsSUFDckI7QUFFQSxTQUFLLFFBQWMsaUJBQVUsTUFBTSxLQUFLLE9BQU8sWUFBWSxRQUFRO0FBR25FLFVBQU0sY0FBYyxLQUFLLElBQUksR0FBRyxLQUFLLElBQUksS0FBSyxLQUFLLElBQUksR0FBRztBQUMxRCxVQUFNLGNBQWMsS0FBSyxRQUFRLE9BQU8sS0FBSztBQUM3QyxVQUFNLFdBQVcsUUFBUSxNQUFNLE1BQU07QUFDckMsVUFBTSxjQUFjLENBQUMsaUJBQWlCLFdBQVcsY0FBYztBQUcvRCxVQUFNLFlBQWtCLGlCQUFVLEtBQUssR0FBSyxNQUFNLEtBQUssVUFBVSxLQUFLLE9BQU87QUFDN0UsU0FBSyxvQkFBMEIsaUJBQVUsS0FBSyxLQUFLLG1CQUFtQixhQUFhLEtBQUssSUFBSSxHQUFHLEtBQUssU0FBUyxDQUFDO0FBQzlHLFNBQUssZUFBcUIsaUJBQVUsS0FBSyxLQUFLLGNBQWMsR0FBRyxLQUFLLElBQUksR0FBRyxLQUFLLENBQUcsQ0FBQztBQUVwRixTQUFLLFlBQVksS0FBSyxvQkFBb0IsS0FBSyxnQkFBZ0I7QUFHL0QsVUFBTSxXQUFXLENBQUMsS0FBSyxJQUFJLEtBQUssT0FBTztBQUN2QyxVQUFNLFdBQVcsQ0FBQyxLQUFLLElBQUksS0FBSyxPQUFPO0FBQ3ZDLFVBQU0sV0FBVyxLQUFLLFFBQVE7QUFDOUIsU0FBSyxTQUFTLEtBQUssV0FBVyxXQUFXLEtBQUssYUFBYSxJQUFJO0FBQy9ELFNBQUssU0FBUyxLQUFLLFdBQVcsV0FBVyxLQUFLLGFBQWEsSUFBSTtBQUMvRCxTQUFLLGFBQWEsZUFBZSxLQUFLLElBQUksQ0FBQyxLQUFLLEdBQUcsQ0FBQztBQUNwRCxRQUFJLEtBQUssYUFBYSxTQUFTLElBQUksTUFBTTtBQUN2QyxXQUFLLGFBQWEsSUFBSSxHQUFHLEdBQUcsQ0FBQztBQUFBLElBQy9CO0FBQ0EsU0FBSyxhQUFhLEtBQUssSUFBSSxRQUFRO0FBR25DLFVBQU0sVUFBVSxLQUFLLEtBQUssaUJBQWlCLEtBQUssU0FBUyxHQUFHLEtBQUssU0FBUyxDQUFDO0FBQzNFLFFBQUksS0FBSyxJQUFJLFFBQVEsYUFBYSxJQUFJLGdCQUFnQjtBQUNwRCxZQUFNLGFBQWEsS0FBSyxLQUFLLFFBQVEsYUFBYSxJQUFJO0FBQ3RELFdBQUssU0FBUyxJQUFJLFFBQVEsT0FBTyxNQUFNLElBQUksUUFBUSxPQUFPLE1BQU0sSUFBSTtBQUNwRSxXQUFLLFNBQVMsSUFBSSxRQUFRLE9BQU8sTUFBTSxJQUFJLFFBQVEsT0FBTyxNQUFNLElBQUk7QUFDcEUsV0FBSyxTQUFTO0FBQUEsSUFDaEI7QUFHQSxRQUFJLEtBQUssSUFBSSxRQUFRLGFBQWEsSUFBSSxPQUFPLEtBQUssSUFBSSxLQUFLLEtBQUssSUFBSSxPQUFPLEtBQUssWUFBWSxHQUFHO0FBQzdGLFdBQUssU0FBUyxLQUFLLElBQUksTUFBTSxJQUFJLE1BQU0sRUFBRTtBQUFBLElBQzNDO0FBR0EsVUFBTSxVQUFVLEtBQUssS0FBSyxxQkFBcUIsS0FBSyxTQUFTLEdBQUcsS0FBSyxTQUFTLENBQUM7QUFDL0UsVUFBTSxZQUFZLEtBQUssSUFBSSxRQUFRLGFBQWEsS0FBSztBQUNyRCxTQUFLLFNBQVMsSUFBSSxXQUFXLFlBQVksT0FBTztBQUdoRCxRQUFJLEtBQUssSUFBSSxLQUFLLEtBQUssSUFBSSxLQUFLO0FBQzlCLFlBQU0sYUFBYSxPQUFRLEtBQUssSUFBSSxLQUFLLEtBQUssSUFBSSxXQUFZLFFBQVE7QUFDdEUsV0FBSyxPQUFPLEtBQUssSUFBSSxHQUFHLEtBQUssT0FBTyxTQUFTO0FBQUEsSUFDL0M7QUFDQSxVQUFNLG9CQUFvQixZQUFZLFNBQVMsT0FBTyxZQUFZLFFBQVEsT0FBTztBQUNqRixVQUFNLGVBQWUsT0FBUSxLQUFLLElBQUksS0FBSyxLQUFLLElBQUksV0FBWSxRQUFRLG9CQUFvQjtBQUM1RixTQUFLLFNBQVMsS0FBSyxJQUFJLEdBQUcsS0FBSyxTQUFTLFdBQVc7QUFHbkQsVUFBTSxhQUFtQixpQkFBVSxNQUFNLGlCQUFpQixPQUFPLGFBQWEsT0FBTyxJQUFJO0FBQ3pGLFNBQUssY0FBb0IsaUJBQVUsS0FBSyxLQUFLLGFBQWEsWUFBWSxLQUFLLElBQUksR0FBRyxLQUFLLENBQUMsQ0FBQztBQUV6RixTQUFLLGFBQWMsS0FBSyxRQUFRLE9BQVE7QUFDeEMsUUFBSSxLQUFLLFdBQVksTUFBSyxXQUFXLFNBQVMsSUFBSSxDQUFDLEtBQUs7QUFDeEQsUUFBSSxLQUFLLFVBQVcsTUFBSyxVQUFVLFNBQVMsSUFBSSxDQUFDLEtBQUs7QUFDdEQsUUFBSSxLQUFLLGdCQUFnQjtBQUN2QixXQUFLLGVBQWUsU0FBUyxJQUFVLGlCQUFVO0FBQUEsUUFDL0MsS0FBSyxlQUFlLFNBQVM7QUFBQSxRQUM3QixDQUFDLGlCQUFpQjtBQUFBLFFBQ2xCLEtBQUssSUFBSSxHQUFHLEtBQUssRUFBRTtBQUFBLE1BQ3JCO0FBQUEsSUFDRjtBQUNBLFFBQUksS0FBSyxXQUFXO0FBQ2xCLFlBQU0sVUFBVSxLQUFLLElBQUksV0FBVyxJQUFJLEtBQUssSUFBSSxLQUFLLEtBQUssSUFBSSxJQUFJLEtBQUssT0FBTyxLQUFLLElBQUksS0FBSyxLQUFLLElBQUk7QUFDdEcsV0FBSyxVQUFVLFNBQVMsSUFBSTtBQUM1QixXQUFLLFVBQVUsU0FBUyxJQUFJLEtBQUssSUFBSSxNQUFNLEtBQUssSUFBSSxLQUFLLEtBQUssSUFBSSxLQUFLO0FBQUEsSUFDekU7QUFHQSxVQUFNLGNBQWMsWUFBWSxRQUFRLE1BQU0sWUFBWSxTQUFTLEtBQUs7QUFDeEUsU0FBSyxVQUFVLFlBQWtCLGlCQUFVLEtBQUssS0FBSyxVQUFVLFdBQVcsYUFBYSxLQUFLLElBQUksR0FBRyxLQUFLLEdBQUcsQ0FBQztBQUU1RyxTQUFLLGNBQWMsT0FBTztBQUFBLEVBQzVCO0FBQUEsRUFFUSxjQUFjLFVBQVUsR0FBUztBQUN2QyxTQUFLLEtBQUssU0FBUyxLQUFLLEtBQUssUUFBUTtBQUNyQyxTQUFLLEtBQUssU0FBUyxJQUFJLEtBQUs7QUFDNUIsVUFBTSxZQUFZLEtBQUssaUJBQWlCLElBQUksS0FBSyxJQUFJLEtBQUssaUJBQWlCLEVBQUUsSUFBSSxPQUFPLEtBQUssaUJBQWlCO0FBQzlHLFNBQUssZUFBZSxTQUFTLElBQUksQ0FBQyxLQUFLLGNBQWM7QUFFckQsVUFBTSxVQUFVLEtBQUssaUJBQWlCLE9BQU8sS0FBSyxLQUFNLEtBQUssaUJBQWlCLFFBQVEsT0FBUSxLQUFLLEVBQUUsSUFBSSxPQUFPO0FBQ2hILFVBQU0sTUFBTSxLQUFLLElBQUksS0FBSyxLQUFLLElBQUksTUFBTSxLQUFLLElBQUksVUFBVSxFQUFFLElBQUksUUFBUSxLQUFLLElBQUksVUFBVSxDQUFDLElBQUk7QUFDbEcsU0FBSyxlQUFlLFNBQVMsSUFBSSxNQUFNO0FBQUEsRUFDekM7QUFBQSxFQUVPLGNBQXNCO0FBQzNCLFdBQU8sS0FBSyxNQUFNLEtBQUssSUFBSSxLQUFLLEtBQUssSUFBSSxHQUFHO0FBQUEsRUFDOUM7QUFDRjs7O0FHaFRBLElBQU0saUJBQThDO0FBQUEsRUFDbEQsT0FBTztBQUFBLEVBQ1AsTUFBTTtBQUFBLEVBQ04sS0FBSztBQUNQO0FBU08sSUFBTSxVQUFOLE1BQWM7QUFBQSxFQUNYLFVBQVUsU0FBUyxlQUFlLFVBQVU7QUFBQSxFQUM1QyxjQUFjLFNBQVMsZUFBZSxjQUFjO0FBQUEsRUFDcEQsaUJBQWlCLFNBQVMsZUFBZSxpQkFBaUI7QUFBQSxFQUMxRCxpQkFBaUIsU0FBUyxlQUFlLGlCQUFpQjtBQUFBLEVBRTFELFVBQVUsU0FBUyxlQUFlLFVBQVU7QUFBQSxFQUM1QyxZQUFZLFNBQVMsZUFBZSxZQUFZO0FBQUEsRUFDaEQsV0FBVyxTQUFTLGVBQWUsV0FBVztBQUFBLEVBQzlDLFVBQVUsU0FBUyxlQUFlLFVBQVU7QUFBQSxFQUM1QyxjQUFjLFNBQVMsZUFBZSxjQUFjO0FBQUEsRUFDcEQsWUFBWSxTQUFTLGVBQWUsWUFBWTtBQUFBLEVBQ2hELGNBQWMsU0FBUyxlQUFlLGNBQWM7QUFBQSxFQUNwRCxXQUFXLFNBQVMsZUFBZSxXQUFXO0FBQUEsRUFDOUMsV0FBVyxTQUFTLGVBQWUsV0FBVztBQUFBLEVBRTlDLFVBQVUsU0FBUyxlQUFlLFVBQVU7QUFBQSxFQUM1QyxhQUFhLFNBQVMsZUFBZSxhQUFhO0FBQUEsRUFDbEQsZUFBZSxTQUFTLGVBQWUsZUFBZTtBQUFBLEVBQ3RELGFBQWEsU0FBUyxlQUFlLGFBQWE7QUFBQSxFQUVsRCxXQUFXLFNBQVMsZUFBZSxXQUFXO0FBQUEsRUFDOUMsVUFBVSxTQUFTLGVBQWUsVUFBVTtBQUFBLEVBQzVDLFlBQVksU0FBUyxlQUFlLFlBQVk7QUFBQSxFQUNoRCxVQUFVLFNBQVMsZUFBZSxVQUFVO0FBQUEsRUFFNUMsV0FBVyxTQUFTLGVBQWUsV0FBVztBQUFBLEVBQzlDLGFBQWEsU0FBUyxlQUFlLGFBQWE7QUFBQSxFQUVsRCxhQUFhO0FBQUEsRUFFckIsWUFBWSxXQUF5QjtBQUNuQyxTQUFLLFNBQVMsaUJBQWlCLFNBQVMsTUFBTSxVQUFVLFFBQVEsQ0FBQztBQUNqRSxTQUFLLFdBQVcsaUJBQWlCLFNBQVMsTUFBTSxVQUFVLFVBQVUsQ0FBQztBQUNyRSxTQUFLLFdBQVcsaUJBQWlCLFNBQVMsTUFBTSxVQUFVLGNBQWMsQ0FBQztBQUN6RSxTQUFLLFFBQVEsaUJBQWlCLFNBQVMsTUFBTSxVQUFVLGFBQWEsQ0FBQztBQUFBLEVBQ3ZFO0FBQUEsRUFFTyxVQUFVLFNBQWlCLE9BQWtCLFVBQVUsV0FBVyxLQUFXO0FBQ2xGLFNBQUssWUFBWSxjQUFjO0FBQy9CLFNBQUssWUFBWSxVQUFVLE9BQU8sUUFBUSxPQUFPO0FBQ2pELFFBQUksU0FBUyxPQUFRLE1BQUssWUFBWSxVQUFVLElBQUksTUFBTTtBQUMxRCxRQUFJLFNBQVMsUUFBUyxNQUFLLFlBQVksVUFBVSxJQUFJLE9BQU87QUFDNUQsU0FBSyxZQUFZLFVBQVUsSUFBSSxTQUFTO0FBQ3hDLFNBQUssYUFBYTtBQUFBLEVBQ3BCO0FBQUEsRUFFTyxZQUFZLElBQWtCO0FBQ25DLFFBQUksS0FBSyxhQUFhLEdBQUc7QUFDdkIsV0FBSyxjQUFjO0FBQ25CLFVBQUksS0FBSyxjQUFjLEdBQUc7QUFDeEIsYUFBSyxZQUFZLFVBQVUsT0FBTyxTQUFTO0FBQUEsTUFDN0M7QUFBQSxJQUNGO0FBQUEsRUFDRjtBQUFBLEVBRU8sYUFBYSxPQUFzQjtBQUN4QyxTQUFLLFFBQVEsY0FBYyxRQUFRLGNBQU87QUFBQSxFQUM1QztBQUFBLEVBRU8sYUFBYSxVQUFrQixPQUFnQztBQUNwRSxTQUFLLGVBQWUsY0FBYztBQUNsQyxTQUFLLFNBQVMsY0FBYyxPQUFPLE1BQU0sS0FBSztBQUM5QyxTQUFLLFFBQVEsY0FBYyxPQUFPLE1BQU0sU0FBUztBQUNqRCxTQUFLLFVBQVUsY0FBYyxHQUFHLE1BQU0sT0FBTyxXQUFXO0FBQ3hELFNBQUssUUFBUSxjQUFjLEdBQUcsTUFBTSxPQUFPLFdBQVcsUUFBUSxDQUFDLENBQUM7QUFDaEUsU0FBSyxlQUFlLFVBQVUsT0FBTyxRQUFRO0FBQUEsRUFDL0M7QUFBQSxFQUVPLEtBQUssT0FBZ0M7QUFDMUMsVUFBTSxVQUFVLE1BQU0sV0FBVztBQUNqQyxVQUFNLGFBQWEsTUFBTSxXQUFXO0FBRXBDLFNBQUssWUFBWSxVQUFVLE9BQU8sVUFBVSxDQUFDLE9BQU87QUFDcEQsU0FBSyxRQUFRLFVBQVUsT0FBTyxjQUFjLE9BQU87QUFDbkQsUUFBSSxDQUFDLFlBQVk7QUFDZixXQUFLLGVBQWUsVUFBVSxJQUFJLFFBQVE7QUFBQSxJQUM1QztBQUVBLFVBQU0sSUFBSSxNQUFNO0FBQ2hCLFVBQU0sVUFBVSxLQUFLLElBQUksR0FBRyxLQUFLLElBQUksS0FBSyxFQUFFLElBQUksQ0FBQztBQUNqRCxVQUFNLFlBQVksS0FBSyxJQUFJLEdBQUcsS0FBSyxJQUFJLEtBQUssRUFBRSxNQUFNLENBQUM7QUFFckQsU0FBSyxRQUFRLE1BQU0sUUFBUSxHQUFHLFFBQVEsUUFBUSxDQUFDLENBQUM7QUFDaEQsU0FBSyxRQUFRLFVBQVUsT0FBTyxPQUFPLFVBQVUsRUFBRTtBQUNqRCxTQUFLLFVBQVUsTUFBTSxRQUFRLEdBQUcsVUFBVSxRQUFRLENBQUMsQ0FBQztBQUNwRCxTQUFLLFVBQVUsVUFBVSxPQUFPLE9BQU8sWUFBWSxFQUFFO0FBRXJELFNBQUssU0FBUyxjQUFjLE9BQU8sRUFBRSxRQUFRO0FBQzdDLFNBQUssUUFBUSxjQUFjLEdBQUcsRUFBRSxXQUFXLFFBQVEsQ0FBQyxDQUFDO0FBQ3JELFNBQUssWUFBWSxjQUFjLGVBQWUsTUFBTSxPQUFPO0FBQzNELFNBQUssVUFBVSxjQUFjLEVBQUU7QUFDL0IsU0FBSyxTQUFTLGNBQWMsT0FBTyxFQUFFLE1BQU07QUFDM0MsU0FBSyxTQUFTLGNBQWMsT0FBTyxNQUFNLEtBQUs7QUFHOUMsVUFBTSxjQUFjLFdBQVcsRUFBRSxZQUFZLENBQUMsS0FBSyxXQUFXLENBQUM7QUFDL0QsVUFBTSxXQUFXLFdBQVcsRUFBRSxTQUFTO0FBQ3ZDLFFBQUksVUFBVTtBQUNaLFlBQU0sU0FBUyxFQUFFLFVBQVUsU0FBUztBQUNwQyxXQUFLLGFBQWEsY0FBYyx5QkFBVSxFQUFFLFNBQVMsV0FBTSxTQUFTLE1BQU0sY0FBTyxTQUFTLElBQUk7QUFDOUYsV0FBSyxXQUFXLGNBQWMsU0FDMUIsb0ZBQ0Esc0dBQW9CLFNBQVMsT0FBTyxFQUFFLE1BQU07QUFDaEQsV0FBSyxXQUFXLFdBQVcsQ0FBQztBQUM1QixXQUFLLFdBQVcsVUFBVSxPQUFPLFNBQVMsTUFBTTtBQUFBLElBQ2xELE9BQU87QUFDTCxXQUFLLGFBQWEsY0FBYyx5QkFBVSxZQUFZLEtBQUssSUFBSSxZQUFZLE1BQU07QUFDakYsV0FBSyxXQUFXLGNBQWM7QUFDOUIsV0FBSyxXQUFXLFdBQVc7QUFDM0IsV0FBSyxXQUFXLFVBQVUsT0FBTyxPQUFPO0FBQUEsSUFDMUM7QUFBQSxFQUNGO0FBQ0Y7OztBQ2hJQSxJQUFNLFdBQVc7QUFFakIsSUFBTSxlQUF5QjtBQUFBLEVBQzdCLGVBQWU7QUFBQSxFQUNmLFdBQVc7QUFBQSxFQUNYLGdCQUFnQjtBQUFBLEVBQ2hCLE9BQU87QUFDVDtBQUVBLElBQU0saUJBQWlCLG9CQUFJLElBQW9CO0FBRS9DLFNBQVMsb0JBQXFDO0FBQzVDLE1BQUk7QUFDRixVQUFNLE1BQU0sT0FBTyxjQUFjLFFBQVEsUUFBUSxLQUFLLGVBQWUsSUFBSSxRQUFRO0FBQ2pGLFFBQUksQ0FBQyxJQUFLLFFBQU87QUFDakIsV0FBTyxLQUFLLE1BQU0sR0FBRztBQUFBLEVBQ3ZCLFFBQVE7QUFDTixVQUFNLE1BQU0sZUFBZSxJQUFJLFFBQVE7QUFDdkMsV0FBTyxNQUFPLEtBQUssTUFBTSxHQUFHLElBQWlCO0FBQUEsRUFDL0M7QUFDRjtBQUVBLFNBQVMsbUJBQW1CLE1BQXNCO0FBQ2hELFFBQU0sYUFBYSxLQUFLLFVBQVUsSUFBSTtBQUN0QyxpQkFBZSxJQUFJLFVBQVUsVUFBVTtBQUN2QyxNQUFJO0FBQ0YsV0FBTyxjQUFjLFFBQVEsVUFBVSxVQUFVO0FBQUEsRUFDbkQsUUFBUTtBQUFBLEVBRVI7QUFDRjtBQUVBLFNBQVMsWUFBWSxLQUF3QjtBQUMzQyxNQUFJLENBQUMsT0FBTyxPQUFPLFFBQVEsVUFBVTtBQUNuQyxXQUFPLEVBQUUsR0FBRyxhQUFhO0FBQUEsRUFDM0I7QUFDQSxRQUFNLE1BQU07QUFDWixTQUFPO0FBQUEsSUFDTCxlQUFlO0FBQUEsSUFDZixXQUFXLE9BQU8sU0FBUyxJQUFJLFNBQVMsSUFBSSxLQUFLLElBQUksR0FBRyxPQUFPLElBQUksU0FBUyxDQUFDLElBQUk7QUFBQSxJQUNqRixnQkFBZ0IsT0FBTyxTQUFTLElBQUksY0FBYyxJQUFJLEtBQUssSUFBSSxHQUFHLE9BQU8sSUFBSSxjQUFjLENBQUMsSUFBSTtBQUFBLElBQ2hHLE9BQU8sUUFBUSxJQUFJLEtBQUs7QUFBQSxFQUMxQjtBQUNGO0FBRUEsZUFBc0IsZUFBa0M7QUFDdEQsUUFBTSxVQUFVLE9BQU8sWUFBWTtBQUNuQyxNQUFJLFNBQVM7QUFDWCxRQUFJO0FBQ0YsWUFBTSxTQUFTLE1BQU0sUUFBUSxLQUFLO0FBQUEsUUFDaEMsUUFBUSxJQUFjLFFBQVE7QUFBQSxRQUM5QixJQUFJLFFBQWMsQ0FBQyxZQUFZLFdBQVcsTUFBTSxRQUFRLElBQUksR0FBRyxHQUFHLENBQUM7QUFBQSxNQUNyRSxDQUFDO0FBQ0QsYUFBTyxZQUFZLE1BQU07QUFBQSxJQUMzQixRQUFRO0FBQ04sYUFBTyxFQUFFLEdBQUcsYUFBYTtBQUFBLElBQzNCO0FBQUEsRUFDRjtBQUNBLFNBQU8sWUFBWSxrQkFBa0IsQ0FBQztBQUN4QztBQUVBLGVBQXNCLGdCQUFnQixNQUErQjtBQUNuRSxRQUFNLFFBQVEsWUFBWSxJQUFJO0FBQzlCLFFBQU0sVUFBVSxPQUFPLFlBQVk7QUFDbkMsTUFBSSxTQUFTO0FBQ1gsUUFBSTtBQUNGLFlBQU0sUUFBUSxJQUFJLFVBQVUsS0FBSztBQUNqQztBQUFBLElBQ0YsUUFBUTtBQUFBLElBRVI7QUFBQSxFQUNGO0FBQ0EscUJBQW1CLEtBQUs7QUFDMUI7QUFFTyxTQUFTLGlCQUFpQixRQUFvQztBQUNuRSxRQUFNLFVBQVUsT0FBTyxZQUFZO0FBQ25DLE1BQUksU0FBUyxZQUFZO0FBQ3ZCLFdBQU8sUUFBUSxXQUFXLE9BQU8sRUFBRSxDQUFDLFFBQVEsR0FBRyxZQUFZLE9BQU8sQ0FBQyxFQUFFLElBQUk7QUFBQSxNQUN2RSxZQUFZO0FBQUEsSUFDZCxDQUFDO0FBQUEsRUFDSDtBQUNBLFNBQU8sTUFBTTtBQUFBLEVBQUM7QUFDaEI7QUFFTyxTQUFTLGlCQUFpQixRQUF1QjtBQUN0RCxNQUFJLENBQUMsUUFBUTtBQUNYLFdBQU8sWUFBWSxTQUFTLFlBQVksSUFBSTtBQUM1QztBQUFBLEVBQ0Y7QUFDQSxTQUFPLFlBQVksU0FBUyxZQUFZO0FBQUEsSUFDdEMsTUFBTTtBQUFBLElBQ04sR0FBRyxFQUFFLE9BQU8sZ0JBQU0sS0FBSyxRQUFRO0FBQUEsSUFDL0IsR0FBRyxFQUFFLE9BQU8sZ0JBQU0sS0FBSyxJQUFJO0FBQUEsRUFDN0IsQ0FBQztBQUNIOzs7QUNqR0EsWUFBWUMsWUFBVztBQUN2QixTQUFTLGNBQUFDLG1CQUFrQjtBQW9EM0IsSUFBTSxvQkFXQTtBQUFBLEVBQ0o7QUFBQSxJQUNFLE1BQU07QUFBQSxJQUNOLEtBQUs7QUFBQSxJQUNMLGNBQWM7QUFBQSxJQUNkLFdBQVc7QUFBQSxJQUNYLFlBQVk7QUFBQSxJQUNaLGFBQWE7QUFBQSxJQUNiLFlBQVk7QUFBQSxJQUNaLFlBQVk7QUFBQSxJQUNaLFlBQVk7QUFBQSxJQUNaLFNBQVMsQ0FBQyxVQUFVLFNBQVUsVUFBVSxTQUFVLFFBQVE7QUFBQSxFQUM1RDtBQUFBLEVBQ0E7QUFBQSxJQUNFLE1BQU07QUFBQSxJQUNOLEtBQUs7QUFBQSxJQUNMLGNBQWM7QUFBQSxJQUNkLFdBQVc7QUFBQSxJQUNYLFlBQVk7QUFBQSxJQUNaLGFBQWE7QUFBQSxJQUNiLFlBQVk7QUFBQSxJQUNaLFlBQVk7QUFBQSxJQUNaLFlBQVk7QUFBQSxJQUNaLFNBQVMsQ0FBQyxVQUFVLFVBQVUsVUFBVSxRQUFRO0FBQUEsRUFDbEQ7QUFBQSxFQUNBO0FBQUEsSUFDRSxNQUFNO0FBQUEsSUFDTixLQUFLO0FBQUEsSUFDTCxjQUFjO0FBQUEsSUFDZCxXQUFXO0FBQUEsSUFDWCxZQUFZO0FBQUEsSUFDWixhQUFhO0FBQUEsSUFDYixZQUFZO0FBQUEsSUFDWixZQUFZO0FBQUEsSUFDWixZQUFZO0FBQUEsSUFDWixTQUFTLENBQUMsU0FBVSxVQUFVLFVBQVUsT0FBUTtBQUFBLEVBQ2xEO0FBQ0Y7QUFHQSxJQUFNLHVCQUF1QjtBQUV0QixJQUFNLHdCQUFOLE1BQTRCO0FBQUEsRUFDakIsUUFBUSxJQUFVLGFBQU07QUFBQSxFQUN4QixXQUE4QixDQUFDO0FBQUEsRUFFdkM7QUFBQSxFQUNBLFNBQVMsSUFBSUEsWUFBVztBQUFBLEVBQ3hCLGFBQWlDLENBQUM7QUFBQSxFQUNsQztBQUFBLEVBQ0E7QUFBQSxFQUVBLGlCQUFpQjtBQUFBLEVBQ2pCLGNBQWM7QUFBQSxFQUV0QixZQUFZLE1BQWtCO0FBQzVCLFNBQUssT0FBTztBQUVaLFNBQUssVUFBVSxJQUFVLG9CQUFhLE1BQU0sS0FBSyxJQUFJLEdBQUcsSUFBSTtBQUU1RCxTQUFLLFFBQVEsVUFBVSxHQUFHLE1BQU0sQ0FBQztBQUNqQyxTQUFLLFFBQVEsUUFBUSxLQUFLLEtBQUssQ0FBQztBQUdoQyxVQUFNLFNBQVMsU0FBUyxjQUFjLFFBQVE7QUFDOUMsV0FBTyxRQUFRO0FBQ2YsV0FBTyxTQUFTO0FBQ2hCLFVBQU0sTUFBTSxPQUFPLFdBQVcsSUFBSTtBQUNsQyxVQUFNLE9BQU8sSUFBSSxxQkFBcUIsR0FBRyxHQUFHLEdBQUcsRUFBRTtBQUNqRCxTQUFLLGFBQWEsR0FBSywyQkFBMkI7QUFDbEQsU0FBSyxhQUFhLE1BQU0sMkJBQTJCO0FBQ25ELFNBQUssYUFBYSxNQUFNLDJCQUEyQjtBQUNuRCxTQUFLLGFBQWEsR0FBSywwQkFBMEI7QUFDakQsUUFBSSxZQUFZO0FBQ2hCLFFBQUksU0FBUyxHQUFHLEdBQUcsSUFBSSxFQUFFO0FBQ3pCLFNBQUssVUFBVSxJQUFVLHFCQUFjLE1BQU07QUFDN0MsU0FBSyxRQUFRLGFBQW1CO0FBQUEsRUFDbEM7QUFBQSxFQUVBLE1BQWEsT0FBc0I7QUFDakMsVUFBTSxTQUFTLE1BQU0sUUFBUTtBQUFBLE1BQzNCLGtCQUFrQixJQUFJLE9BQU8sUUFBUTtBQUNuQyxjQUFNLE9BQU8sTUFBTSxLQUFLLE9BQU8sVUFBVSxJQUFJLEdBQUc7QUFDaEQsY0FBTSxRQUFRLEtBQUs7QUFDbkIsY0FBTSxNQUFNLElBQVUsWUFBSyxFQUFFLGNBQWMsS0FBSztBQUNoRCxjQUFNLE9BQU8sSUFBVSxlQUFRO0FBQy9CLFlBQUksUUFBUSxJQUFJO0FBQ2hCLFlBQUksS0FBSyxJQUFJLE1BQU87QUFDbEIsZ0JBQU0sUUFBUSxJQUFJLGVBQWUsS0FBSztBQUN0QyxnQkFBTSxNQUFNLGVBQWUsS0FBSztBQUFBLFFBQ2xDO0FBQ0EsY0FBTSxZQUFZLElBQVUsWUFBSyxFQUFFLGNBQWMsS0FBSztBQUN0RCxjQUFNLFNBQVMsS0FBSyxVQUFVLElBQUk7QUFDbEMsY0FBTSxTQUFTLENBQUMsVUFBVTtBQUN4QixjQUFLLE1BQXFCLFFBQVE7QUFDaEMsa0JBQU0sYUFBYTtBQUNuQixrQkFBTSxnQkFBZ0I7QUFBQSxVQUN4QjtBQUFBLFFBQ0YsQ0FBQztBQUNELGVBQU87QUFBQSxVQUNMLE1BQU0sSUFBSTtBQUFBLFVBQ1Y7QUFBQSxVQUNBLFdBQVcsSUFBSTtBQUFBLFVBQ2YsWUFBWSxJQUFJO0FBQUEsVUFDaEIsYUFBYSxJQUFJO0FBQUEsVUFDakIsWUFBWSxJQUFJO0FBQUEsVUFDaEIsWUFBWSxJQUFJO0FBQUEsVUFDaEIsWUFBWSxJQUFJO0FBQUEsVUFDaEIsU0FBUyxJQUFJO0FBQUEsUUFDZjtBQUFBLE1BQ0YsQ0FBQztBQUFBLElBQ0g7QUFDQSxTQUFLLGFBQWE7QUFBQSxFQUNwQjtBQUFBLEVBRU8sUUFBYztBQUNuQixlQUFXLEtBQUssS0FBSyxVQUFVO0FBQzdCLFdBQUssZUFBZSxDQUFDO0FBQUEsSUFDdkI7QUFDQSxTQUFLLFNBQVMsU0FBUztBQUN2QixTQUFLLGlCQUFpQjtBQUN0QixTQUFLLGNBQWM7QUFBQSxFQUNyQjtBQUFBLEVBRVEsZUFBZSxHQUEwQjtBQUMvQyxTQUFLLE1BQU0sT0FBTyxFQUFFLElBQUk7QUFDeEIsZUFBVyxRQUFRLEVBQUUsV0FBVztBQUM5QixNQUFDLEtBQUssU0FBNEIsUUFBUTtBQUFBLElBQzVDO0FBQ0EsZUFBVyxPQUFPLEVBQUUsZUFBZTtBQUNqQyxVQUFJLFFBQVE7QUFBQSxJQUNkO0FBQUEsRUFDRjtBQUFBLEVBRU8sYUFBYSxTQUFpQixjQUFjLEtBQUssZUFBZ0Q7QUFDdEcsUUFBSSxLQUFLLFdBQVcsV0FBVyxFQUFHLFFBQU87QUFFekMsVUFBTSxXQUNKLGtCQUFrQixVQUNaLGdCQUFnQixLQUFLLFdBQVcsU0FBVSxLQUFLLFdBQVcsVUFBVSxLQUFLLFdBQVcsU0FDdEYsS0FBSyxnQkFBZ0IsS0FBSyxXQUFXO0FBQzNDLFVBQU0sUUFBUSxLQUFLLFdBQVcsUUFBUTtBQUV0QyxVQUFNLFdBQVksVUFBVSxjQUFjLEtBQUssS0FBSyxlQUFlLElBQUssS0FBSztBQUU3RSxRQUFJLGtCQUFrQixRQUFXO0FBQy9CLGlCQUFXLFlBQVksS0FBSyxVQUFVO0FBQ3BDLGNBQU0sS0FBSyxLQUFLLEtBQU8sU0FBUyxRQUFRLFNBQVMsT0FBTyxJQUFLLEdBQUk7QUFDakUsWUFBSSxLQUFLLEtBQUssS0FBSyxjQUFjLEtBQUs7QUFDcEMsaUJBQU87QUFBQSxRQUNUO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFFQSxVQUFNLE9BQU8sSUFBVSxhQUFNO0FBQzdCLFNBQUssU0FBUyxRQUFRO0FBRXRCLFVBQU0sUUFBUSxNQUFNLE1BQU0sTUFBTSxJQUFJO0FBQ3BDLFVBQU0sVUFBVSxNQUFNLFFBQVEsS0FBSyxNQUFNLEtBQUssT0FBTyxJQUFJLE1BQU0sUUFBUSxNQUFNLENBQUM7QUFDOUUsVUFBTSxTQUEyQixDQUFDO0FBQ2xDLFVBQU0sZ0JBQThDLENBQUM7QUFFckQsVUFBTSxTQUFTLENBQUMsUUFBUTtBQUN0QixVQUFJLElBQUksU0FBUyxjQUFjLElBQUksU0FBUyxjQUFjLElBQUksU0FBUyxjQUFjLElBQUksU0FBUyxZQUFZO0FBQzVHLGVBQU8sS0FBSyxHQUFHO0FBQUEsTUFDakI7QUFDQSxVQUFLLElBQW1CLFFBQVE7QUFDOUIsY0FBTSxPQUFPO0FBQ2IsY0FBTSxNQUFNLEtBQUs7QUFDakIsWUFBSSxPQUFPLElBQUksU0FBUyxhQUFhO0FBQ25DLGdCQUFNLFlBQVksSUFBSSxNQUFNO0FBQzVCLG9CQUFVLE1BQU0sT0FBTyxPQUFPO0FBQzlCLGVBQUssV0FBVztBQUFBLFFBQ2xCLFdBQVcsT0FBTyxJQUFJLFNBQVMsZ0JBQWdCO0FBQzdDLGdCQUFNLFlBQVksSUFBSSxNQUFNO0FBQzVCLG9CQUFVLFNBQVMsT0FBTyxRQUFRO0FBQ2xDLG9CQUFVLG9CQUFvQjtBQUM5QixlQUFLLFdBQVc7QUFDaEIsd0JBQWMsS0FBSyxTQUFTO0FBQUEsUUFDOUI7QUFBQSxNQUNGO0FBQUEsSUFDRixDQUFDO0FBRUQsU0FBSyxJQUFJLEtBQUs7QUFHZCxVQUFNLFlBQTBCLENBQUM7QUFDakMsZUFBVyxRQUFRLENBQUMsSUFBSSxDQUFDLEdBQUc7QUFDMUIsWUFBTSxVQUFVLElBQVUseUJBQWtCO0FBQUEsUUFDMUMsT0FBTztBQUFBLFFBQ1AsS0FBSyxLQUFLO0FBQUEsUUFDVixhQUFhO0FBQUEsUUFDYixTQUFTO0FBQUEsUUFDVCxVQUFnQjtBQUFBLFFBQ2hCLFlBQVk7QUFBQSxRQUNaLE1BQVk7QUFBQSxNQUNkLENBQUM7QUFDRCxZQUFNLE9BQU8sSUFBVSxZQUFLLEtBQUssU0FBUyxPQUFPO0FBQ2pELFdBQUssU0FBUyxJQUFJLE9BQU8sTUFBTSxZQUFZLE1BQU0sWUFBWSxNQUFNLGFBQWEsSUFBSTtBQUNwRixXQUFLLFNBQVMsSUFBSTtBQUNsQixXQUFLLFVBQVU7QUFDZixXQUFLLElBQUksSUFBSTtBQUNiLGdCQUFVLEtBQUssSUFBSTtBQUFBLElBQ3JCO0FBRUEsVUFBTSxVQUFVLHdCQUF3QixLQUFLLE9BQU8sSUFBSSxPQUFPO0FBQy9ELFVBQU0sWUFBWSxNQUFNLEtBQUssT0FBTyxJQUFJO0FBRXhDLFVBQU0sVUFBMkI7QUFBQSxNQUMvQixNQUFNLE1BQU07QUFBQSxNQUNaO0FBQUEsTUFDQTtBQUFBLE1BQ0E7QUFBQSxNQUNBO0FBQUEsTUFDQTtBQUFBLE1BQ0EsT0FBTztBQUFBLE1BQ1A7QUFBQSxNQUNBO0FBQUEsTUFDQSxjQUFjO0FBQUEsTUFDZCxXQUFXLE1BQU07QUFBQSxNQUNqQixZQUFZLE1BQU07QUFBQSxNQUNsQixhQUFhLE1BQU07QUFBQSxNQUNuQixXQUFXO0FBQUEsTUFDWCxVQUFVLElBQVUsZUFBUTtBQUFBLE1BQzVCLFNBQVMsSUFBVSxlQUFRLEdBQUcsR0FBRyxDQUFDO0FBQUEsTUFDbEMsT0FBTyxJQUFVLGVBQVEsSUFBSSxHQUFHLENBQUM7QUFBQSxNQUNqQyxhQUFhO0FBQUEsTUFDYixZQUFZO0FBQUEsTUFDWixZQUFZO0FBQUEsTUFDWixVQUFVLEtBQUssT0FBTyxJQUFJLEtBQUssS0FBSztBQUFBLElBQ3RDO0FBRUEsU0FBSyxxQkFBcUIsU0FBUyxDQUFDO0FBQ3BDLFNBQUssTUFBTSxJQUFJLElBQUk7QUFDbkIsU0FBSyxTQUFTLEtBQUssT0FBTztBQUMxQixXQUFPO0FBQUEsRUFDVDtBQUFBLEVBRU8sc0JBQXNCLFNBQThCO0FBQ3pELGVBQVcsS0FBSyxLQUFLLFVBQVU7QUFDN0IsVUFBSSxFQUFFLFNBQVMsV0FBVyxPQUFPLElBQUksSUFBSTtBQUN2QyxVQUFFLGFBQWE7QUFBQSxNQUNqQjtBQUFBLElBQ0Y7QUFBQSxFQUNGO0FBQUEsRUFFTyxPQUFPLElBQVksU0FBaUIsV0FBMEIsU0FBc0IsV0FBMEI7QUFDbkgsVUFBTSxVQUFVLEtBQUssS0FBSyxpQkFBaUIsVUFBVSxHQUFHLFVBQVUsQ0FBQztBQUNuRSxVQUFNLFVBQVUsUUFBUSxPQUFPO0FBRy9CLFFBQUksYUFBYSxLQUFLLFdBQVcsU0FBUyxHQUFHO0FBQzNDLFdBQUssa0JBQWtCO0FBQ3ZCLFVBQUksS0FBSyxrQkFBa0IsR0FBRztBQUM1QixZQUFJLEtBQUssU0FBUyxTQUFTLEdBQUc7QUFDNUIsZ0JBQU0sWUFBWSxNQUFNLEtBQUssT0FBTyxJQUFJO0FBQ3hDLGVBQUssYUFBYSxTQUFTLFNBQVM7QUFBQSxRQUN0QztBQUVBLGFBQUssaUJBQWlCLElBQU0sS0FBSyxPQUFPLElBQUk7QUFBQSxNQUM5QztBQUFBLElBQ0Y7QUFFQSxVQUFNLG1CQUFtQixZQUFZLFFBQVEsT0FBTyxZQUFZLFNBQVMsT0FBTztBQUNoRixVQUFNLGVBQWUsWUFBWSxRQUFRLE1BQU0sWUFBWSxTQUFTLE1BQU07QUFDMUUsVUFBTSxrQkFBa0IsWUFBWSxRQUFRLE9BQU8sWUFBWSxTQUFTLE9BQU87QUFFL0UsYUFBUyxJQUFJLEtBQUssU0FBUyxTQUFTLEdBQUcsS0FBSyxHQUFHLEtBQUs7QUFDbEQsWUFBTSxJQUFJLEtBQUssU0FBUyxDQUFDO0FBQ3pCLFVBQUksRUFBRSxjQUFjLEVBQUcsR0FBRSxjQUFjLEtBQUssSUFBSSxHQUFHLEVBQUUsY0FBYyxFQUFFO0FBQ3JFLFVBQUksRUFBRSxhQUFhLEVBQUcsR0FBRSxhQUFhLEtBQUssSUFBSSxHQUFHLEVBQUUsYUFBYSxFQUFFO0FBQ2xFLFVBQUksRUFBRSxhQUFhLEVBQUcsR0FBRSxhQUFhLEtBQUssSUFBSSxHQUFHLEVBQUUsYUFBYSxFQUFFO0FBRWxFLFlBQU0sY0FBYyxFQUFFLFlBQVksb0JBQW9CLEVBQUUsYUFBYSxJQUFJLE9BQU87QUFDaEYsUUFBRSxlQUFxQixpQkFBVSxLQUFLLEVBQUUsY0FBYyxhQUFhLEtBQUssSUFBSSxHQUFHLEtBQUssR0FBRyxDQUFDO0FBR3hGLFFBQUUsVUFBVyxFQUFFLFFBQVMsRUFBRSxlQUFlLEtBQUssS0FBSyxjQUFlLE1BQU0sSUFBSyxLQUFLO0FBQ2xGLFFBQUUsYUFBYyxFQUFFLGVBQWUsRUFBRSxjQUFlO0FBRWxELFdBQUsscUJBQXFCLEdBQUcsT0FBTztBQUdwQyxZQUFNLGFBQWEsRUFBRSxhQUFhLEtBQUssS0FBSyxJQUFJLEVBQUUsYUFBYSxFQUFFLElBQUksSUFBSSxNQUFNO0FBQy9FLFlBQU0saUJBQWlCLGVBQWU7QUFDdEMsaUJBQVcsT0FBTyxFQUFFLGVBQWU7QUFDakMsWUFBSSxvQkFBMEIsaUJBQVUsS0FBSyxJQUFJLG1CQUFtQixnQkFBZ0IsS0FBSyxJQUFJLEdBQUcsS0FBSyxDQUFDLENBQUM7QUFBQSxNQUN6RztBQUNBLFlBQU0sYUFBYSxLQUFLLElBQUksTUFBTSxtQkFBbUIsYUFBYSxJQUFJLE9BQU8sRUFBRTtBQUMvRSxpQkFBVyxRQUFRLEVBQUUsV0FBVztBQUM5QixjQUFNLE1BQU0sS0FBSztBQUNqQixZQUFJLFVBQWdCLGlCQUFVLEtBQUssSUFBSSxTQUFTLFlBQVksS0FBSyxJQUFJLEdBQUcsS0FBSyxDQUFDLENBQUM7QUFDL0UsYUFBSyxVQUFVLElBQUksVUFBVTtBQUFBLE1BQy9CO0FBR0EsWUFBTSxVQUFZLEVBQUUsUUFBUSxVQUFVLE9BQU8sSUFBSztBQUNsRCxZQUFNLG9CQUFvQixTQUFTLEtBQUssS0FBSztBQUM3QyxVQUFJLG9CQUFvQixPQUFPLG9CQUFvQixLQUFLO0FBQ3RELGFBQUssZUFBZSxDQUFDO0FBQ3JCLGFBQUssU0FBUyxPQUFPLEdBQUcsQ0FBQztBQUFBLE1BQzNCO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7QUFBQSxFQUVRLHFCQUFxQixHQUFvQixTQUF1QjtBQUN0RSxVQUFNLFFBQVEsTUFBTSxLQUFLLEtBQUs7QUFDOUIsVUFBTSxVQUFVLEtBQUssS0FBSyxlQUFlLEVBQUUsT0FBTyxFQUFFLE9BQU87QUFDM0QsVUFBTSxZQUFZLEtBQUssS0FBSyxlQUFlLEVBQUUsUUFBUSxPQUFPLEVBQUUsT0FBTztBQUVyRSxNQUFFLFNBQVMsS0FBSyxRQUFRLFFBQVE7QUFDaEMsTUFBRSxLQUFLLFNBQVMsS0FBSyxFQUFFLFFBQVE7QUFFL0IsVUFBTSxNQUFNLFVBQVUsU0FBUyxNQUFNLEVBQUUsSUFBSSxRQUFRLFFBQVE7QUFDM0QsVUFBTSxRQUFRLEtBQUssTUFBTSxJQUFJLEdBQUcsSUFBSSxDQUFDO0FBQ3JDLFFBQUksUUFBUSxNQUFPO0FBQ2pCLFFBQUUsUUFBUSxLQUFLLEdBQUcsRUFBRSxVQUFVO0FBQzlCLFFBQUUsTUFBTSxhQUFhLEVBQUUsU0FBUyxJQUFVLGVBQVEsR0FBRyxHQUFHLENBQUMsQ0FBQyxFQUFFLFVBQVU7QUFFdEUsUUFBRSxLQUFLLFNBQVMsSUFBSSxLQUFLLE1BQU0sQ0FBQyxJQUFJLEdBQUcsQ0FBQyxJQUFJLENBQUM7QUFDN0MsUUFBRSxLQUFLLFNBQVMsSUFBVSxpQkFBVSxNQUFNLEtBQUssTUFBTSxJQUFJLEdBQUcsS0FBSyxHQUFHLE9BQU8sSUFBSTtBQUFBLElBQ2pGO0FBR0EsTUFBRSxNQUFNLFNBQVMsSUFBSSxLQUFLLElBQUksVUFBVSxLQUFLLEVBQUUsUUFBUSxJQUFJO0FBQzNELGVBQVcsS0FBSyxFQUFFLFFBQVE7QUFDeEIsUUFBRSxTQUFTLElBQUksQ0FBQyxFQUFFO0FBQUEsSUFDcEI7QUFBQSxFQUNGO0FBQUEsRUFFTyxtQkFBbUIsU0FBd0IsYUFBYSxNQUFxQztBQUNsRyxlQUFXLEtBQUssS0FBSyxVQUFVO0FBQzdCLFVBQUksRUFBRSxjQUFjLEVBQUc7QUFFdkIsWUFBTSxPQUFPLFFBQVEsSUFBSSxFQUFFLFNBQVM7QUFDcEMsWUFBTSxPQUFPLFFBQVEsSUFBSSxFQUFFLFNBQVM7QUFFcEMsVUFBSSxPQUFPLE9BQU8sT0FBTyxPQUFPLEdBQUk7QUFHcEMsWUFBTSxTQUFTLE9BQU8sRUFBRSxNQUFNLElBQUksT0FBTyxFQUFFLE1BQU07QUFDakQsWUFBTSxTQUFTLE9BQU8sRUFBRSxRQUFRLElBQUksT0FBTyxFQUFFLFFBQVE7QUFFckQsWUFBTSxXQUFpQixpQkFBVSxNQUFNLFFBQVEsQ0FBQyxFQUFFLFdBQVcsRUFBRSxTQUFTO0FBQ3hFLFlBQU0sV0FBaUIsaUJBQVUsTUFBTSxRQUFRLENBQUMsRUFBRSxZQUFZLEVBQUUsVUFBVTtBQUUxRSxZQUFNLEtBQUssU0FBUztBQUNwQixZQUFNLEtBQUssU0FBUztBQUNwQixZQUFNLFNBQVMsS0FBSyxLQUFLLEtBQUs7QUFFOUIsVUFBSSxTQUFTLGFBQWEsWUFBWTtBQUNwQyxVQUFFLGNBQWM7QUFDaEIsVUFBRSxhQUFhO0FBQ2YsVUFBRSxhQUFhO0FBRWYsWUFBSSxVQUFVO0FBQ2QsWUFBSSxVQUFVO0FBQ2QsWUFBSSxXQUFXO0FBRWYsWUFBSSxTQUFTLE1BQVE7QUFDbkIsZ0JBQU0sT0FBTyxLQUFLLEtBQUssTUFBTTtBQUM3QixvQkFBVSxLQUFLO0FBQ2Ysb0JBQVUsS0FBSztBQUNmLHFCQUFXLGFBQWEsT0FBTztBQUFBLFFBQ2pDLE9BQU87QUFHTCxvQkFBVTtBQUNWLG9CQUFVO0FBQ1YsZ0JBQU0sTUFBTSxLQUFLLE1BQU0sU0FBUyxPQUFPO0FBQ3ZDLHFCQUFXO0FBQ1gscUJBQVc7QUFDWCxxQkFBVyxFQUFFLFlBQVksS0FBSyxJQUFJLE1BQU0sSUFBSSxhQUFhO0FBQUEsUUFDM0Q7QUFHQSxZQUFJLFVBQVUsVUFBVSxFQUFFLE1BQU0sSUFBSSxVQUFVLEVBQUUsUUFBUTtBQUN4RCxZQUFJLFVBQVUsVUFBVSxFQUFFLE1BQU0sSUFBSSxVQUFVLEVBQUUsUUFBUTtBQUN4RCxjQUFNLE9BQU8sS0FBSyxNQUFNLFNBQVMsT0FBTyxLQUFLO0FBQzdDLG1CQUFXO0FBQ1gsbUJBQVc7QUFFWCxlQUFPO0FBQUEsVUFDTCxTQUFTO0FBQUEsVUFDVCxhQUFhLFVBQVU7QUFBQSxVQUN2QixhQUFhLFVBQVU7QUFBQSxVQUN2QjtBQUFBLFVBQ0E7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFDQSxXQUFPO0FBQUEsRUFDVDtBQUNGOzs7QUN6Y0EsWUFBWUMsWUFBVztBQWV2QixJQUFNLGtCQUF1RDtBQUFBLEVBQzNELE9BQU87QUFBQSxJQUNMLEtBQUssSUFBVSxhQUFNLFFBQVE7QUFBQSxJQUM3QixVQUFVLElBQVUsYUFBTSxRQUFRO0FBQUEsSUFDbEMsWUFBWTtBQUFBLElBQ1osVUFBVSxJQUFVLGFBQU0sUUFBUTtBQUFBLElBQ2xDLGNBQWM7QUFBQSxJQUNkLFNBQVMsSUFBVSxhQUFNLFFBQVE7QUFBQSxJQUNqQyxZQUFZLElBQVUsYUFBTSxPQUFRO0FBQUEsSUFDcEMsZUFBZTtBQUFBLElBQ2YsZUFBZTtBQUFBLEVBQ2pCO0FBQUEsRUFDQSxNQUFNO0FBQUEsSUFDSixLQUFLLElBQVUsYUFBTSxPQUFRO0FBQUEsSUFDN0IsVUFBVSxJQUFVLGFBQU0sT0FBUTtBQUFBLElBQ2xDLFlBQVk7QUFBQSxJQUNaLFVBQVUsSUFBVSxhQUFNLFFBQVE7QUFBQSxJQUNsQyxjQUFjO0FBQUEsSUFDZCxTQUFTLElBQVUsYUFBTSxRQUFRO0FBQUEsSUFDakMsWUFBWSxJQUFVLGFBQU0sT0FBUTtBQUFBLElBQ3BDLGVBQWU7QUFBQSxJQUNmLGVBQWU7QUFBQSxFQUNqQjtBQUFBLEVBQ0EsS0FBSztBQUFBLElBQ0gsS0FBSyxJQUFVLGFBQU0sUUFBUTtBQUFBLElBQzdCLFVBQVUsSUFBVSxhQUFNLFFBQVE7QUFBQSxJQUNsQyxZQUFZO0FBQUEsSUFDWixVQUFVLElBQVUsYUFBTSxRQUFRO0FBQUEsSUFDbEMsY0FBYztBQUFBLElBQ2QsU0FBUyxJQUFVLGFBQU0sUUFBUTtBQUFBLElBQ2pDLFlBQVksSUFBVSxhQUFNLE9BQVE7QUFBQSxJQUNwQyxlQUFlO0FBQUEsSUFDZixlQUFlO0FBQUEsRUFDakI7QUFDRjtBQUVBLElBQU0sbUJBQWtDLENBQUMsU0FBUyxRQUFRLFNBQVMsS0FBSztBQUVqRSxJQUFNLGdCQUFOLE1BQW9CO0FBQUEsRUFDbEIsVUFBdUI7QUFBQSxFQUN2QixVQUFVO0FBQUE7QUFBQSxFQUNULFdBQVc7QUFBQSxFQUNYLFFBQVE7QUFBQSxFQUNDLGdCQUFnQjtBQUFBO0FBQUEsRUFFekI7QUFBQSxFQUNBO0FBQUEsRUFDQTtBQUFBLEVBQ0E7QUFBQSxFQUNBO0FBQUEsRUFFQTtBQUFBLEVBQ0E7QUFBQSxFQUNBO0FBQUEsRUFDUyxZQUFZO0FBQUEsRUFDckIsY0FBYztBQUFBLEVBRWQ7QUFBQSxFQUVSLFlBQ0UsT0FDQSxLQUNBLE1BQ0EsU0FDQSxVQUNBO0FBQ0EsU0FBSyxRQUFRO0FBQ2IsU0FBSyxNQUFNO0FBQ1gsU0FBSyxPQUFPO0FBQ1osU0FBSyxVQUFVO0FBQ2YsU0FBSyxXQUFXO0FBRWhCLFVBQU0sU0FBUyxnQkFBZ0I7QUFDL0IsU0FBSyxNQUFNLGFBQWEsT0FBTyxJQUFJLE1BQU07QUFDekMsU0FBSyxNQUFNLElBQVUsZUFBUSxPQUFPLFNBQVMsT0FBTyxHQUFHLE9BQU8sVUFBVTtBQUN4RSxTQUFLLE1BQU0sTUFBTSxLQUFLO0FBR3RCLFVBQU0sTUFBTSxJQUFVLHNCQUFlO0FBQ3JDLFNBQUssZ0JBQWdCLElBQUksYUFBYSxLQUFLLFlBQVksQ0FBQztBQUN4RCxhQUFTLElBQUksR0FBRyxJQUFJLEtBQUssV0FBVyxLQUFLO0FBQ3ZDLFlBQU0sTUFBTSxLQUFLLE9BQU8sSUFBSSxPQUFPO0FBQ25DLFlBQU0sS0FBSyxLQUFLLE9BQU8sSUFBSTtBQUMzQixZQUFNLE1BQU0sS0FBSyxPQUFPLElBQUksT0FBTztBQUNuQyxZQUFNLE1BQU0sSUFBSTtBQUNoQixXQUFLLGNBQWMsR0FBRyxJQUFJO0FBQzFCLFdBQUssY0FBYyxNQUFNLENBQUMsSUFBSTtBQUM5QixXQUFLLGNBQWMsTUFBTSxDQUFDLElBQUk7QUFDOUIsV0FBSyxjQUFjLE1BQU0sQ0FBQyxJQUFJLEtBQUs7QUFDbkMsV0FBSyxjQUFjLE1BQU0sQ0FBQyxJQUFJLEtBQUs7QUFDbkMsV0FBSyxjQUFjLE1BQU0sQ0FBQyxJQUFJO0FBQUEsSUFDaEM7QUFDQSxRQUFJLGFBQWEsWUFBWSxJQUFVLHVCQUFnQixLQUFLLGVBQWUsQ0FBQyxDQUFDO0FBQzdFLFNBQUssVUFBVSxJQUFVLHlCQUFrQjtBQUFBLE1BQ3pDLE9BQU87QUFBQSxNQUNQLGFBQWE7QUFBQSxNQUNiLFNBQVM7QUFBQSxNQUNULFlBQVk7QUFBQSxJQUNkLENBQUM7QUFDRCxTQUFLLFlBQVksSUFBVSxvQkFBYSxLQUFLLEtBQUssT0FBTztBQUN6RCxTQUFLLFVBQVUsZ0JBQWdCO0FBQy9CLFNBQUssTUFBTSxJQUFJLEtBQUssU0FBUztBQUFBLEVBQy9CO0FBQUEsRUFFTyxRQUFjO0FBQ25CLFNBQUssV0FBVztBQUNoQixTQUFLLFFBQVE7QUFDYixTQUFLLFdBQVcsU0FBUyxJQUFJO0FBQUEsRUFDL0I7QUFBQSxFQUVPLFdBQVcsU0FBc0IsWUFBWSxPQUFhO0FBQy9ELFVBQU0sVUFBVSxLQUFLLFlBQVk7QUFDakMsU0FBSyxVQUFVO0FBQ2YsU0FBSyxRQUFRO0FBQ2IsUUFBSSxXQUFXO0FBQ2IsWUFBTSxJQUFJLGdCQUFnQixPQUFPO0FBQ2pDLE1BQUMsS0FBSyxNQUFNLFdBQTJCLEtBQUssRUFBRSxHQUFHO0FBQ2pELFdBQUssSUFBSSxNQUFNLEtBQUssRUFBRSxRQUFRO0FBQzlCLFdBQUssSUFBSSxVQUFVLEVBQUU7QUFDckIsV0FBSyxJQUFJLE1BQU0sS0FBSyxFQUFFLFFBQVE7QUFDOUIsV0FBSyxJQUFJLFlBQVksRUFBRTtBQUN2QixXQUFLLEtBQUssTUFBTSxLQUFLLEVBQUUsT0FBTztBQUM5QixXQUFLLEtBQUssWUFBWSxLQUFLLEVBQUUsVUFBVTtBQUN2QyxXQUFLLEtBQUssWUFBWSxFQUFFO0FBQ3hCLFdBQUssUUFBUSxZQUFZLEVBQUU7QUFDM0IsV0FBSyxVQUFVLFlBQVksU0FBUyxJQUFJO0FBQ3hDLFdBQUssY0FBYyxZQUFZLFNBQVMsT0FBTztBQUMvQyxXQUFLLFFBQVEsVUFBVSxLQUFLO0FBQUEsSUFDOUI7QUFDQSxRQUFJLFdBQVcsS0FBSyxVQUFVO0FBQzVCLFdBQUssU0FBUyxPQUFPO0FBQUEsSUFDdkI7QUFBQSxFQUNGO0FBQUEsRUFFTyxPQUFPLElBQVksVUFBeUIsV0FBMEI7QUFDM0UsUUFBSSxXQUFXO0FBQ2IsV0FBSyxTQUFTO0FBQ2QsVUFBSSxLQUFLLFNBQVMsS0FBSyxlQUFlO0FBQ3BDLGFBQUssUUFBUTtBQUNiLGFBQUssWUFBWSxLQUFLLFdBQVcsS0FBSyxpQkFBaUI7QUFDdkQsYUFBSyxXQUFXLGlCQUFpQixLQUFLLFFBQVEsQ0FBQztBQUFBLE1BQ2pEO0FBQUEsSUFDRjtBQUVBLFVBQU0sU0FBUyxnQkFBZ0IsS0FBSyxPQUFPO0FBQzNDLFVBQU0sT0FBTyxLQUFLLElBQUksR0FBRyxLQUFLLElBQUk7QUFFbEMsSUFBQyxLQUFLLE1BQU0sV0FBMkIsS0FBSyxPQUFPLEtBQUssSUFBSTtBQUM1RCxTQUFLLElBQUksTUFBTSxLQUFLLE9BQU8sVUFBVSxJQUFJO0FBQ3pDLFNBQUssSUFBSSxVQUFnQixpQkFBVSxLQUFLLEtBQUssSUFBSSxTQUFTLE9BQU8sWUFBWSxJQUFJO0FBQ2pGLFNBQUssSUFBSSxNQUFNLEtBQUssT0FBTyxVQUFVLElBQUk7QUFDekMsU0FBSyxJQUFJLFlBQWtCLGlCQUFVLEtBQUssS0FBSyxJQUFJLFdBQVcsT0FBTyxjQUFjLElBQUk7QUFDdkYsU0FBSyxLQUFLLE1BQU0sS0FBSyxPQUFPLFNBQVMsSUFBSTtBQUN6QyxTQUFLLEtBQUssWUFBWSxLQUFLLE9BQU8sWUFBWSxJQUFJO0FBQ2xELFNBQUssS0FBSyxZQUFrQixpQkFBVSxLQUFLLEtBQUssS0FBSyxXQUFXLE9BQU8sZUFBZSxJQUFJO0FBQzFGLFNBQUssUUFBUSxZQUFrQixpQkFBVSxLQUFLLEtBQUssUUFBUSxXQUFXLE9BQU8sZUFBZSxJQUFJO0FBRWhHLFVBQU0sWUFBWSxLQUFLLFlBQVksU0FBUyxJQUFNO0FBQ2xELFNBQUssVUFBZ0IsaUJBQVUsS0FBSyxLQUFLLFNBQVMsV0FBVyxLQUFLLElBQUk7QUFFdEUsVUFBTSxlQUFlLEtBQUssWUFBWSxTQUFTLE9BQU87QUFDdEQsU0FBSyxjQUFvQixpQkFBVSxLQUFLLEtBQUssYUFBYSxjQUFjLEtBQUssR0FBRztBQUNoRixTQUFLLFFBQVEsVUFBVSxLQUFLO0FBQzVCLFNBQUssVUFBVSxVQUFVLEtBQUssY0FBYztBQUU1QyxRQUFJLEtBQUssVUFBVSxTQUFTO0FBQzFCLFdBQUssVUFBVSxTQUFTLElBQUksU0FBUyxHQUFHLFNBQVMsR0FBRyxTQUFTLENBQUM7QUFDOUQsWUFBTSxVQUFVLEtBQUssVUFBVSxTQUFTLFdBQVc7QUFDbkQsWUFBTSxPQUFPLEtBQUs7QUFDbEIsZUFBUyxJQUFJLEdBQUcsSUFBSSxLQUFLLFdBQVcsS0FBSztBQUN2QyxjQUFNLE1BQU0sSUFBSTtBQUNoQixZQUFJLElBQUksS0FBSyxjQUFjLE1BQU0sQ0FBQyxJQUFJO0FBQ3RDLFlBQUksSUFBSSxJQUFJO0FBQ1YsY0FBSSxLQUFLLEtBQUssT0FBTyxJQUFJO0FBQUEsUUFDM0I7QUFDQSxhQUFLLGNBQWMsTUFBTSxDQUFDLElBQUk7QUFDOUIsYUFBSyxjQUFjLE1BQU0sQ0FBQyxJQUFJLElBQUk7QUFBQSxNQUNwQztBQUNBLGNBQVEsY0FBYztBQUFBLElBQ3hCO0FBQUEsRUFDRjtBQUNGOzs7QUNwTUEsWUFBWUMsWUFBVztBQUN2QixTQUFTLGNBQUFDLG1CQUFrQjtBQXlDM0IsU0FBUyxnQkFBZ0IsS0FBcUIsY0FBdUM7QUFDbkYsUUFBTSxNQUFNLElBQVUsWUFBSyxFQUFFLGNBQWMsR0FBRztBQUM5QyxRQUFNLE9BQU8sSUFBVSxlQUFRO0FBQy9CLE1BQUksUUFBUSxJQUFJO0FBQ2hCLE1BQUksZ0JBQWdCLEtBQUssSUFBSSxNQUFPO0FBQ2xDLFVBQU0sUUFBUSxlQUFlLEtBQUs7QUFDbEMsUUFBSSxNQUFNLGVBQWUsS0FBSztBQUFBLEVBQ2hDO0FBQ0EsUUFBTSxZQUFZLElBQVUsWUFBSyxFQUFFLGNBQWMsR0FBRztBQUNwRCxNQUFJLFNBQVMsS0FBSyxVQUFVLElBQUk7QUFDaEMsTUFBSSxTQUFTLENBQUMsVUFBVTtBQUN0QixRQUFLLE1BQXFCLFFBQVE7QUFDaEMsWUFBTSxhQUFhO0FBQ25CLFlBQU0sZ0JBQWdCO0FBQUEsSUFDeEI7QUFBQSxFQUNGLENBQUM7QUFDRCxTQUFPO0FBQ1Q7QUFFTyxJQUFNLGNBQU4sTUFBa0I7QUFBQSxFQUNQLFFBQVEsSUFBVSxhQUFNO0FBQUEsRUFDeEIsU0FBc0IsQ0FBQztBQUFBLEVBQ3ZCLFlBQThCLENBQUM7QUFBQSxFQUMvQixRQUF1QixDQUFDO0FBQUEsRUFDeEIsVUFBd0IsQ0FBQztBQUFBLEVBRWpDO0FBQUEsRUFDQSxTQUFTLElBQUlDLFlBQVc7QUFBQSxFQUVoQyxZQUFZLE1BQWtCO0FBQzVCLFNBQUssT0FBTztBQUFBLEVBQ2Q7QUFBQSxFQUVBLE1BQWEsV0FBMEI7QUFDckMsVUFBTSxDQUFDLFVBQVUsWUFBWSxXQUFXLFNBQVMsV0FBVyxRQUFRLElBQUksTUFBTSxRQUFRLElBQUk7QUFBQSxNQUN4RixLQUFLLE9BQU8sVUFBVSw2QkFBNkI7QUFBQSxNQUNuRCxLQUFLLE9BQU8sVUFBVSwrQkFBK0I7QUFBQSxNQUNyRCxLQUFLLE9BQU8sVUFBVSxnQ0FBZ0M7QUFBQSxNQUN0RCxLQUFLLE9BQU8sVUFBVSw0QkFBNEI7QUFBQSxNQUNsRCxLQUFLLE9BQU8sVUFBVSw4QkFBOEI7QUFBQSxNQUNwRCxLQUFLLE9BQU8sVUFBVSw2QkFBNkI7QUFBQSxJQUNyRCxDQUFDO0FBRUQsVUFBTSxZQUFZLGdCQUFnQixTQUFTLE9BQU8sR0FBRztBQUNyRCxVQUFNLGNBQWMsZ0JBQWdCLFdBQVcsT0FBTyxHQUFHO0FBQ3pELFVBQU0sYUFBYSxnQkFBZ0IsVUFBVSxPQUFPLElBQUk7QUFDeEQsVUFBTSxXQUFXLGdCQUFnQixRQUFRLE9BQU8sSUFBSTtBQUNwRCxVQUFNLGFBQWEsZ0JBQWdCLFVBQVUsT0FBTyxHQUFHO0FBQ3ZELFVBQU0sWUFBWSxnQkFBZ0IsU0FBUyxPQUFPLEdBQUc7QUFFckQsU0FBSyxrQkFBa0IsWUFBWSxTQUFTO0FBQzVDLFNBQUssV0FBVyxXQUFXLFdBQVc7QUFDdEMsU0FBSyxlQUFlO0FBQ3BCLFNBQUssWUFBWSxVQUFVO0FBQzNCLFNBQUssZUFBZSxRQUFRO0FBQzVCLFNBQUssYUFBYTtBQUFBLEVBQ3BCO0FBQUEsRUFFUSxrQkFBa0IsWUFBNEIsV0FBaUM7QUFDckYsVUFBTSxjQUFjO0FBQUEsTUFDbEIsRUFBRSxHQUFHLE1BQU0sTUFBTSxHQUFHLFFBQVEsOENBQVc7QUFBQSxNQUN2QyxFQUFFLEdBQUcsTUFBTSxNQUFNLElBQUksUUFBUSxtREFBVztBQUFBLE1BQ3hDLEVBQUUsR0FBRyxNQUFNLE1BQU0sR0FBRyxRQUFRLDBEQUFhO0FBQUEsSUFDM0M7QUFDQSxVQUFNLGVBQWU7QUFBQSxNQUNuQixFQUFFLEdBQUcsTUFBTSxNQUFNLEdBQUcsUUFBUSxtREFBVztBQUFBLE1BQ3ZDLEVBQUUsR0FBRyxNQUFNLE1BQU0sSUFBSSxRQUFRLHVDQUFTO0FBQUEsTUFDdEMsRUFBRSxHQUFHLE1BQU0sTUFBTSxJQUFJLFFBQVEsaUNBQVE7QUFBQSxJQUN2QztBQUVBLFVBQU0sVUFBVSxJQUFVLG9CQUFhLEtBQUssTUFBTSxFQUFFO0FBQ3BELFlBQVEsUUFBUSxDQUFDLEtBQUssS0FBSyxDQUFDO0FBRTVCLFVBQU0sV0FBVyxJQUFVLHNCQUFlLE1BQU0sR0FBRyxDQUFDO0FBQ3BELFVBQU0sV0FBVyxJQUFVLHlCQUFrQjtBQUFBLE1BQzNDLE9BQU87QUFBQSxNQUNQLGFBQWE7QUFBQSxNQUNiLFNBQVM7QUFBQSxNQUNULFlBQVk7QUFBQSxJQUNkLENBQUM7QUFFRCxlQUFXLE9BQU8sYUFBYTtBQUM3QixZQUFNLFdBQVcsS0FBSyxLQUFLLGVBQWUsSUFBSSxHQUFHLElBQUksT0FBTyxHQUFHO0FBQy9ELFlBQU0sV0FBVyxLQUFLLEtBQUssZUFBZSxJQUFJLEdBQUcsSUFBSSxPQUFPLEdBQUc7QUFDL0QsWUFBTSxRQUFRLFVBQVUsTUFBTSxJQUFJO0FBQ2xDLFlBQU0sU0FBUyxLQUFLLFNBQVMsUUFBUTtBQUNyQyxZQUFNLFVBQVUsU0FBUyxNQUFNLE1BQU0sRUFBRSxlQUFlLENBQUMsSUFBSSxJQUFJO0FBQy9ELFlBQU0sU0FBUyxJQUFJLEtBQUssTUFBTSxRQUFRLEdBQUcsUUFBUSxDQUFDO0FBQ2xELFdBQUssTUFBTSxJQUFJLEtBQUs7QUFHcEIsWUFBTSxVQUFVLElBQVUseUJBQWtCO0FBQUEsUUFDMUMsT0FBTztBQUFBLFFBQ1AsYUFBYTtBQUFBLFFBQ2IsU0FBUztBQUFBLFFBQ1QsTUFBWTtBQUFBLE1BQ2QsQ0FBQztBQUNELFlBQU0sT0FBTyxJQUFVLFlBQUssU0FBUyxPQUFPO0FBQzVDLFdBQUssU0FBUyxJQUFJLFNBQVMsU0FBUyxHQUFHLFNBQVMsU0FBUyxJQUFJLE1BQU0sU0FBUyxTQUFTLENBQUM7QUFDdEYsV0FBSyxNQUFNLElBQUksSUFBSTtBQUVuQixXQUFLLE1BQU0sS0FBSztBQUFBLFFBQ2QsTUFBTTtBQUFBLFFBQ04sUUFBUSxJQUFJO0FBQUEsUUFDWixVQUFVLFNBQVMsU0FBUyxNQUFNO0FBQUEsUUFDbEMsWUFBWSxTQUFTLFNBQVMsTUFBTTtBQUFBLFFBQ3BDLFFBQVE7QUFBQSxRQUNSLE9BQU8sSUFBSTtBQUFBLE1BQ2IsQ0FBQztBQUFBLElBQ0g7QUFFQSxlQUFXLE9BQU8sY0FBYztBQUM5QixZQUFNLFdBQVcsS0FBSyxLQUFLLGVBQWUsSUFBSSxHQUFHLElBQUksT0FBTyxHQUFHO0FBQy9ELFlBQU0sV0FBVyxLQUFLLEtBQUssZUFBZSxJQUFJLEdBQUcsSUFBSSxPQUFPLEdBQUc7QUFDL0QsWUFBTSxRQUFRLFdBQVcsTUFBTSxJQUFJO0FBQ25DLFlBQU0sU0FBUyxLQUFLLFNBQVMsUUFBUTtBQUNyQyxZQUFNLFVBQVUsU0FBUyxNQUFNLE1BQU0sRUFBRSxlQUFlLENBQUMsSUFBSSxJQUFJO0FBQy9ELFlBQU0sU0FBUyxJQUFJLEtBQUssTUFBTSxRQUFRLEdBQUcsUUFBUSxDQUFDO0FBQ2xELFdBQUssTUFBTSxJQUFJLEtBQUs7QUFFcEIsWUFBTSxVQUFVLElBQVUseUJBQWtCO0FBQUEsUUFDMUMsT0FBTztBQUFBLFFBQ1AsYUFBYTtBQUFBLFFBQ2IsU0FBUztBQUFBLFFBQ1QsTUFBWTtBQUFBLE1BQ2QsQ0FBQztBQUNELFlBQU0sT0FBTyxJQUFVLFlBQUssU0FBUyxPQUFPO0FBQzVDLFdBQUssU0FBUyxJQUFJLFNBQVMsU0FBUyxHQUFHLFNBQVMsU0FBUyxJQUFJLE1BQU0sU0FBUyxTQUFTLENBQUM7QUFDdEYsV0FBSyxNQUFNLElBQUksSUFBSTtBQUduQixZQUFNLGlCQUE4RixDQUFDO0FBQ3JHLGVBQVMsSUFBSSxHQUFHLElBQUksR0FBRyxLQUFLO0FBQzFCLGNBQU0sT0FBTyxJQUFVLFlBQUssVUFBVSxTQUFTLE1BQU0sQ0FBQztBQUN0RCxjQUFNLFFBQVMsSUFBSSxJQUFLLEtBQUssS0FBSztBQUNsQyxjQUFNLE1BQU0sTUFBTyxJQUFJLElBQUs7QUFDNUIsY0FBTSxTQUFTLElBQVUsZUFBUSxLQUFLLElBQUksS0FBSyxJQUFJLEtBQUssS0FBSyxLQUFLLElBQUksS0FBSyxJQUFJLEdBQUc7QUFDbEYsYUFBSyxTQUFTLEtBQUssU0FBUyxRQUFRLEVBQUUsSUFBSSxNQUFNO0FBQ2hELGFBQUssTUFBTSxJQUFJLElBQUk7QUFDbkIsdUJBQWUsS0FBSztBQUFBLFVBQ2xCLE1BQU07QUFBQSxVQUNOO0FBQUEsVUFDQSxPQUFRLElBQUksSUFBSyxLQUFLLEtBQUs7QUFBQSxVQUMzQixPQUFPLE9BQVEsSUFBSSxJQUFLO0FBQUEsUUFDMUIsQ0FBQztBQUFBLE1BQ0g7QUFFQSxXQUFLLE1BQU0sS0FBSztBQUFBLFFBQ2QsTUFBTTtBQUFBLFFBQ04sUUFBUSxJQUFJO0FBQUEsUUFDWixVQUFVLFNBQVMsU0FBUyxNQUFNO0FBQUEsUUFDbEMsWUFBWSxTQUFTLFNBQVMsTUFBTTtBQUFBLFFBQ3BDLFFBQVE7QUFBQSxRQUNSLE9BQU8sSUFBSTtBQUFBLFFBQ1g7QUFBQSxNQUNGLENBQUM7QUFBQSxJQUNIO0FBQUEsRUFDRjtBQUFBLEVBRVEsV0FBVyxXQUEyQixhQUFtQztBQUUvRSxRQUFJLE9BQU87QUFDWCxVQUFNLE9BQU8sTUFBTTtBQUNqQixhQUFRLE9BQU8sUUFBUztBQUN4QixjQUFRLE9BQU8sS0FBSztBQUFBLElBQ3RCO0FBRUEsVUFBTSxTQUEwQixDQUFDO0FBQ2pDLGFBQVMsSUFBSSxHQUFHLElBQUksS0FBSyxLQUFLO0FBQzVCLFlBQU0sS0FBSyxLQUFLLElBQUksT0FBTztBQUMzQixZQUFNLEtBQUssS0FBSyxJQUFJLE9BQU87QUFDM0IsWUFBTSxVQUFVLEtBQUssS0FBSyxpQkFBaUIsR0FBRyxDQUFDO0FBRS9DLFVBQUksUUFBUSxPQUFPLEtBQU07QUFFekIsVUFBSSxpQkFBaUI7QUFDckIsaUJBQVcsS0FBSyxLQUFLLE9BQU87QUFDMUIsWUFBSSxLQUFLLE1BQU0sSUFBSSxFQUFFLFNBQVMsR0FBRyxJQUFJLEVBQUUsU0FBUyxDQUFDLElBQUksTUFBTTtBQUN6RCwyQkFBaUI7QUFDakI7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUNBLFVBQUksZUFBZ0I7QUFFcEIsVUFBSSxpQkFBaUI7QUFDckIsaUJBQVcsS0FBSyxRQUFRO0FBQ3RCLFlBQUksS0FBSyxNQUFNLElBQUksRUFBRSxHQUFHLElBQUksRUFBRSxDQUFDLElBQUksS0FBSztBQUN0QywyQkFBaUI7QUFDakI7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUNBLFVBQUksZUFBZ0I7QUFFcEIsWUFBTSxJQUFJLEtBQUssS0FBSyxxQkFBcUIsR0FBRyxDQUFDO0FBQzdDLFlBQU0sV0FBVyxLQUFLLElBQUk7QUFDMUIsWUFBTSxRQUFRLFdBQVcsY0FBYyxXQUFXLE1BQU0sSUFBSTtBQUM1RCxZQUFNLFFBQVEsTUFBTSxLQUFLLElBQUk7QUFDN0IsV0FBSyxNQUFNLGVBQWUsS0FBSztBQUMvQixXQUFLLFNBQVMsSUFBSSxHQUFHLElBQUksTUFBTSxDQUFDO0FBQ2hDLFdBQUssU0FBUyxJQUFJLEtBQUssSUFBSSxLQUFLLEtBQUs7QUFDckMsV0FBSyxNQUFNLElBQUksSUFBSTtBQUNuQixhQUFPLEtBQUssSUFBVSxlQUFRLEdBQUcsR0FBRyxDQUFDLENBQUM7QUFBQSxJQUN4QztBQUFBLEVBQ0Y7QUFBQSxFQUVRLGlCQUF1QjtBQUM3QixVQUFNLFVBQVUsSUFBVSx3QkFBaUIsTUFBTSxNQUFNLE1BQU0sQ0FBQztBQUM5RCxVQUFNLFVBQVUsSUFBVSw0QkFBcUIsRUFBRSxPQUFPLFNBQVUsV0FBVyxLQUFLLENBQUM7QUFDbkYsVUFBTSxTQUFTLElBQVUsc0JBQWUsTUFBTSxHQUFHLENBQUM7QUFDbEQsVUFBTSxTQUFTLElBQVUsNEJBQXFCO0FBQUEsTUFDNUMsT0FBTztBQUFBLE1BQ1AsVUFBVTtBQUFBLE1BQ1YsbUJBQW1CO0FBQUEsTUFDbkIsV0FBVztBQUFBLElBQ2IsQ0FBQztBQUVELFVBQU0sUUFBUTtBQUNkLGFBQVMsSUFBSSxHQUFHLElBQUksT0FBTyxLQUFLO0FBQzlCLFlBQU0sSUFBSSxJQUFJO0FBQ2QsWUFBTSxPQUFPLElBQUksTUFBTSxJQUFJLElBQUk7QUFDL0IsWUFBTSxPQUFPLEtBQUssS0FBSyxlQUFlLEdBQUcsUUFBUSxhQUFhLE1BQU0sS0FBSztBQUV6RSxVQUFJLE9BQU87QUFDWCxpQkFBVyxLQUFLLEtBQUssT0FBTztBQUMxQixZQUFJLEtBQUssU0FBUyxXQUFXLEVBQUUsVUFBVSxJQUFJLEtBQUs7QUFDaEQsaUJBQU87QUFDUDtBQUFBLFFBQ0Y7QUFBQSxNQUNGO0FBQ0EsVUFBSSxLQUFNO0FBRVYsWUFBTSxPQUFPLElBQVUsWUFBSyxTQUFTLE9BQU87QUFDNUMsV0FBSyxTQUFTLElBQUksS0FBSyxTQUFTLEdBQUcsS0FBSyxTQUFTLElBQUksTUFBTSxLQUFLLFNBQVMsQ0FBQztBQUMxRSxXQUFLLGFBQWE7QUFDbEIsV0FBSyxNQUFNLElBQUksSUFBSTtBQUVuQixZQUFNLE1BQU0sSUFBVSxZQUFLLFFBQVEsTUFBTTtBQUN6QyxVQUFJLFNBQVMsSUFBSSxLQUFLLFNBQVMsR0FBRyxLQUFLLFNBQVMsSUFBSSxNQUFNLEtBQUssU0FBUyxDQUFDO0FBQ3pFLFdBQUssTUFBTSxJQUFJLEdBQUc7QUFBQSxJQUNwQjtBQUFBLEVBQ0Y7QUFBQSxFQUVRLFlBQVksWUFBa0M7QUFDcEQsVUFBTSxRQUFRO0FBQ2QsYUFBUyxJQUFJLEdBQUcsSUFBSSxPQUFPLEtBQUs7QUFHOUIsWUFBTSxLQUFLLFFBQVMsSUFBSSxRQUFTLFFBQVE7QUFDekMsWUFBTSxjQUFjLENBQUMsTUFBTSxHQUFLLEtBQUssTUFBTSxHQUFHO0FBQzlDLFlBQU0sTUFBTSxZQUFZLElBQUksWUFBWSxNQUFNO0FBQzlDLFlBQU0sT0FBTyxLQUFLLEtBQUssZUFBZSxHQUFHLEdBQUc7QUFFNUMsWUFBTSxPQUFPLFdBQVcsTUFBTSxJQUFJO0FBQ2xDLFlBQU0sUUFBUSxLQUFLLFNBQVMsSUFBSTtBQUNoQyxXQUFLLFNBQVMsSUFBSSxLQUFLLFNBQVMsR0FBRyxPQUFPLEtBQUssU0FBUyxDQUFDO0FBQ3pELFdBQUssTUFBTSxJQUFJLElBQUk7QUFFbkIsV0FBSyxPQUFPLEtBQUs7QUFBQSxRQUNmO0FBQUEsUUFDQTtBQUFBLFFBQ0EsVUFBVSxJQUFVLGVBQVEsS0FBSyxTQUFTLEdBQUcsT0FBTyxLQUFLLFNBQVMsQ0FBQztBQUFBLFFBQ25FLFdBQVc7QUFBQSxRQUNYLGNBQWM7QUFBQSxRQUNkLE9BQU8sSUFBSTtBQUFBLE1BQ2IsQ0FBQztBQUFBLElBQ0g7QUFBQSxFQUNGO0FBQUEsRUFFUSxlQUFlLFVBQWdDO0FBQ3JELFVBQU0sUUFBUSxDQUFDLE1BQU0sTUFBTSxNQUFNLE1BQU0sTUFBTSxLQUFNLE1BQU0sTUFBTSxLQUFNLElBQUk7QUFDekUsYUFBUyxJQUFJLEdBQUcsSUFBSSxNQUFNLFFBQVEsS0FBSztBQUNyQyxZQUFNLFFBQVEsTUFBTSxDQUFDO0FBQ3JCLFlBQU0sVUFBVSxJQUFJLE1BQU0sSUFBSSxPQUFPO0FBQ3JDLFlBQU0sT0FBTyxLQUFLLEtBQUssZUFBZSxPQUFPLE9BQU87QUFDcEQsWUFBTSxPQUFPLFNBQVMsTUFBTSxJQUFJO0FBQ2hDLFdBQUssU0FBUyxLQUFLLEtBQUssUUFBUTtBQUNoQyxXQUFLLE1BQU0sSUFBSSxJQUFJO0FBRW5CLFdBQUssVUFBVSxLQUFLO0FBQUEsUUFDbEI7QUFBQSxRQUNBO0FBQUEsUUFDQTtBQUFBLFFBQ0EsS0FBSyxJQUFJLE1BQU0sSUFBSSxJQUFJO0FBQUEsUUFDdkIsT0FBTyxPQUFRLElBQUksSUFBSztBQUFBLFFBQ3hCLFlBQVksYUFBYTtBQUFBLFFBQ3pCLFlBQVk7QUFBQSxRQUNaLGNBQWM7QUFBQSxRQUNkLGFBQWEsSUFBSTtBQUFBLE1BQ25CLENBQUM7QUFBQSxJQUNIO0FBQUEsRUFDRjtBQUFBLEVBRVEsZUFBcUI7QUFDM0IsVUFBTSxZQUFZLElBQVUsc0JBQWUsR0FBRyxFQUFFO0FBQ2hELGNBQVUsUUFBUSxDQUFDLEtBQUssS0FBSyxDQUFDO0FBRTlCLFVBQU0sUUFBUTtBQUNkLGFBQVMsSUFBSSxHQUFHLElBQUksT0FBTyxLQUFLO0FBQzlCLFlBQU0sS0FBSyxRQUFTLElBQUksUUFBUyxRQUFRO0FBQ3pDLFlBQU0sT0FBUSxJQUFJLElBQUssS0FBSztBQUM1QixZQUFNLE9BQU8sS0FBSyxLQUFLLGVBQWUsR0FBRyxHQUFHO0FBQzVDLFlBQU0sYUFBYSxNQUFPLElBQUksSUFBSztBQUVuQyxZQUFNLE1BQU0sSUFBVSw0QkFBcUI7QUFBQSxRQUN6QyxPQUFPO0FBQUEsUUFDUCxXQUFXO0FBQUEsUUFDWCxXQUFXO0FBQUEsUUFDWCxhQUFhO0FBQUEsUUFDYixTQUFTO0FBQUEsTUFDWCxDQUFDO0FBQ0QsWUFBTSxPQUFPLElBQVUsWUFBSyxXQUFXLEdBQUc7QUFDMUMsV0FBSyxTQUFTLElBQUksS0FBSyxTQUFTLEdBQUcsS0FBSyxTQUFTLElBQUksTUFBTSxLQUFLLFNBQVMsQ0FBQztBQUMxRSxXQUFLLE1BQU0sSUFBSSxhQUFhLE1BQU0sR0FBRyxhQUFhLElBQUk7QUFDdEQsV0FBSyxnQkFBZ0I7QUFDckIsV0FBSyxNQUFNLElBQUksSUFBSTtBQUVuQixXQUFLLFFBQVEsS0FBSztBQUFBLFFBQ2hCO0FBQUEsUUFDQSxVQUFVLEtBQUssU0FBUyxNQUFNO0FBQUEsUUFDOUI7QUFBQSxRQUNBLGNBQWMsYUFBYTtBQUFBLE1BQzdCLENBQUM7QUFBQSxJQUNIO0FBQUEsRUFDRjtBQUFBLEVBRU8sZ0JBQXNCO0FBQzNCLGVBQVcsS0FBSyxLQUFLLFFBQVE7QUFDM0IsUUFBRSxZQUFZO0FBQ2QsUUFBRSxlQUFlO0FBQ2pCLFFBQUUsS0FBSyxVQUFVO0FBQUEsSUFDbkI7QUFDQSxlQUFXLEtBQUssS0FBSyxXQUFXO0FBQzlCLFFBQUUsYUFBYTtBQUNmLFFBQUUsZUFBZTtBQUFBLElBQ25CO0FBQUEsRUFDRjtBQUFBLEVBRU8sT0FBTyxJQUFZLFNBQWlCLFNBQXVCO0FBRWhFLGVBQVcsS0FBSyxLQUFLLFFBQVE7QUFDM0IsVUFBSSxFQUFFLFdBQVc7QUFDZixVQUFFLGdCQUFnQjtBQUNsQixZQUFJLEVBQUUsZ0JBQWdCLEdBQUc7QUFDdkIsWUFBRSxZQUFZO0FBQ2QsWUFBRSxLQUFLLFVBQVU7QUFBQSxRQUNuQjtBQUNBO0FBQUEsTUFDRjtBQUNBLFFBQUUsS0FBSyxTQUFTLElBQUksVUFBVSxNQUFNLEVBQUU7QUFDdEMsUUFBRSxLQUFLLFNBQVMsSUFBSSxFQUFFLFFBQVEsS0FBSyxJQUFJLFVBQVUsTUFBTSxFQUFFLEtBQUssSUFBSTtBQUFBLElBQ3BFO0FBR0EsZUFBVyxLQUFLLEtBQUssV0FBVztBQUM5QixVQUFJLEVBQUUsZUFBZSxFQUFHLEdBQUUsZ0JBQWdCO0FBQzFDLFVBQUksRUFBRSxhQUFhLEdBQUc7QUFDcEIsVUFBRSxjQUFjO0FBRWhCLFVBQUUsS0FBSyxTQUFTLElBQUksS0FBSyxLQUFLLGVBQWUsRUFBRSxPQUFPLEVBQUUsT0FBTyxFQUFFLFNBQVMsSUFBSSxLQUFLLElBQUksS0FBSyxJQUFJLFVBQVUsRUFBRSxDQUFDLElBQUk7QUFDakg7QUFBQSxNQUNGO0FBQ0EsUUFBRSxXQUFXLEVBQUUsTUFBTSxFQUFFLFFBQVE7QUFDL0IsVUFBSSxFQUFFLFVBQVUsRUFBRSxZQUFZO0FBQzVCLFVBQUUsVUFBVSxFQUFFO0FBQ2QsVUFBRSxNQUFNO0FBQUEsTUFDVixXQUFXLEVBQUUsVUFBVSxDQUFDLEVBQUUsWUFBWTtBQUNwQyxVQUFFLFVBQVUsQ0FBQyxFQUFFO0FBQ2YsVUFBRSxNQUFNO0FBQUEsTUFDVjtBQUNBLFlBQU0sT0FBTyxLQUFLLEtBQUssZUFBZSxFQUFFLE9BQU8sRUFBRSxPQUFPO0FBQ3hELFFBQUUsS0FBSyxTQUFTLEtBQUssS0FBSyxRQUFRO0FBQ2xDLFlBQU0sVUFBVSxLQUFLLE1BQU0sTUFBTSxFQUFFLGVBQWUsRUFBRSxHQUFHO0FBRXZELFFBQUUsS0FBSyxTQUFTLElBQUksS0FBSyxNQUFNLFFBQVEsR0FBRyxRQUFRLENBQUMsSUFBSSxLQUFLO0FBQzVELFFBQUUsZUFBZSxLQUFLO0FBQ3RCLFFBQUUsS0FBSyxTQUFTLElBQUksS0FBSyxJQUFJLEVBQUUsV0FBVyxJQUFJO0FBQUEsSUFDaEQ7QUFHQSxlQUFXLFFBQVEsS0FBSyxPQUFPO0FBQzdCLFVBQUksQ0FBQyxLQUFLLGVBQWdCO0FBQzFCLGlCQUFXLEtBQUssS0FBSyxnQkFBZ0I7QUFDbkMsY0FBTSxTQUFTLFVBQVUsRUFBRSxRQUFRLEVBQUUsU0FBUztBQUM5QyxVQUFFLEtBQUssU0FBUztBQUFBLFVBQ2QsS0FBSyxTQUFTLElBQUksRUFBRSxPQUFPLElBQUksS0FBSyxJQUFJLFVBQVUsTUFBTSxFQUFFLEtBQUssSUFBSTtBQUFBLFVBQ25FLEtBQUssU0FBUyxJQUFJLE1BQU0sUUFBUTtBQUFBLFVBQ2hDLEtBQUssU0FBUyxJQUFJLEVBQUUsT0FBTztBQUFBLFFBQzdCO0FBQ0EsY0FBTSxJQUFJLE9BQU8sUUFBUTtBQUN6QixVQUFFLEtBQUssTUFBTSxVQUFVLENBQUM7QUFDeEIsY0FBTSxNQUFNLEVBQUUsS0FBSztBQUNuQixZQUFJLFVBQVUsS0FBSyxJQUFJLFFBQVEsS0FBSyxFQUFFLElBQUk7QUFBQSxNQUM1QztBQUFBLElBQ0Y7QUFHQSxVQUFNLGVBQXFCLGlCQUFVLEtBQUssTUFBTSxNQUFNLE9BQU87QUFDN0QsZUFBVyxPQUFPLEtBQUssU0FBUztBQUM5QixZQUFNLFVBQVUsSUFBSSxhQUFhO0FBQ2pDLFVBQUksZUFBcUIsaUJBQVUsS0FBSyxJQUFJLGNBQWMsU0FBUyxLQUFLLElBQUksR0FBRyxLQUFLLEdBQUcsQ0FBQztBQUN4RixVQUFJLEtBQUssTUFBTSxJQUFJLElBQUksY0FBYyxHQUFHLElBQUksZUFBZSxJQUFJO0FBQy9ELFlBQU0sTUFBTSxJQUFJLEtBQUs7QUFDckIsVUFBSSxVQUFnQixpQkFBVSxLQUFLLE1BQU0sTUFBTSxPQUFPO0FBQUEsSUFDeEQ7QUFBQSxFQUNGO0FBQ0Y7OztBVHBiQSxJQUFNLG9CQUFOLE1BQXdCO0FBQUEsRUFDZDtBQUFBLEVBQ0E7QUFBQSxFQUNBO0FBQUEsRUFDQTtBQUFBLEVBQ0EsUUFBUSxJQUFVLGFBQU07QUFBQSxFQUV4QjtBQUFBLEVBQ0E7QUFBQSxFQUVBO0FBQUEsRUFDQTtBQUFBLEVBQ0E7QUFBQSxFQUNBO0FBQUEsRUFDQTtBQUFBLEVBQ0EsUUFBUSxJQUFJLGFBQWE7QUFBQSxFQUN6QjtBQUFBLEVBRUEsT0FBTyxvQkFBSSxJQUFZO0FBQUEsRUFDdkIsU0FBcUI7QUFBQSxFQUNyQixTQUFTO0FBQUEsRUFDVCxVQUFVO0FBQUEsRUFFVixRQUFRO0FBQUEsRUFDUixTQUFTO0FBQUEsRUFDVCxjQUFjO0FBQUEsRUFDZCxvQkFBb0I7QUFBQSxFQUNwQixlQUFlO0FBQUEsRUFDZiwwQkFBMEI7QUFBQSxFQUMxQixlQUFlO0FBQUEsRUFDZixXQUFxQixFQUFFLGVBQWUsR0FBRyxXQUFXLEdBQUcsZ0JBQWdCLEdBQUcsT0FBTyxNQUFNO0FBQUEsRUFFdkYsWUFBWSxJQUFVLGVBQVE7QUFBQSxFQUM5QixhQUFhLElBQVUsZUFBUTtBQUFBLEVBQy9CLGtCQUFrQjtBQUFBLEVBQ2xCLG9CQUFvQjtBQUFBLEVBQ3BCLG1CQUFtQjtBQUFBLEVBQ25CLGFBQWE7QUFBQSxFQUNiLGFBQWE7QUFBQSxFQUNiLG9CQUFvQjtBQUFBLEVBQ3BCLFFBQVE7QUFBQSxFQUVoQixjQUFjO0FBQ1osU0FBSyxTQUFTLFNBQVMsZUFBZSxhQUFhO0FBRW5ELFNBQUssV0FBVyxJQUFVLHFCQUFjLEVBQUUsUUFBUSxLQUFLLFFBQVEsV0FBVyxLQUFLLENBQUM7QUFDaEYsU0FBSyxTQUFTLGNBQWMsS0FBSyxJQUFJLE9BQU8sa0JBQWtCLENBQUMsQ0FBQztBQUNoRSxTQUFLLFNBQVMsbUJBQXlCO0FBQ3ZDLFNBQUssU0FBUyxjQUFvQjtBQUNsQyxTQUFLLFNBQVMsc0JBQXNCO0FBQ3BDLFNBQUssU0FBUyxVQUFVLFVBQVU7QUFDbEMsU0FBSyxTQUFTLFVBQVUsT0FBYTtBQUVyQyxTQUFLLFFBQVEsSUFBVSxhQUFNO0FBQzdCLFNBQUssU0FBUyxJQUFVLHlCQUFrQixJQUFJLE9BQU8sYUFBYSxLQUFLLElBQUksR0FBRyxPQUFPLFdBQVcsR0FBRyxLQUFLLEdBQUc7QUFHM0csU0FBSyxZQUFZLElBQVUsdUJBQWdCLFVBQVUsU0FBVSxJQUFJO0FBQ25FLFNBQUssTUFBTSxJQUFJLEtBQUssU0FBUztBQUU3QixTQUFLLFdBQVcsSUFBVSx3QkFBaUIsVUFBVSxHQUFHO0FBQ3hELFNBQUssU0FBUyxTQUFTLElBQUksSUFBSSxJQUFJLEVBQUU7QUFDckMsU0FBSyxTQUFTLGFBQWE7QUFDM0IsU0FBSyxTQUFTLE9BQU8sUUFBUSxJQUFJLE1BQU0sSUFBSTtBQUMzQyxTQUFLLFNBQVMsT0FBTyxPQUFPLE9BQU87QUFDbkMsU0FBSyxTQUFTLE9BQU8sT0FBTyxNQUFNO0FBQ2xDLFVBQU0sSUFBSTtBQUNWLFNBQUssU0FBUyxPQUFPLE9BQU8sT0FBTyxDQUFDO0FBQ3BDLFNBQUssU0FBUyxPQUFPLE9BQU8sUUFBUTtBQUNwQyxTQUFLLFNBQVMsT0FBTyxPQUFPLE1BQU07QUFDbEMsU0FBSyxTQUFTLE9BQU8sT0FBTyxTQUFTLENBQUM7QUFDdEMsU0FBSyxTQUFTLE9BQU8sT0FBTztBQUM1QixTQUFLLE1BQU0sSUFBSSxLQUFLLFFBQVE7QUFDNUIsU0FBSyxNQUFNLElBQUksS0FBSyxTQUFTLE1BQU07QUFFbkMsU0FBSyxNQUFNLElBQUksUUFBUTtBQUFBLE1BQ3JCLFNBQVMsTUFBTSxLQUFLLFVBQVU7QUFBQSxNQUM5QixXQUFXLE1BQU0sS0FBSyxVQUFVO0FBQUEsTUFDaEMsZUFBZSxNQUFNLEtBQUssZUFBZTtBQUFBLE1BQ3pDLGNBQWMsTUFBTSxLQUFLLFdBQVc7QUFBQSxJQUN0QyxDQUFDO0FBRUQsU0FBSyxXQUFXO0FBQ2hCLFNBQUssYUFBYTtBQUNsQixTQUFLLFVBQVU7QUFBQSxFQUNqQjtBQUFBLEVBRUEsTUFBYyxZQUEyQjtBQUV2QyxpQkFBYSxFQUFFLEtBQUssQ0FBQyxXQUFXO0FBQzlCLFdBQUssV0FBVztBQUNoQixXQUFLLE1BQU0sU0FBUyxPQUFPLEtBQUs7QUFDaEMsV0FBSyxJQUFJLGFBQWEsT0FBTyxLQUFLO0FBQUEsSUFDcEMsQ0FBQztBQUVELFVBQU0sWUFBWSxJQUFVLHFCQUFjO0FBQzFDLFVBQU0sQ0FBQyxTQUFTLFFBQVEsSUFBSSxNQUFNLFFBQVEsSUFBSTtBQUFBLE1BQzVDLFVBQVUsVUFBVSxpQ0FBaUM7QUFBQSxNQUNyRCxVQUFVLFVBQVUsa0NBQWtDO0FBQUEsSUFDeEQsQ0FBQztBQUVELFNBQUssT0FBTyxJQUFJLFdBQVcsU0FBUyxRQUFRO0FBQzVDLFNBQUssTUFBTSxJQUFJLEtBQUssS0FBSyxXQUFXO0FBQ3BDLFNBQUssTUFBTSxJQUFJLEtBQUssS0FBSyxRQUFRO0FBRWpDLFNBQUssVUFBVSxJQUFJO0FBQUEsTUFDakIsS0FBSztBQUFBLE1BQ0wsS0FBSztBQUFBLE1BQ0wsS0FBSztBQUFBLE1BQ0wsS0FBSyxLQUFLO0FBQUEsTUFDVixDQUFDLGVBQWU7QUFDZCxZQUFJLEtBQUssV0FBVyxVQUFXO0FBQy9CLFlBQUksZUFBZSxRQUFRO0FBQ3pCLGVBQUssSUFBSSxVQUFVLHlJQUEyQixVQUFVLEdBQUc7QUFBQSxRQUM3RCxXQUFXLGVBQWUsT0FBTztBQUMvQixlQUFLLElBQUksVUFBVSwrSUFBNEIsVUFBVSxHQUFHO0FBQUEsUUFDOUQsT0FBTztBQUNMLGVBQUssSUFBSSxVQUFVLHFKQUE2QixVQUFVLENBQUc7QUFBQSxRQUMvRDtBQUFBLE1BQ0Y7QUFBQSxJQUNGO0FBRUEsU0FBSyxRQUFRLElBQUksWUFBWSxLQUFLLElBQUk7QUFDdEMsU0FBSyxVQUFVLElBQUksc0JBQXNCLEtBQUssSUFBSTtBQUNsRCxTQUFLLE9BQU8sSUFBSSxjQUFjLEtBQUssSUFBSTtBQUN2QyxVQUFNLFFBQVEsSUFBSSxDQUFDLEtBQUssTUFBTSxTQUFTLEdBQUcsS0FBSyxRQUFRLEtBQUssR0FBRyxLQUFLLEtBQUssS0FBSyxDQUFDLENBQUM7QUFFaEYsU0FBSyxNQUFNLElBQUksS0FBSyxNQUFNLEtBQUs7QUFDL0IsU0FBSyxNQUFNLElBQUksS0FBSyxRQUFRLEtBQUs7QUFDakMsU0FBSyxNQUFNLElBQUksS0FBSyxLQUFLLElBQUk7QUFFN0IsU0FBSyxxQkFBcUI7QUFDMUIsU0FBSyxRQUFRO0FBQ2IsU0FBSyxtQkFBbUI7QUFFeEIscUJBQWlCLE9BQU87QUFBQSxNQUN0QixHQUFHLEtBQUs7QUFBQSxNQUNSLFdBQVcsS0FBSyxJQUFJLEtBQUssU0FBUyxXQUFXLEtBQUssS0FBSztBQUFBLE1BQ3ZELGdCQUFnQixLQUFLLElBQUksS0FBSyxTQUFTLGdCQUFnQixLQUFLLEtBQUssWUFBWSxHQUFJO0FBQUEsTUFDakYsT0FBTyxLQUFLLE1BQU0sUUFBUTtBQUFBLElBQzVCLEVBQUU7QUFFRixTQUFLLElBQUksS0FBSyxLQUFLLG1CQUFtQixDQUFDO0FBQ3ZDLDBCQUFzQixDQUFDLE1BQU0sS0FBSyxLQUFLLENBQUMsQ0FBQztBQUFBLEVBQzNDO0FBQUEsRUFFUSxhQUFtQjtBQUN6QixXQUFPLGlCQUFpQixVQUFVLE1BQU0sS0FBSyxhQUFhLENBQUM7QUFDM0QsU0FBSyxPQUFPLGlCQUFpQixvQkFBb0IsQ0FBQyxNQUFNO0FBQ3RELFFBQUUsZUFBZTtBQUNqQixXQUFLLFNBQVM7QUFBQSxJQUNoQixDQUFDO0FBQ0QsU0FBSyxPQUFPLGlCQUFpQix3QkFBd0IsTUFBTTtBQUN6RCxXQUFLLFNBQVM7QUFBQSxJQUNoQixDQUFDO0FBRUQsV0FBTyxpQkFBaUIsV0FBVyxDQUFDLE1BQU07QUFDeEMsV0FBSyxLQUFLLElBQUksRUFBRSxJQUFJO0FBQ3BCLFVBQUksQ0FBQyxXQUFXLGFBQWEsYUFBYSxjQUFjLE9BQU8sRUFBRSxTQUFTLEVBQUUsSUFBSSxHQUFHO0FBQ2pGLFVBQUUsZUFBZTtBQUFBLE1BQ25CO0FBQ0EsVUFBSSxLQUFLLFdBQVcsV0FBVztBQUM3QixZQUFJLEVBQUUsU0FBUyxRQUFTLE1BQUssU0FBUztBQUN0QyxZQUFJLEVBQUUsU0FBUyxPQUFRLE1BQUssZUFBZTtBQUFBLE1BQzdDLFdBQVcsS0FBSyxXQUFXLFlBQVksRUFBRSxTQUFTLFdBQVcsRUFBRSxTQUFTLFVBQVU7QUFDaEYsYUFBSyxVQUFVO0FBQUEsTUFDakI7QUFBQSxJQUNGLENBQUM7QUFFRCxXQUFPLGlCQUFpQixTQUFTLENBQUMsTUFBTTtBQUN0QyxXQUFLLEtBQUssT0FBTyxFQUFFLElBQUk7QUFBQSxJQUN6QixDQUFDO0FBR0QsVUFBTSxnQkFBZ0IsTUFBWTtBQUNoQyxVQUFJLENBQUMsS0FBSyxpQkFBa0I7QUFDNUIsV0FBSyxtQkFBbUI7QUFDeEIsV0FBSyxPQUFPLFVBQVUsT0FBTyxVQUFVO0FBQUEsSUFDekM7QUFFQSxTQUFLLE9BQU8saUJBQWlCLGFBQWEsQ0FBQyxNQUFNO0FBQy9DLFVBQUksRUFBRSxXQUFXLEtBQUssS0FBSyxXQUFXLGFBQWEsQ0FBQyxLQUFLLE1BQU87QUFDaEUsV0FBSyxtQkFBbUI7QUFDeEIsV0FBSyxhQUFhLEVBQUU7QUFDcEIsV0FBSyxhQUFhLEVBQUU7QUFDcEIsV0FBSyxvQkFBb0I7QUFDekIsV0FBSyxPQUFPLFVBQVUsSUFBSSxVQUFVO0FBQUEsSUFDdEMsQ0FBQztBQUVELFdBQU8saUJBQWlCLGFBQWEsQ0FBQyxNQUFNO0FBQzFDLFVBQUksQ0FBQyxLQUFLLGlCQUFrQjtBQUM1QixXQUFLLEVBQUUsVUFBVSxPQUFPLEtBQUssS0FBSyxXQUFXLFdBQVc7QUFDdEQsc0JBQWM7QUFDZDtBQUFBLE1BQ0Y7QUFDQSxZQUFNLEtBQUssRUFBRSxVQUFVLEtBQUs7QUFDNUIsWUFBTSxLQUFLLEVBQUUsVUFBVSxLQUFLO0FBQzVCLFdBQUssYUFBYSxFQUFFO0FBQ3BCLFdBQUssYUFBYSxFQUFFO0FBRXBCLFlBQU0saUJBQWlCO0FBQ3ZCLFlBQU0sbUJBQW1CO0FBQ3pCLFdBQUssbUJBQW1CLEtBQUs7QUFFN0IsV0FBSyxvQkFDQyxLQUFLLGtCQUFrQixLQUFLLE9BQU8sS0FBSyxLQUFLLEtBQU0sS0FBSyxLQUFLLE1BQU0sS0FBSyxLQUFLLEtBQU0sS0FBSztBQUM5RixXQUFLLG9CQUEwQixpQkFBVSxNQUFNLEtBQUssb0JBQW9CLEtBQUssa0JBQWtCLE9BQU8sSUFBSTtBQUMxRyxXQUFLLG9CQUFvQjtBQUFBLElBQzNCLENBQUM7QUFFRCxXQUFPLGlCQUFpQixXQUFXLENBQUMsTUFBTTtBQUN4QyxVQUFJLEVBQUUsV0FBVyxHQUFHO0FBQ2xCLHNCQUFjO0FBQUEsTUFDaEI7QUFBQSxJQUNGLENBQUM7QUFFRCxXQUFPLGlCQUFpQixRQUFRLGFBQWE7QUFBQSxFQUMvQztBQUFBLEVBRVEsZUFBcUI7QUFDM0IsVUFBTSxJQUFJLEtBQUssSUFBSSxHQUFHLE9BQU8sVUFBVTtBQUN2QyxVQUFNLElBQUksS0FBSyxJQUFJLEdBQUcsT0FBTyxXQUFXO0FBQ3hDLFNBQUssT0FBTyxTQUFTLElBQUk7QUFFekIsU0FBSyxPQUFPLE1BQU0sSUFBSSxJQUFJLEtBQUs7QUFDL0IsU0FBSyxPQUFPLHVCQUF1QjtBQUNuQyxTQUFLLFNBQVMsUUFBUSxHQUFHLEdBQUcsS0FBSztBQUFBLEVBQ25DO0FBQUEsRUFFUSxZQUFrQjtBQUN4QixTQUFLLE1BQU0sT0FBTztBQUNsQixRQUFJLENBQUMsS0FBSyxNQUFPO0FBRWpCLFNBQUssU0FBUztBQUNkLFNBQUssU0FBUztBQUNkLFNBQUssUUFBUTtBQUNiLFNBQUssU0FBUztBQUNkLFNBQUssY0FBYztBQUNuQixTQUFLLG9CQUFvQjtBQUN6QixTQUFLLGVBQWU7QUFDcEIsU0FBSywwQkFBMEI7QUFFL0IsU0FBSyxLQUFLLGFBQWE7QUFDdkIsU0FBSyxNQUFNLGNBQWM7QUFDekIsU0FBSyxRQUFRLE1BQU07QUFDbkIsU0FBSyxRQUFRLE1BQU07QUFDbkIsU0FBSyxxQkFBcUI7QUFDMUIscUJBQWlCLElBQUk7QUFFckIsU0FBSyxNQUFNLFFBQVEsY0FBYyxHQUFHO0FBQ3BDLFNBQUssSUFBSSxVQUFVLHNJQUEyQixVQUFVLEdBQUc7QUFDM0QsU0FBSyxJQUFJLEtBQUssS0FBSyxtQkFBbUIsQ0FBQztBQUFBLEVBQ3pDO0FBQUEsRUFFUSxhQUFtQjtBQUN6QixTQUFLLE1BQU0sT0FBTztBQUNsQixVQUFNLE9BQU8sQ0FBQyxLQUFLLE1BQU0sUUFBUTtBQUNqQyxTQUFLLE1BQU0sU0FBUyxJQUFJO0FBQ3hCLFNBQUssU0FBUyxRQUFRO0FBQ3RCLFNBQUssSUFBSSxhQUFhLElBQUk7QUFDMUIsb0JBQWdCLEtBQUssUUFBUTtBQUFBLEVBQy9CO0FBQUEsRUFFUSxpQkFBdUI7QUFDN0IsUUFBSSxLQUFLLFdBQVcsYUFBYSxDQUFDLEtBQUssTUFBTztBQUM5QyxVQUFNLFdBQVcsV0FBVyxLQUFLLEtBQUssU0FBUztBQUMvQyxRQUFJLENBQUMsU0FBVTtBQUNmLFFBQUksS0FBSyxTQUFTLFNBQVMsTUFBTTtBQUMvQixXQUFLLElBQUksVUFBVSxvRUFBZ0IsU0FBUyxPQUFPLEtBQUssTUFBTSxtQ0FBVSxRQUFRLEdBQUc7QUFDbkY7QUFBQSxJQUNGO0FBQ0EsU0FBSyxVQUFVLFNBQVM7QUFDeEIsU0FBSyxLQUFLLGFBQWE7QUFDdkIsU0FBSyxTQUFTO0FBQ2QsU0FBSyxNQUFNLFFBQVEsV0FBVyxHQUFHO0FBQ2pDLFNBQUssSUFBSSxVQUFVLGFBQU0sU0FBUyxNQUFNLG9HQUFvQixVQUFVLEdBQUc7QUFDekUsU0FBSyxJQUFJLEtBQUssS0FBSyxtQkFBbUIsQ0FBQztBQUFBLEVBQ3pDO0FBQUEsRUFFUSxXQUFpQjtBQUN2QixRQUFJLEtBQUssZUFBZSxFQUFHO0FBQzNCLFNBQUssZUFBZTtBQUNwQixTQUFLLE1BQU0sUUFBUSxRQUFRLEdBQUc7QUFFOUIsZUFBVyxLQUFLLEtBQUssTUFBTSxXQUFXO0FBQ3BDLFlBQU0sT0FBTyxFQUFFLEtBQUssU0FBUyxXQUFXLEtBQUssS0FBSyxRQUFRO0FBQzFELFVBQUksT0FBTyxJQUFJO0FBQ2IsVUFBRSxhQUFhO0FBQUEsTUFDakI7QUFBQSxJQUNGO0FBRUEsU0FBSyxRQUFRLHNCQUFzQixLQUFLLEtBQUssUUFBUTtBQUFBLEVBQ3ZEO0FBQUEsRUFFUSxpQkFBNkI7QUFDbkMsUUFBSSxXQUFXO0FBQ2YsUUFBSSxRQUFRO0FBRVosUUFBSSxLQUFLLEtBQUssSUFBSSxNQUFNLEtBQUssS0FBSyxLQUFLLElBQUksU0FBUyxFQUFHLGFBQVk7QUFDbkUsUUFBSSxLQUFLLEtBQUssSUFBSSxNQUFNLEtBQUssS0FBSyxLQUFLLElBQUksV0FBVyxFQUFHLGFBQVk7QUFDckUsUUFBSSxLQUFLLEtBQUssSUFBSSxNQUFNLEtBQUssS0FBSyxLQUFLLElBQUksV0FBVyxFQUFHLFVBQVM7QUFDbEUsUUFBSSxLQUFLLEtBQUssSUFBSSxNQUFNLEtBQUssS0FBSyxLQUFLLElBQUksWUFBWSxFQUFHLFVBQVM7QUFHbkUsVUFBTSxPQUFPLFVBQVUsY0FBYyxVQUFVLFlBQVksSUFBSSxDQUFDO0FBQ2hFLGVBQVcsT0FBTyxNQUFNO0FBQ3RCLFVBQUksQ0FBQyxJQUFLO0FBQ1YsVUFBSSxLQUFLLElBQUksSUFBSSxLQUFLLENBQUMsS0FBSyxDQUFDLElBQUksTUFBTTtBQUNyQyxnQkFBYyxpQkFBVSxNQUFNLElBQUksS0FBSyxDQUFDLEdBQUcsSUFBSSxDQUFDO0FBQUEsTUFDbEQ7QUFDQSxZQUFNLEtBQUssSUFBSSxRQUFRLENBQUMsR0FBRyxTQUFTO0FBQ3BDLFlBQU0sS0FBSyxJQUFJLFFBQVEsQ0FBQyxHQUFHLFNBQVM7QUFDcEMsVUFBSSxLQUFLLE9BQU8sS0FBSyxLQUFLO0FBQ3hCLG1CQUFXLEtBQUs7QUFBQSxNQUNsQixXQUFXLEtBQUssSUFBSSxJQUFJLEtBQUssQ0FBQyxLQUFLLENBQUMsSUFBSSxNQUFNO0FBQzVDLG1CQUFpQixpQkFBVSxNQUFNLENBQUMsSUFBSSxLQUFLLENBQUMsR0FBRyxJQUFJLENBQUM7QUFBQSxNQUN0RDtBQUNBLFVBQUksSUFBSSxRQUFRLENBQUMsR0FBRyxRQUFTLE1BQUssU0FBUztBQUMzQyxVQUFJLElBQUksUUFBUSxDQUFDLEdBQUcsUUFBUyxNQUFLLGVBQWU7QUFDakQ7QUFBQSxJQUNGO0FBRUEsV0FBTztBQUFBLE1BQ0wsVUFBZ0IsaUJBQVUsTUFBTSxVQUFVLElBQUksQ0FBQztBQUFBLE1BQy9DLE9BQWEsaUJBQVUsTUFBTSxPQUFPLElBQUksQ0FBQztBQUFBLElBQzNDO0FBQUEsRUFDRjtBQUFBLEVBRVEsZUFBZSxJQUFrQjtBQUN2QyxRQUFJLENBQUMsS0FBSyxTQUFTLEtBQUssT0FBUTtBQUNoQyxTQUFLLFdBQVc7QUFDaEIsU0FBSyxJQUFJLFlBQVksRUFBRTtBQUN2QixRQUFJLEtBQUssZUFBZSxFQUFHLE1BQUssZ0JBQWdCO0FBQ2hELFFBQUksS0FBSywwQkFBMEIsRUFBRyxNQUFLLDJCQUEyQjtBQUV0RSxVQUFNLFlBQVksS0FBSyxXQUFXO0FBQ2xDLFNBQUssUUFBUSxPQUFPLElBQUksS0FBSyxLQUFLLFVBQVUsU0FBUztBQUNyRCxTQUFLLE1BQU0sT0FBTyxJQUFJLEtBQUssU0FBUyxLQUFLLFFBQVEsT0FBTztBQUN4RCxTQUFLLFFBQVEsT0FBTyxJQUFJLEtBQUssU0FBUyxLQUFLLEtBQUssVUFBVSxLQUFLLFFBQVEsU0FBUyxTQUFTO0FBRXpGLFFBQUksV0FBVztBQUViLFVBQUksV0FBVztBQUNmLGlCQUFXLE9BQU8sS0FBSyxNQUFNLFNBQVM7QUFDcEMsY0FBTSxLQUFLLEtBQUssS0FBSyxTQUFTLElBQUksSUFBSSxTQUFTO0FBQy9DLGNBQU0sS0FBSyxLQUFLLEtBQUssU0FBUyxJQUFJLElBQUksU0FBUztBQUMvQyxZQUFJLEtBQUssS0FBSyxLQUFLLEtBQUssSUFBSSxlQUFlLElBQUksY0FBYztBQUMzRCxxQkFBVztBQUNYO0FBQUEsUUFDRjtBQUFBLE1BQ0Y7QUFDQSxXQUFLLEtBQUssV0FBVztBQUVyQixZQUFNLFFBQVEsS0FBSyxlQUFlO0FBQ2xDLFdBQUssS0FBSyxPQUFPLElBQUksS0FBSyxTQUFTLE9BQU8sS0FBSyxRQUFRLFNBQVMsS0FBSyxRQUFRLFNBQVMsTUFBTTtBQUMxRixhQUFLLE1BQU0sUUFBUSxVQUFVLElBQUk7QUFBQSxNQUNuQyxDQUFDO0FBRUQsV0FBSyx1QkFBdUIsRUFBRTtBQUM5QixXQUFLLGtCQUFrQixFQUFFO0FBR3pCLFdBQUssS0FBSyxLQUFLLFFBQVEsS0FBSyxLQUFLLEtBQUssVUFBVSxNQUFNLEtBQUssSUFBSSxLQUFLLEtBQUssS0FBSyxJQUFJLE1BQU07QUFDdEYsYUFBSztBQUFBLFVBQ0gsS0FBSyxLQUFLLFFBQVEsSUFDZCxxSkFDQTtBQUFBLFFBQ047QUFBQSxNQUNGO0FBQUEsSUFDRixXQUFXLEtBQUssV0FBVyxTQUFTO0FBRWxDLFlBQU0sUUFBUSxLQUFLLFVBQVUsT0FBTztBQUNwQyxZQUFNLFNBQVM7QUFDZixZQUFNLFlBQVksSUFBVTtBQUFBLFFBQzFCLEtBQUssS0FBSyxTQUFTLElBQUksS0FBSyxJQUFJLEtBQUssSUFBSTtBQUFBLFFBQ3pDLEtBQUssS0FBSyxTQUFTLElBQUk7QUFBQSxRQUN2QixLQUFLLEtBQUssU0FBUyxJQUFJLEtBQUssSUFBSSxLQUFLLElBQUk7QUFBQSxNQUMzQztBQUNBLFdBQUssT0FBTyxTQUFTLEtBQUssU0FBUztBQUNuQyxXQUFLLE9BQU8sT0FBTyxLQUFLLEtBQUssU0FBUyxHQUFHLEtBQUssS0FBSyxTQUFTLElBQUksTUFBTSxLQUFLLEtBQUssU0FBUyxDQUFDO0FBQUEsSUFDNUY7QUFHQSxTQUFLLFNBQVMsU0FBUztBQUFBLE1BQ3JCLEtBQUssS0FBSyxTQUFTLElBQUk7QUFBQSxNQUN2QixLQUFLLEtBQUssU0FBUyxJQUFJO0FBQUEsTUFDdkIsS0FBSyxLQUFLLFNBQVMsSUFBSTtBQUFBLElBQ3pCO0FBQ0EsU0FBSyxTQUFTLE9BQU8sU0FBUyxLQUFLLEtBQUssS0FBSyxRQUFRO0FBRXJELFNBQUssTUFBTSxpQkFBaUIsS0FBSyxJQUFJLEtBQUssS0FBSyxLQUFLLElBQUksTUFBTSxLQUFLLFFBQVEsU0FBUyxTQUFTO0FBRTdGLFFBQUksT0FBTyxNQUFNO0FBQ2YsYUFBTyxLQUFLLFFBQVEsS0FBSyxtQkFBbUI7QUFBQSxJQUM5QztBQUNBLFNBQUssSUFBSSxLQUFLLEtBQUssbUJBQW1CLENBQUM7QUFBQSxFQUN6QztBQUFBLEVBRVEsdUJBQXVCLElBQWtCO0FBQy9DLFVBQU0sS0FBSyxLQUFLLEtBQUs7QUFHckIsZUFBVyxLQUFLLEtBQUssTUFBTSxRQUFRO0FBQ2pDLFVBQUksRUFBRSxVQUFXO0FBQ2pCLFlBQU0sS0FBSyxHQUFHLElBQUksRUFBRSxTQUFTO0FBQzdCLFlBQU0sS0FBSyxHQUFHLElBQUksRUFBRSxTQUFTO0FBQzdCLFVBQUksS0FBSyxLQUFLLEtBQUssS0FBSyxNQUFNLEtBQUs7QUFDakMsVUFBRSxZQUFZO0FBQ2QsVUFBRSxlQUFlO0FBQ2pCLFVBQUUsS0FBSyxVQUFVO0FBQ2pCLGFBQUssVUFBVTtBQUNmLGFBQUssZUFBZTtBQUNwQixhQUFLLHFCQUFxQjtBQUMxQixhQUFLLFNBQVM7QUFDZCxhQUFLLE1BQU0sUUFBUSxTQUFTLEdBQUc7QUFBQSxNQUNqQztBQUFBLElBQ0Y7QUFHQSxlQUFXLEtBQUssS0FBSyxNQUFNLFdBQVc7QUFDcEMsVUFBSSxFQUFFLGVBQWUsRUFBRztBQUN4QixZQUFNLEtBQUssR0FBRyxJQUFJLEVBQUUsS0FBSyxTQUFTO0FBQ2xDLFlBQU0sS0FBSyxHQUFHLElBQUksRUFBRSxLQUFLLFNBQVM7QUFDbEMsVUFBSSxLQUFLLEtBQUssS0FBSyxLQUFLLE9BQU8sTUFBTTtBQUNuQyxVQUFFLGVBQWU7QUFDakIsVUFBRSxhQUFhO0FBQ2YsYUFBSyxLQUFLLGdCQUFnQjtBQUMxQixhQUFLLE1BQU0sUUFBUSxRQUFRLEdBQUc7QUFDOUIsYUFBSyxJQUFJLFVBQVUsaU1BQXlDLFFBQVEsQ0FBRztBQUFBLE1BQ3pFO0FBQUEsSUFDRjtBQUdBLFVBQU0sYUFBYSxLQUFLLFFBQVEsbUJBQW1CLElBQUksSUFBSTtBQUMzRCxRQUFJLFlBQVk7QUFDZCxXQUFLLEtBQUs7QUFBQSxRQUNSLFdBQVc7QUFBQSxRQUNYLFdBQVc7QUFBQSxRQUNYLFdBQVc7QUFBQSxRQUNYLFdBQVc7QUFBQSxNQUNiO0FBQ0EsV0FBSyxNQUFNLFFBQVEsUUFBUSxJQUFJO0FBQy9CLFdBQUssTUFBTSxRQUFRLFFBQVEsSUFBSTtBQUMvQixXQUFLLElBQUksVUFBVSxrSkFBNkIsUUFBUSxHQUFHO0FBQUEsSUFDN0Q7QUFHQSxlQUFXLFFBQVEsS0FBSyxNQUFNLE9BQU87QUFDbkMsWUFBTSxLQUFLLEdBQUcsSUFBSSxLQUFLLFdBQVc7QUFDbEMsWUFBTSxLQUFLLEdBQUcsSUFBSSxLQUFLLFdBQVc7QUFDbEMsVUFBSSxLQUFLLEtBQUssS0FBSyxLQUFLLEtBQUssU0FBUyxLQUFLLFFBQVE7QUFDakQsWUFBSSxLQUFLLFNBQVMsUUFBUTtBQUN4QixnQkFBTSxXQUFXLEtBQUssS0FBSztBQUMzQixlQUFLLEtBQUssT0FBTyxLQUFLLElBQUksS0FBSyxLQUFLLEtBQUssT0FBTyxLQUFLLEVBQUU7QUFDdkQsY0FBSSxLQUFLLG9CQUFvQixHQUFHO0FBQzlCLGtCQUFNLFFBQVEsS0FBSyxvQkFBb0I7QUFDdkMsaUJBQUssU0FBUztBQUNkLGlCQUFLLElBQUk7QUFBQSxjQUNQLFVBQUssS0FBSyxNQUFNLG1EQUFXLEtBQUssaUJBQWlCLDhDQUFXLEtBQUs7QUFBQSxjQUNqRTtBQUFBLGNBQ0E7QUFBQSxZQUNGO0FBQ0EsaUJBQUssb0JBQW9CO0FBQ3pCLGlCQUFLLDBCQUEwQjtBQUMvQixpQkFBSyxNQUFNLFFBQVEsY0FBYyxJQUFJO0FBQUEsVUFDdkMsV0FBVyxXQUFXLE1BQU0sS0FBSywyQkFBMkIsR0FBRztBQUM3RCxpQkFBSyxJQUFJLFVBQVUsVUFBSyxLQUFLLE1BQU0scUdBQXFCLFVBQVUsR0FBRztBQUNyRSxpQkFBSywwQkFBMEI7QUFDL0IsaUJBQUssTUFBTSxRQUFRLGNBQWMsR0FBRztBQUFBLFVBQ3RDO0FBQUEsUUFDRixXQUFXLEtBQUssU0FBUyxTQUFTO0FBQ2hDLGdCQUFNLGFBQWEsS0FBSyxLQUFLO0FBQzdCLGVBQUssS0FBSyxTQUFTLEtBQUssSUFBSSxLQUFLLEtBQUssS0FBSyxTQUFTLEtBQUssRUFBRTtBQUMzRCxjQUFJLGFBQWEsTUFBTSxLQUFLLDJCQUEyQixHQUFHO0FBQ3hELGlCQUFLLElBQUksVUFBVSxVQUFLLEtBQUssTUFBTSwrRkFBb0IsU0FBUyxDQUFHO0FBQ25FLGlCQUFLLDBCQUEwQjtBQUMvQixpQkFBSyxNQUFNLFFBQVEsU0FBUyxJQUFJO0FBQUEsVUFDbEM7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUFBLElBQ0Y7QUFHQSxVQUFNLFVBQVUsS0FBSyxLQUFLLGlCQUFpQixHQUFHLEdBQUcsR0FBRyxDQUFDO0FBQ3JELFVBQU0sV0FBVyxLQUFLLEtBQUssZUFBZSxRQUFRLE9BQU8sQ0FBQztBQUMxRCxRQUFJLGFBQWEsS0FBSyxjQUFjO0FBQ2xDLFdBQUssZUFBZTtBQUNwQixXQUFLLFNBQVM7QUFDZCxXQUFLLE1BQU0sUUFBUSxjQUFjLElBQUk7QUFDckMsV0FBSyxJQUFJLFVBQVUsbUJBQU8sUUFBUSx3REFBZ0IsVUFBVSxHQUFHO0FBQUEsSUFDakU7QUFBQSxFQUNGO0FBQUEsRUFFUSxnQkFBZ0IsVUFBd0I7QUFDOUMsU0FBSyxTQUFTO0FBQ2QsU0FBSyxtQkFBbUI7QUFDeEIsU0FBSyxPQUFPLFVBQVUsT0FBTyxVQUFVO0FBQ3ZDLHFCQUFpQixLQUFLO0FBQ3RCLFFBQUksS0FBSyxRQUFRLEtBQUssU0FBUyxXQUFXO0FBQ3hDLFdBQUssU0FBUyxZQUFZLEtBQUs7QUFBQSxJQUNqQztBQUNBLFVBQU0sS0FBSyxLQUFLLEtBQUssWUFBWTtBQUNqQyxRQUFJLEtBQUssS0FBSyxTQUFTLGdCQUFnQjtBQUNyQyxXQUFLLFNBQVMsaUJBQWlCO0FBQUEsSUFDakM7QUFDQSxvQkFBZ0IsS0FBSyxRQUFRO0FBQzdCLFNBQUssSUFBSSxhQUFhLFVBQVUsS0FBSyxtQkFBbUIsQ0FBQztBQUFBLEVBQzNEO0FBQUEsRUFFUSx1QkFBNkI7QUFDbkMsU0FBSyxrQkFBa0I7QUFDdkIsU0FBSyxvQkFBb0I7QUFDekIsU0FBSyxvQkFBb0I7QUFDekIsU0FBSyxtQkFBbUI7QUFDeEIsU0FBSyxPQUFPLFVBQVUsT0FBTyxVQUFVO0FBRXZDLFVBQU0sV0FBVyxDQUFDLEtBQUssSUFBSSxLQUFLLEtBQUssT0FBTztBQUM1QyxVQUFNLFdBQVcsQ0FBQyxLQUFLLElBQUksS0FBSyxLQUFLLE9BQU87QUFDNUMsU0FBSyxVQUFVO0FBQUEsTUFDYixLQUFLLEtBQUssU0FBUyxJQUFJLFdBQVc7QUFBQSxNQUNsQyxLQUFLLEtBQUssU0FBUyxJQUFJO0FBQUEsTUFDdkIsS0FBSyxLQUFLLFNBQVMsSUFBSSxXQUFXO0FBQUEsSUFDcEM7QUFDQSxTQUFLLFdBQVc7QUFBQSxNQUNkLEtBQUssS0FBSyxTQUFTLElBQUksV0FBVztBQUFBLE1BQ2xDLEtBQUssS0FBSyxTQUFTLElBQUk7QUFBQSxNQUN2QixLQUFLLEtBQUssU0FBUyxJQUFJLFdBQVc7QUFBQSxJQUNwQztBQUNBLFNBQUssT0FBTyxTQUFTLEtBQUssS0FBSyxTQUFTO0FBQ3hDLFNBQUssT0FBTyxPQUFPLEtBQUssVUFBVTtBQUFBLEVBQ3BDO0FBQUEsRUFFUSxrQkFBa0IsSUFBa0I7QUFDMUMsVUFBTSxXQUFXLENBQUMsS0FBSyxJQUFJLEtBQUssS0FBSyxPQUFPO0FBQzVDLFVBQU0sV0FBVyxDQUFDLEtBQUssSUFBSSxLQUFLLEtBQUssT0FBTztBQUM1QyxVQUFNLGFBQWEsS0FBSyxJQUFJLEdBQUcsS0FBSyxJQUFJLEtBQUssS0FBSyxLQUFLLElBQUksSUFBSTtBQUMvRCxVQUFNLE9BQU8sTUFBTSxhQUFhO0FBQ2hDLFVBQU0sU0FBUyxNQUFNLGFBQWE7QUFHbEMsUUFBSSxDQUFDLEtBQUssa0JBQWtCO0FBQzFCLFVBQUksS0FBSyxvQkFBb0IsR0FBRztBQUM5QixhQUFLLG9CQUFvQixLQUFLLElBQUksR0FBRyxLQUFLLG9CQUFvQixNQUFNLElBQUksYUFBYSxJQUFJO0FBQUEsTUFDM0YsV0FBVyxLQUFLLElBQUksS0FBSyxLQUFLLEtBQUssSUFBSSxLQUFLO0FBQzFDLGNBQU0sYUFBYSxJQUFJLEtBQUssSUFBSSxDQUFDLE1BQU0sTUFBTSxhQUFhLElBQUk7QUFDOUQsYUFBSyxrQkFBd0IsaUJBQVUsS0FBSyxLQUFLLGlCQUFpQixHQUFHLFVBQVU7QUFDL0UsYUFBSyxvQkFBMEIsaUJBQVUsS0FBSyxLQUFLLG1CQUFtQixHQUFHLFVBQVU7QUFDbkYsWUFBSSxLQUFLLElBQUksS0FBSyxlQUFlLElBQUksS0FBTyxNQUFLLGtCQUFrQjtBQUNuRSxZQUFJLEtBQUssSUFBSSxLQUFLLGlCQUFpQixJQUFJLEtBQU8sTUFBSyxvQkFBb0I7QUFBQSxNQUN6RTtBQUFBLElBQ0Y7QUFFQSxVQUFNLFNBQVMsS0FBSyxLQUFLLFNBQVMsSUFBSTtBQUN0QyxVQUFNLG1CQUFtQixTQUFTO0FBQ2xDLFVBQU0sY0FBYyxLQUFLLE1BQU0sTUFBTSxnQkFBZ0I7QUFDckQsVUFBTSxlQUFlLEtBQUssTUFBTSxrQkFBa0IsSUFBSTtBQUV0RCxVQUFNLGVBQWUsS0FBSyxLQUFLLFVBQVUsS0FBSztBQUM5QyxVQUFNLGlCQUF1QixpQkFBVSxNQUFNLGVBQWUsS0FBSyxtQkFBbUIsTUFBTSxJQUFJO0FBRTlGLFVBQU0sWUFBWSxLQUFLLElBQUksY0FBYyxJQUFJO0FBQzdDLFVBQU0sYUFBYSxLQUFLLElBQUksY0FBYyxJQUFJO0FBQzlDLFVBQU0sVUFBVSxLQUFLLElBQUksWUFBWTtBQUNyQyxVQUFNLFVBQVUsS0FBSyxJQUFJLFlBQVk7QUFFckMsVUFBTSxhQUFhLElBQVU7QUFBQSxNQUMzQixLQUFLLEtBQUssU0FBUyxJQUFJLFVBQVU7QUFBQSxNQUNqQyxTQUFTO0FBQUEsTUFDVCxLQUFLLEtBQUssU0FBUyxJQUFJLFVBQVU7QUFBQSxJQUNuQztBQUVBLFVBQU0sWUFBWSxLQUFLLEtBQUsscUJBQXFCLFdBQVcsR0FBRyxXQUFXLENBQUM7QUFDM0UsUUFBSSxXQUFXLElBQUksWUFBWSxLQUFLO0FBQ2xDLGlCQUFXLElBQUksWUFBWTtBQUFBLElBQzdCO0FBR0EsVUFBTSxhQUFhLEtBQUssSUFBSSxHQUFHLEtBQUssTUFBTSxLQUFLLGlCQUFpQixLQUFLLGlCQUFpQixJQUFJLElBQUk7QUFDOUYsVUFBTSxhQUFhLE1BQU0sYUFBYSxRQUFRLElBQUk7QUFDbEQsVUFBTSxjQUFjLElBQVU7QUFBQSxNQUM1QixLQUFLLEtBQUssU0FBUyxJQUFJLFdBQVc7QUFBQSxNQUNsQztBQUFBLE1BQ0EsS0FBSyxLQUFLLFNBQVMsSUFBSSxXQUFXO0FBQUEsSUFDcEM7QUFFQSxVQUFNLGFBQWEsS0FBSyxtQkFBbUIsS0FBTztBQUNsRCxVQUFNLFNBQVMsSUFBSSxLQUFLLElBQUksQ0FBQyxLQUFLLFVBQVU7QUFDNUMsU0FBSyxVQUFVLEtBQUssWUFBWSxNQUFNO0FBQ3RDLFNBQUssV0FBVyxLQUFLLGFBQWEsTUFBTTtBQUN4QyxTQUFLLE9BQU8sU0FBUyxLQUFLLEtBQUssU0FBUztBQUN4QyxTQUFLLE9BQU8sT0FBTyxLQUFLLFVBQVU7QUFBQSxFQUNwQztBQUFBLEVBRVEscUJBQXdDO0FBQzlDLFVBQU0sSUFBSSxLQUFLLE9BQ1g7QUFBQSxNQUNFLEdBQUcsT0FBTyxLQUFLLEtBQUssU0FBUyxFQUFFLFFBQVEsQ0FBQyxDQUFDO0FBQUEsTUFDekMsR0FBRyxPQUFPLEtBQUssS0FBSyxTQUFTLEVBQUUsUUFBUSxDQUFDLENBQUM7QUFBQSxNQUN6QyxHQUFHLE9BQU8sS0FBSyxLQUFLLFNBQVMsRUFBRSxRQUFRLENBQUMsQ0FBQztBQUFBLE1BQ3pDLFVBQVUsS0FBSyxLQUFLLFlBQVk7QUFBQSxNQUNoQyxTQUFTLE9BQU8sS0FBSyxLQUFLLFFBQVEsUUFBUSxDQUFDLENBQUM7QUFBQSxNQUM1QyxNQUFNLE9BQU8sS0FBSyxLQUFLLEtBQUssUUFBUSxDQUFDLENBQUM7QUFBQSxNQUN0QyxRQUFRLE9BQU8sS0FBSyxLQUFLLE9BQU8sUUFBUSxDQUFDLENBQUM7QUFBQSxNQUMxQyxXQUFXLEtBQUssS0FBSztBQUFBLE1BQ3JCLFFBQVEsS0FBSztBQUFBLE1BQ2IsYUFBYSxLQUFLO0FBQUEsTUFDbEIsWUFBWSxRQUFRLEtBQUssS0FBSyxZQUFZLEtBQU0sUUFBUSxDQUFDLENBQUM7QUFBQSxNQUMxRCxVQUFVLEtBQUs7QUFBQSxJQUNqQixJQUNBO0FBQUEsTUFDRSxHQUFHO0FBQUEsTUFDSCxHQUFHO0FBQUEsTUFDSCxHQUFHO0FBQUEsTUFDSCxVQUFVO0FBQUEsTUFDVixTQUFTO0FBQUEsTUFDVCxNQUFNO0FBQUEsTUFDTixRQUFRO0FBQUEsTUFDUixXQUFXO0FBQUEsTUFDWCxRQUFRO0FBQUEsTUFDUixhQUFhO0FBQUEsTUFDYixZQUFZO0FBQUEsTUFDWixVQUFVO0FBQUEsSUFDWjtBQUVKLFdBQU87QUFBQSxNQUNMLFFBQVEsS0FBSztBQUFBLE1BQ2IsT0FBTyxLQUFLO0FBQUEsTUFDWixXQUFXLEtBQUssSUFBSSxLQUFLLFNBQVMsV0FBVyxLQUFLLEtBQUs7QUFBQSxNQUN2RCxPQUFPO0FBQUEsTUFDUCxTQUFTLEtBQUssVUFBVSxLQUFLLFFBQVEsVUFBVTtBQUFBLE1BQy9DLFFBQVEsS0FBSztBQUFBLE1BQ2IsUUFBUTtBQUFBLE1BQ1IsUUFBUTtBQUFBLFFBQ04sV0FBVyxPQUFPLEtBQUssZ0JBQWdCLFFBQVEsQ0FBQyxDQUFDO0FBQUEsUUFDakQsYUFBYSxPQUFPLEtBQUssa0JBQWtCLFFBQVEsQ0FBQyxDQUFDO0FBQUEsUUFDckQsWUFBWSxLQUFLO0FBQUEsTUFDbkI7QUFBQSxNQUNBLFNBQVM7QUFBQSxRQUNQLGFBQWEsS0FBSyxVQUFVLEtBQUssUUFBUSxTQUFTLFNBQVM7QUFBQSxNQUM3RDtBQUFBLElBQ0Y7QUFBQSxFQUNGO0FBQUEsRUFFUSxxQkFBMkI7QUFDakMsV0FBTyxPQUFPO0FBQUEsTUFDWixPQUFPLEtBQUssbUJBQW1CO0FBQUEsTUFDL0IsS0FBSyxDQUFDLFlBQW9CO0FBQ3hCLGNBQU0sUUFBUSxLQUFLLElBQUksR0FBRyxLQUFLLE1BQU0sVUFBVSxFQUFFLENBQUM7QUFDbEQsY0FBTSxVQUFVLFVBQVU7QUFDMUIsaUJBQVMsSUFBSSxHQUFHLElBQUksT0FBTyxLQUFLO0FBQzlCLGVBQUssZUFBZSxLQUFLLElBQUksTUFBTSxPQUFPLENBQUM7QUFBQSxRQUM3QztBQUNBLGFBQUssU0FBUyxPQUFPLEtBQUssT0FBTyxLQUFLLE1BQU07QUFBQSxNQUM5QztBQUFBLE1BQ0EsT0FBTyxNQUFNO0FBQ1gsYUFBSyxTQUFTO0FBQUEsTUFDaEI7QUFBQSxNQUNBLFFBQVEsTUFBTTtBQUNaLGFBQUssU0FBUztBQUFBLE1BQ2hCO0FBQUEsTUFDQSxZQUFZLENBQUMsTUFBbUI7QUFDOUIsYUFBSyxRQUFRLFdBQVcsR0FBRyxJQUFJO0FBQy9CLGFBQUssSUFBSSxLQUFLLEtBQUssbUJBQW1CLENBQUM7QUFBQSxNQUN6QztBQUFBLE1BQ0EsWUFBWSxDQUFDLFNBQWtEO0FBQzdELFlBQUksU0FBUyxXQUFXLFNBQVMsUUFBUTtBQUN2QyxnQkFBTSxPQUFPLEtBQUssTUFBTSxNQUFNLEtBQUssQ0FBQyxNQUFNLEVBQUUsU0FBUyxJQUFJO0FBQ3pELGNBQUksTUFBTTtBQUNSLGtCQUFNLE9BQU8sS0FBSyxLQUFLLGVBQWUsS0FBSyxPQUFPLENBQUM7QUFDbkQsaUJBQUssS0FBSyxTQUFTLEtBQUssS0FBSyxVQUFVO0FBQ3ZDLGlCQUFLLEtBQUssVUFBVSxLQUFLLE1BQU0sQ0FBQyxLQUFLLFFBQVEsR0FBRyxDQUFDLEtBQUssUUFBUSxDQUFDO0FBQy9ELGlCQUFLLEtBQUssUUFBUTtBQUNsQixpQkFBSyxxQkFBcUI7QUFBQSxVQUM1QjtBQUFBLFFBQ0YsV0FBVyxTQUFTLFNBQVM7QUFDM0IsZ0JBQU0sSUFBSSxLQUFLLE1BQU0sT0FBTyxLQUFLLENBQUMsU0FBUyxDQUFDLEtBQUssU0FBUztBQUMxRCxjQUFJLEdBQUc7QUFDTCxpQkFBSyxLQUFLLFNBQVMsS0FBSyxFQUFFLFFBQVE7QUFDbEMsaUJBQUsscUJBQXFCO0FBQUEsVUFDNUI7QUFBQSxRQUNGLFdBQVcsU0FBUyxZQUFZO0FBQzlCLGdCQUFNLElBQUksS0FBSyxNQUFNLFVBQVUsQ0FBQztBQUNoQyxjQUFJLEdBQUc7QUFDTCxpQkFBSyxLQUFLLFNBQVMsS0FBSyxFQUFFLEtBQUssUUFBUTtBQUN2QyxpQkFBSyxxQkFBcUI7QUFBQSxVQUM1QjtBQUFBLFFBQ0Y7QUFDQSxhQUFLLFNBQVMsT0FBTyxLQUFLLE9BQU8sS0FBSyxNQUFNO0FBQUEsTUFDOUM7QUFBQSxNQUNBLGtCQUFrQixDQUFDLGNBQWMsSUFBSSxjQUF1QjtBQUMxRCxjQUFNLFVBQVUsS0FBSyxLQUFLLGlCQUFpQixLQUFLLEtBQUssU0FBUyxHQUFHLEtBQUssS0FBSyxTQUFTLENBQUM7QUFDckYsYUFBSyxRQUFRLGFBQWEsUUFBUSxPQUFPLEdBQUcsYUFBYSxTQUFTO0FBQ2xFLGFBQUssU0FBUyxPQUFPLEtBQUssT0FBTyxLQUFLLE1BQU07QUFBQSxNQUM5QztBQUFBLElBQ0Y7QUFBQSxFQUNGO0FBQUEsRUFFUSxLQUFLLE1BQW9CO0FBQy9CLDBCQUFzQixDQUFDLE1BQU0sS0FBSyxLQUFLLENBQUMsQ0FBQztBQUN6QyxTQUFLLE1BQU0sT0FBTyxJQUFJO0FBQ3RCLFVBQU0sS0FBSyxLQUFLLElBQUksS0FBSyxNQUFNLFNBQVMsR0FBRyxJQUFJO0FBQy9DLFFBQUksS0FBSyxTQUFTLENBQUMsS0FBSyxRQUFRO0FBQzlCLFdBQUssZUFBZSxFQUFFO0FBQ3RCLFdBQUssU0FBUyxPQUFPLEtBQUssT0FBTyxLQUFLLE1BQU07QUFBQSxJQUM5QztBQUFBLEVBQ0Y7QUFDRjtBQUVBLElBQUksa0JBQWtCOyIsCiAgIm5hbWVzIjogWyJUSFJFRSIsICJUSFJFRSIsICJkeCIsICJkeiIsICJUSFJFRSIsICJHTFRGTG9hZGVyIiwgIlRIUkVFIiwgIlRIUkVFIiwgIkdMVEZMb2FkZXIiLCAiR0xURkxvYWRlciJdCn0K
