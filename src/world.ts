import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROAD_WIDTH, ScenicRoad } from './road';

export interface AcornItem {
  mesh: THREE.Object3D;
  baseY: number;
  position: THREE.Vector3;
  collected: boolean;
  respawnTimer: number;
  phase: number;
}

export interface HedgehogEntity {
  mesh: THREE.Object3D;
  roadT: number;
  lateral: number;
  dir: number;
  speed: number;
  maxLateral: number;
  pauseTimer: number;
  bumpCooldown: number;
  wobblePhase: number;
}

export interface ServiceSpot {
  kind: 'onsen' | 'rest';
  nameJa: string;
  position: THREE.Vector3;
  zoneCenter: THREE.Vector3;
  radius: number;
  roadT: number;
  steamParticles?: { mesh: THREE.Mesh; offset: THREE.Vector3; phase: number; speed: number }[];
}

export interface PuddleZone {
  mesh: THREE.Mesh;
  position: THREE.Vector3;
  baseRadius: number;
  activeRadius: number;
}

function groundAndShadow(obj: THREE.Object3D, targetHeight?: number): THREE.Object3D {
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  box.getSize(size);
  if (targetHeight && size.y > 0.001) {
    const scale = targetHeight / size.y;
    obj.scale.multiplyScalar(scale);
  }
  const scaledBox = new THREE.Box3().setFromObject(obj);
  obj.position.y -= scaledBox.min.y;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return obj;
}

export class ScenicWorld {
  public readonly group = new THREE.Group();
  public readonly acorns: AcornItem[] = [];
  public readonly hedgehogs: HedgehogEntity[] = [];
  public readonly spots: ServiceSpot[] = [];
  public readonly puddles: PuddleZone[] = [];

  private road: ScenicRoad;
  private loader = new GLTFLoader();

  constructor(road: ScenicRoad) {
    this.road = road;
  }

