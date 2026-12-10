import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ScenicRoad } from './road';
import { WeatherType } from './types';

export type VehicleKind = 'hatchback' | 'kei_truck' | 'camper_van';

interface VehiclePrototype {
  kind: VehicleKind;
  scene: THREE.Object3D;
  halfWidth: number;
  halfLength: number;
  wheelRadius: number;
  headlightZ: number;
  headlightX: number;
  headlightY: number;
  palette: number[];
}

export interface OncomingVehicle {
  kind: VehicleKind;
  root: THREE.Group;
  model: THREE.Object3D;
  wheels: THREE.Object3D[];
  headlightMats: THREE.MeshStandardMaterial[];
  beamCones: THREE.Mesh[];
  roadT: number;
  lateral: number;
  baseSpeed: number;
  currentSpeed: number;
  halfWidth: number;
  halfLength: number;
  wheelRadius: number;
  wheelSpin: number;
  position: THREE.Vector3;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  hitCooldown: number;
  brakeTimer: number;
  flashTimer: number;
  bobPhase: number;
}

export interface TrafficCollisionResult {
  vehicle: OncomingVehicle;
  /** World-space position correction to separate bike cleanly from the vehicle */
  separationX: number;
  separationZ: number;
  /** Normalized knockback direction away from the vehicle */
  normalX: number;
  normalZ: number;
}

const PROTOTYPE_CONFIGS: {
  kind: VehicleKind;
  url: string;
  targetHeight: number;
  halfWidth: number;
  halfLength: number;
  wheelRadius: number;
  headlightX: number;
  headlightY: number;
  headlightZ: number;
  palette: number[];
}[] = [
  {
    kind: 'hatchback',
    url: 'assets/models/car_hatchback.glb',
    targetHeight: 1.56,
    halfWidth: 0.86,
    halfLength: 1.72,
    wheelRadius: 0.32,
    headlightX: 0.54,
    headlightY: 0.68,
    headlightZ: -1.68,
    palette: [0xf0c966, 0x82c4a8, 0xe88b78, 0x84b8d9, 0xc2a8d8],
  },
  {
    kind: 'kei_truck',
    url: 'assets/models/car_kei_truck.glb',
    targetHeight: 1.76,
    halfWidth: 0.80,
    halfLength: 1.66,
    wheelRadius: 0.29,
    headlightX: 0.48,
    headlightY: 0.78,
    headlightZ: -1.62,
    palette: [0xf2ede0, 0xa9bfa6, 0xa8c6d9, 0xe6d3b3],
  },
  {
    kind: 'camper_van',
    url: 'assets/models/car_camper_van.glb',
    targetHeight: 2.08,
    halfWidth: 0.90,
    halfLength: 1.96,
    wheelRadius: 0.34,
    headlightX: 0.56,
    headlightY: 0.76,
    headlightZ: -1.94,
    palette: [0x67b0a3, 0xd97d54, 0xe0b24c, 0x769ec2],
  },
];

// Right-side opposing lane center (ROAD_WIDTH = 9.0, center line at 0, right edge at +4.5)
const OPPOSING_LANE_CENTER = 2.25;

export class OncomingTrafficSystem {
  public readonly group = new THREE.Group();
  public readonly vehicles: OncomingVehicle[] = [];

  private road: ScenicRoad;
  private loader = new GLTFLoader();
  private prototypes: VehiclePrototype[] = [];
  private beamGeo: THREE.ConeGeometry;
  private beamTex: THREE.CanvasTexture;

  private nextSpawnTimer = 5.0;
  private kindCounter = 0;

  constructor(road: ScenicRoad) {
    this.road = road;
    // Soft tapered headlight light-cone geometry extending along -Z from the lamp
    this.beamGeo = new THREE.ConeGeometry(0.72, 4.8, 18, 1, true);
    // Shift tip to origin and orient cone to extend along -Z
    this.beamGeo.translate(0, -2.4, 0);
    this.beamGeo.rotateX(Math.PI / 2);

    // Smooth vertical alpha-fade texture (bright near lamp tip v=1, fading smoothly to 0 at far end v=0)
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0.0, 'rgba(255, 246, 210, 0.95)');
    grad.addColorStop(0.35, 'rgba(255, 244, 198, 0.48)');
    grad.addColorStop(0.75, 'rgba(255, 240, 188, 0.12)');
    grad.addColorStop(1.0, 'rgba(255, 240, 188, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 64);
    this.beamTex = new THREE.CanvasTexture(canvas);
    this.beamTex.colorSpace = THREE.SRGBColorSpace;
  }