  public async populate(): Promise<void> {
    const [pineGltf, autumnGltf, acornGltf, hogGltf, onsenGltf, restGltf] = await Promise.all([
      this.loader.loadAsync('assets/models/pine_tree.glb'),
      this.loader.loadAsync('assets/models/autumn_tree.glb'),
      this.loader.loadAsync('assets/models/golden_acorn.glb'),
      this.loader.loadAsync('assets/models/hedgehog.glb'),
      this.loader.loadAsync('assets/models/onsen_spot.glb'),
      this.loader.loadAsync('assets/models/rest_stop.glb'),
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

  private placeServiceSpots(onsenProto: THREE.Object3D, restProto: THREE.Object3D): void {
    const restConfigs = [
      { t: 0.14, side: 1, nameJa: '木漏れ日 休憩所' },
      { t: 0.54, side: -1, nameJa: '峠の給油スタンド' },
      { t: 0.86, side: 1, nameJa: 'どんぐり茶屋 休憩所' },
    ];
    const onsenConfigs = [
      { t: 0.34, side: 1, nameJa: 'せせらぎ露天温泉' },
      { t: 0.68, side: -1, nameJa: '見晴らしの湯' },
      { t: 0.94, side: -1, nameJa: '森かげ温泉' },
    ];

    const ringGeo = new THREE.RingGeometry(3.4, 3.85, 28);
    ringGeo.rotateX(-Math.PI / 2);

    const steamGeo = new THREE.SphereGeometry(0.42, 8, 6);
    const steamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });

    for (const cfg of restConfigs) {
      const roadInfo = this.road.getPointOnRoad(cfg.t, cfg.side * 8.8);
      const zoneInfo = this.road.getPointOnRoad(cfg.t, cfg.side * 4.4);
      const model = restProto.clone(true);
      model.position.copy(roadInfo.position);
      const faceDir = roadInfo.right.clone().multiplyScalar(-cfg.side);
      model.rotation.y = Math.atan2(faceDir.x, faceDir.z);
      this.group.add(model);

      // Subtle golden ground pull-over marker
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf0b53a,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(zoneInfo.position.x, zoneInfo.position.y + 0.08, zoneInfo.position.z);
      this.group.add(ring);

      this.spots.push({
        kind: 'rest',
        nameJa: cfg.nameJa,
        position: roadInfo.position.clone(),
        zoneCenter: zoneInfo.position.clone(),
        radius: 5.8,
        roadT: cfg.t,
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

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x45b8cc,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.set(zoneInfo.position.x, zoneInfo.position.y + 0.08, zoneInfo.position.z);
      this.group.add(ring);

      // Rising warm steam puffs above the hot spring
      const steamParticles: { mesh: THREE.Mesh; offset: THREE.Vector3; phase: number; speed: number }[] = [];
      for (let i = 0; i < 8; i++) {
        const puff = new THREE.Mesh(steamGeo, steamMat.clone());
        const angle = (i / 8) * Math.PI * 2;
        const rad = 0.6 + (i % 3) * 0.55;
        const offset = new THREE.Vector3(Math.cos(angle) * rad, 0.8, Math.sin(angle) * rad);
        puff.position.copy(roadInfo.position).add(offset);
        this.group.add(puff);
        steamParticles.push({
          mesh: puff,
          offset,
          phase: (i / 8) * Math.PI * 2,
          speed: 0.65 + (i % 3) * 0.18,
        });
      }

      this.spots.push({
        kind: 'onsen',
        nameJa: cfg.nameJa,
        position: roadInfo.position.clone(),
        zoneCenter: zoneInfo.position.clone(),
        radius: 6.2,
        roadT: cfg.t,
        steamParticles,
      });
    }
  }

  private placeTrees(pineProto: THREE.Object3D, autumnProto: THREE.Object3D): void {
    // Deterministic pseudo-random helper so layout is stable across runs
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const placed: THREE.Vector3[] = [];
    for (let i = 0; i < 240; i++) {
      const x = (rand() - 0.5) * 490;
      const z = (rand() - 0.5) * 430;
      const nearest = this.road.getNearestSample(x, z);
      // Keep road & shoulders clear, plus clear around service spots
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
      placed.push(new THREE.Vector3(x, y, z));
    }
  }

  private placeMileposts(): void {
    const postGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.15, 7);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.85 });
    const capGeo = new THREE.SphereGeometry(0.13, 8, 6);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xf7e3a8,
      emissive: 0xd9a834,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    });

    const count = 48;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const side = i % 2 === 0 ? 1 : -1;
      const info = this.road.getPointOnRoad(t, side * (ROAD_WIDTH * 0.5 + 1.05));
      // Skip if right in front of a service spot
      let skip = false;
      for (const s of this.spots) {
        if (info.position.distanceTo(s.zoneCenter) < 8.5) {
          skip = true;
          break;
        }
      }
      if (skip) continue;

      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(info.position.x, info.position.y + 0.55, info.position.z);
      post.castShadow = true;
      this.group.add(post);

      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(info.position.x, info.position.y + 1.15, info.position.z);
      this.group.add(cap);
    }
  }

  private placeAcorns(acornProto: THREE.Object3D): void {
    const count = 36;
    for (let i = 0; i < count; i++) {
      // Leave first 2% clear so the opening spawn sightline is super clean,
      // then put the first shiny golden acorn clearly visible ahead!
      const t = (0.025 + (i / count) * 0.96) % 1;
      const laneOffsets = [-2.6, 0.0, 2.6, -1.8, 1.8];
      const lat = laneOffsets[i % laneOffsets.length];
      const info = this.road.getPointOnRoad(t, lat);

      const mesh = acornProto.clone(true);
      const baseY = info.position.y + 0.65;
      mesh.position.set(info.position.x, baseY, info.position.z);
      this.group.add(mesh);

      this.acorns.push({
        mesh,
        baseY,
        position: new THREE.Vector3(info.position.x, baseY, info.position.z),
        collected: false,
        respawnTimer: 0,
        phase: i * 0.7,
      });
    }
  }

  private placeHedgehogs(hogProto: THREE.Object3D): void {
    const tList = [0.09, 0.19, 0.28, 0.39, 0.49, 0.60, 0.72, 0.81, 0.90, 0.96];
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
        speed: 1.05 + (i % 3) * 0.25,
        maxLateral: ROAD_WIDTH * 0.46,
        pauseTimer: 0,
        bumpCooldown: 0,
        wobblePhase: i * 1.1,
      });
    }
  }

  private placePuddles(): void {
    const puddleGeo = new THREE.CircleGeometry(1, 20);
    puddleGeo.rotateX(-Math.PI / 2);

    const count = 18;
    for (let i = 0; i < count; i++) {
      const t = (0.055 + (i / count) * 0.92) % 1;
      const lat = ((i % 3) - 1) * 1.95;
      const info = this.road.getPointOnRoad(t, lat);
      const baseRadius = 1.9 + (i % 3) * 0.55;

      const mat = new THREE.MeshStandardMaterial({
        color: 0x4b748f,
        roughness: 0.08,
        metalness: 0.45,
        transparent: true,
        opacity: 0.62,
      });
      const mesh = new THREE.Mesh(puddleGeo, mat);
      mesh.position.set(info.position.x, info.position.y + 0.09, info.position.z);
      mesh.scale.set(baseRadius * 0.45, 1, baseRadius * 0.45);
      mesh.receiveShadow = true;
      this.group.add(mesh);

      this.puddles.push({
        mesh,
        position: info.position.clone(),
        baseRadius,
        activeRadius: baseRadius * 0.45,
      });
    }
  }

  public resetEntities(): void {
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

  public update(dt: number, elapsed: number, wetness: number): void {
    // Animate golden acorns (spin + bob + gentle respawn after 65s)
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

    // Animate wandering hedgehogs across the road
    for (const h of this.hedgehogs) {
      if (h.bumpCooldown > 0) h.bumpCooldown -= dt;
      if (h.pauseTimer > 0) {
        h.pauseTimer -= dt;
        // Cute nervous hop while paused for bell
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
      // Hedgehog model faces +Y in Blender -> -Z in glTF, so add PI to align facing
      h.mesh.rotation.y = Math.atan2(moveDir.x, moveDir.z) + Math.PI;
      h.wobblePhase += dt * 9;
      h.mesh.rotation.z = Math.sin(h.wobblePhase) * 0.08;
    }

    // Animate rising onsen steam
    for (const spot of this.spots) {
      if (!spot.steamParticles) continue;
      for (const p of spot.steamParticles) {
        const cycle = (elapsed * p.speed + p.phase) % 1;
        p.mesh.position.set(
          spot.position.x + p.offset.x + Math.sin(elapsed * 1.4 + p.phase) * 0.3,
          spot.position.y + 0.5 + cycle * 3.4,
          spot.position.z + p.offset.z,
        );
        const s = 0.55 + cycle * 1.25;
        p.mesh.scale.setScalar(s);
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.sin(cycle * Math.PI) * 0.42;
      }
    }

    // Scale puddles with rain wetness (small damp patches when sunny, deep wide puddles when raining)
    const puddleFactor = THREE.MathUtils.lerp(0.32, 1.15, wetness);
    for (const pud of this.puddles) {
      const targetR = pud.baseRadius * puddleFactor;
      pud.activeRadius = THREE.MathUtils.lerp(pud.activeRadius, targetR, Math.min(1, dt * 1.2));
      pud.mesh.scale.set(pud.activeRadius, 1, pud.activeRadius * 0.78);
      const mat = pud.mesh.material as THREE.MeshStandardMaterial;
      mat.opacity = THREE.MathUtils.lerp(0.28, 0.78, wetness);
    }
  }
}