  public async load(): Promise<void> {
    const loaded = await Promise.all(
      PROTOTYPE_CONFIGS.map(async (cfg) => {
        const gltf = await this.loader.loadAsync(cfg.url);
        const scene = gltf.scene;
        const box = new THREE.Box3().setFromObject(scene);
        const size = new THREE.Vector3();
        box.getSize(size);
        if (size.y > 0.001) {
          const scale = cfg.targetHeight / size.y;
          scene.scale.multiplyScalar(scale);
        }
        const scaledBox = new THREE.Box3().setFromObject(scene);
        scene.position.y -= scaledBox.min.y;
        scene.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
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
          palette: cfg.palette,
        };
      }),
    );
    this.prototypes = loaded;
  }

  public reset(): void {
    for (const v of this.vehicles) {
      this.disposeVehicle(v);
    }
    this.vehicles.length = 0;
    this.nextSpawnTimer = 5.0;
    this.kindCounter = 0;
  }

  private disposeVehicle(v: OncomingVehicle): void {
    this.group.remove(v.root);
    for (const cone of v.beamCones) {
      (cone.material as THREE.Material).dispose();
    }
    for (const mat of v.headlightMats) {
      mat.dispose();
    }
  }

  public spawnAheadOf(playerT: number, aheadMeters = 122, forcedKindIdx?: number): OncomingVehicle | null {
    if (this.prototypes.length === 0) return null;

    const protoIdx =
      forcedKindIdx !== undefined
        ? ((forcedKindIdx % this.prototypes.length) + this.prototypes.length) % this.prototypes.length
        : this.kindCounter++ % this.prototypes.length;
    const proto = this.prototypes[protoIdx];

    const spawnT = (((playerT + aheadMeters / this.road.totalLength) % 1) + 1) % 1;
    // Keep gentle spacing between oncoming vehicles so it stays peaceful
    if (forcedKindIdx === undefined) {
      for (const existing of this.vehicles) {
        const dT = Math.abs((((existing.roadT - spawnT + 1.5) % 1) - 0.5));
        if (dT * this.road.totalLength < 105) {
          return null;
        }
      }
    }

    const root = new THREE.Group();
    root.rotation.order = 'YXZ';

    const model = proto.scene.clone(true);
    const tintHex = proto.palette[Math.floor(Math.random() * proto.palette.length)];
    const wheels: THREE.Object3D[] = [];
    const headlightMats: THREE.MeshStandardMaterial[] = [];

    model.traverse((obj) => {
      if (obj.name === 'Wheel_FL' || obj.name === 'Wheel_FR' || obj.name === 'Wheel_RL' || obj.name === 'Wheel_RR') {
        wheels.push(obj);
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (mat && mat.name === 'BodyPaint') {
          const clonedMat = mat.clone();
          clonedMat.color.setHex(tintHex);
          mesh.material = clonedMat;
        } else if (mat && mat.name === 'HeadlightMat') {
          const clonedMat = mat.clone();
          clonedMat.emissive.setHex(0xfff1c4);
          clonedMat.emissiveIntensity = 0.35;
          mesh.material = clonedMat;
          headlightMats.push(clonedMat);
        }
      }
    });

    root.add(model);

    // Subtle warm headlight beams that light up smoothly in rain and fog
    const beamCones: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const beamMat = new THREE.MeshBasicMaterial({
        color: 0xfff4cc,
        map: this.beamTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      });
      const cone = new THREE.Mesh(this.beamGeo, beamMat);
      cone.position.set(side * proto.headlightX, proto.headlightY, proto.headlightZ - 0.04);
      cone.rotation.x = -0.05; // Gentle downward aim along the road
      cone.visible = false;
      root.add(cone);
      beamCones.push(cone);
    }

    const lateral = OPPOSING_LANE_CENTER + (Math.random() - 0.5) * 0.24;
    const baseSpeed = 9.8 + Math.random() * 2.6; // ~35–45 km/h relaxed country pace

    const vehicle: OncomingVehicle = {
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
      position: new THREE.Vector3(),
      forward: new THREE.Vector3(0, 0, 1),
      right: new THREE.Vector3(-1, 0, 0),
      hitCooldown: 0,
      brakeTimer: 0,
      flashTimer: 0,
      bobPhase: Math.random() * Math.PI * 2,
    };

    this.syncVehicleTransform(vehicle, 0);
    this.group.add(root);
    this.vehicles.push(vehicle);
    return vehicle;
  }

  public flashNearbyHeadlights(bikePos: THREE.Vector3): void {
    for (const v of this.vehicles) {
      if (v.position.distanceTo(bikePos) < 34) {
        v.flashTimer = 0.6;
      }
    }
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3, weather: WeatherType, isPlaying: boolean): void {
    const nearest = this.road.getNearestSample(playerPos.x, playerPos.z);
    const playerT = nearest.sample.t;

    // Occasional ("時々") spawning on peaceful country road while playing
    if (isPlaying && this.prototypes.length > 0) {
      this.nextSpawnTimer -= dt;
      if (this.nextSpawnTimer <= 0) {
        if (this.vehicles.length < 2) {
          const spawnDist = 115 + Math.random() * 22;
          this.spawnAheadOf(playerT, spawnDist);
        }
        // 9–17 seconds between spawns for a relaxed, occasional countryside cadence
        this.nextSpawnTimer = 9.0 + Math.random() * 8.0;
      }
    }

    const weatherSpeedMult = weather === 'fog' ? 0.82 : weather === 'rain' ? 0.88 : 1.0;
    const baseEmissive = weather === 'fog' ? 3.2 : weather === 'rain' ? 2.2 : 0.3;
    const baseBeamOpacity = weather === 'fog' ? 0.48 : weather === 'rain' ? 0.32 : 0.0;

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.hitCooldown > 0) v.hitCooldown = Math.max(0, v.hitCooldown - dt);
      if (v.brakeTimer > 0) v.brakeTimer = Math.max(0, v.brakeTimer - dt);
      if (v.flashTimer > 0) v.flashTimer = Math.max(0, v.flashTimer - dt);

      const targetSpeed = v.baseSpeed * weatherSpeedMult * (v.brakeTimer > 0 ? 0.42 : 1.0);
      v.currentSpeed = THREE.MathUtils.lerp(v.currentSpeed, targetSpeed, Math.min(1, dt * 4.5));

      // Advance in opposing direction (decreasing roadT)
      v.roadT = (((v.roadT - (v.currentSpeed / this.road.totalLength) * dt) % 1) + 1) % 1;
      v.wheelSpin += (v.currentSpeed / v.wheelRadius) * dt;

      this.syncVehicleTransform(v, elapsed);

      // Update headlight glow and weather beam cones
      const flashBoost = v.flashTimer > 0 && Math.sin(v.flashTimer * 28) > 0 ? 2.2 : 0;
      const emissiveTarget = baseEmissive + flashBoost;
      for (const mat of v.headlightMats) {
        mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, emissiveTarget, Math.min(1, dt * 6));
      }
      const beamTarget = Math.min(0.32, baseBeamOpacity + (flashBoost > 0 ? 0.12 : 0));
      for (const cone of v.beamCones) {
        const mat = cone.material as THREE.MeshBasicMaterial;
        mat.opacity = THREE.MathUtils.lerp(mat.opacity, beamTarget, Math.min(1, dt * 5));
        cone.visible = mat.opacity > 0.015;
      }

      // Despawn cleanly once well behind the player (or far away after a warp)
      const deltaT = (((v.roadT - playerT + 1.5) % 1) - 0.5);
      const signedAheadMeters = deltaT * this.road.totalLength;
      if (signedAheadMeters < -42 || signedAheadMeters > 195) {
        this.disposeVehicle(v);
        this.vehicles.splice(i, 1);
      }
    }
  }

  private syncVehicleTransform(v: OncomingVehicle, elapsed: number): void {
    const stepT = 2.2 / this.road.totalLength;
    const nowInfo = this.road.getPointOnRoad(v.roadT, v.lateral);
    const aheadInfo = this.road.getPointOnRoad(v.roadT - stepT, v.lateral);

    v.position.copy(nowInfo.position);
    v.root.position.copy(v.position);

    const dir = aheadInfo.position.clone().sub(nowInfo.position);
    const horiz = Math.hypot(dir.x, dir.z);
    if (horiz > 0.001) {
      v.forward.copy(dir).normalize();
      v.right.crossVectors(v.forward, new THREE.Vector3(0, 1, 0)).normalize();
      // Model forward is local -Z
      v.root.rotation.y = Math.atan2(-dir.x, -dir.z);
      v.root.rotation.x = THREE.MathUtils.clamp(Math.atan2(dir.y, horiz), -0.25, 0.25);
    }

    // Subtle cozy suspension bob & wheel rotation
    v.model.position.y = Math.sin(elapsed * 11 + v.bobPhase) * 0.014;
    for (const w of v.wheels) {
      w.rotation.x = -v.wheelSpin;
    }
  }

  public checkBikeCollision(bikePos: THREE.Vector3, bikeRadius = 0.68): TrafficCollisionResult | null {
    for (const v of this.vehicles) {
      if (v.hitCooldown > 0) continue;

      const relX = bikePos.x - v.position.x;
      const relZ = bikePos.z - v.position.z;
      // Quick broad-phase check
      if (relX * relX + relZ * relZ > 16) continue;

      // Project into vehicle's local XZ frame
      const localX = relX * v.right.x + relZ * v.right.z;
      const localZ = relX * v.forward.x + relZ * v.forward.z;

      const clampedX = THREE.MathUtils.clamp(localX, -v.halfWidth, v.halfWidth);
      const clampedZ = THREE.MathUtils.clamp(localZ, -v.halfLength, v.halfLength);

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

        if (distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          nxLocal = dx / dist;
          nzLocal = dz / dist;
          pushDist = bikeRadius - dist + 0.35;
        } else {
          // Bike center is inside box: push toward the player's left lane (+v.right is player's left!)
          // Note: v.forward = -roadTangent, so v.right = (-roadTangent) x up = -roadRight (player's left lane!)
          nxLocal = 1;
          nzLocal = 0.35;
          const len = Math.hypot(nxLocal, nzLocal);
          nxLocal /= len;
          nzLocal /= len;
          pushDist = v.halfWidth - Math.abs(localX) + bikeRadius + 0.35;
        }

        // Convert local normal to world XZ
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
          normalZ,
        };
      }
    }
    return null;
  }
}
