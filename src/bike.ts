import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { SHOULDER_LIMIT, ScenicRoad } from './road';
import { TIRE_SPECS, WeatherType } from './types';

export interface DriveInput {
  throttle: number; // -1..1
  steer: number;    // -1 (left) .. 1 (right)
}

export class CubMotorcycle {
  public readonly root = new THREE.Group();
  public readonly modelContainer = new THREE.Group();
  public position = new THREE.Vector3();
  public heading = 0; // radians, 0 = -Z forward
  public speed = 0;   // m/s
  public tireLevel = 1;
  public fuel = 100;
  public energy = 100;
  public distanceM = 0;
  public inPuddle = false;

  private wheelFront: THREE.Object3D | null = null;
  private wheelRear: THREE.Object3D | null = null;
  private handlebarPivot: THREE.Object3D | null = null;
  private scarfTail: THREE.Object3D | null = null;
  private tireMeshes: THREE.Mesh[] = [];
  private rimMeshes: THREE.Mesh[] = [];
  private headlight: THREE.SpotLight;
  private headlightTarget = new THREE.Object3D();

  private currentLean = 0;
  private currentSteerAngle = 0;
  private wheelSpin = 0;
  private slipVelocity = 0;
  private splashTimer = 0;
  private stunTimer = 0;
  private hitWobbleTimer = 0;
  private knockbackVel = new THREE.Vector3();

  private road: ScenicRoad;

  constructor(road: ScenicRoad) {
    this.road = road;
    this.root.add(this.modelContainer);

    // Warm touring headlight for fog & rain visibility
    this.headlight = new THREE.SpotLight(0xfff1c8, 0, 38, Math.PI / 4.5, 0.55, 1.3);
    this.headlight.position.set(0, 1.15, -0.85);
    this.headlightTarget.position.set(0, 0.3, -12);
    this.root.add(this.headlight);
    this.root.add(this.headlightTarget);
    this.headlight.target = this.headlightTarget;
  }

  public async load(): Promise<void> {
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync('assets/models/cub_rider.glb');
    const scene = gltf.scene;

    // Ground the bike neatly at y = 0 and scale to ~1.65m tall
    const box = new THREE.Box3().setFromObject(scene);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (size.y > 0.001) {
      const s = 1.68 / size.y;
      scene.scale.multiplyScalar(s);
    }
    const scaledBox = new THREE.Box3().setFromObject(scene);
    scene.position.y -= scaledBox.min.y;

    scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (mesh.name.includes('Tire')) {
          this.tireMeshes.push(mesh);
        } else if (mesh.name.includes('Rim')) {
          this.rimMeshes.push(mesh);
        }
      }
      if (obj.name === 'WheelFront') this.wheelFront = obj;
      if (obj.name === 'WheelRear') this.wheelRear = obj;
      if (obj.name === 'HandlebarPivot') this.handlebarPivot = obj;
      if (obj.name === 'ScarfTailPivot') this.scarfTail = obj;
    });

    this.modelContainer.add(scene);
    this.applyTireVisuals();
    this.resetToStart();
  }

  public resetToStart(): void {
    // Start neatly in the left-side driving lane
    const start = this.road.getPointOnRoad(0.0, -1.65);
    this.position.copy(start.position);
    // Tangent points forward along spline; model forward is -Z, so heading = atan2(-tx, -tz)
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

  public upgradeTires(): boolean {
    if (this.tireLevel >= TIRE_SPECS.length) return false;
    this.tireLevel++;
    this.applyTireVisuals();
    return true;
  }

  private applyTireVisuals(): void {
    const spec = TIRE_SPECS[this.tireLevel - 1] ?? TIRE_SPECS[0];
    for (const m of this.tireMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat?.color) {
        mat.color.setHex(spec.tireColor);
      }
    }
    for (const m of this.rimMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat?.color) {
        mat.color.setHex(spec.rimColor);
      }
    }
  }

  public applyBumpBounce(): void {
    this.speed = Math.max(-2, this.speed * 0.35);
    this.hitWobbleTimer = 0.45;
    this.energy = Math.max(0, this.energy - 8);
  }

  public applyTrafficBump(separationX: number, separationZ: number, normalX: number, normalZ: number): void {
    // Separate immediately so the motorcycle never clips into or gets stuck on the vehicle
    this.position.x += separationX;
    this.position.z += separationZ;
    // Gentle bounce/knockback, speed loss, and brief stun
    this.speed = Math.max(-2.2, Math.min(this.speed * 0.22, 2.2));
    this.knockbackVel.set(normalX * 6.4, 0, normalZ * 6.4);
    this.stunTimer = 0.55;
    this.hitWobbleTimer = 0.72;
    this.energy = Math.max(0, this.energy - 12);
  }

  public update(
    dt: number,
    elapsed: number,
    input: DriveInput,
    weather: WeatherType,
    wetness: number,
    onPuddleSplash?: () => void,
  ): void {
    const spec = TIRE_SPECS[this.tireLevel - 1] ?? TIRE_SPECS[0];
    const maxSpeed = 16.5 * spec.speedBonus; // ~60–67 km/h cozy touring pace
    const maxReverse = -4.2;

    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    if (this.hitWobbleTimer > 0) this.hitWobbleTimer = Math.max(0, this.hitWobbleTimer - dt);

    const effectiveThrottle = this.stunTimer > 0 ? input.throttle * 0.22 : input.throttle;
    const effectiveSteer = this.stunTimer > 0 ? input.steer * 0.45 : input.steer;

    // Effective grip based on weather and tire tier
    const rainPenalty = THREE.MathUtils.lerp(1.0, spec.wetGrip, wetness);
    const accelRate = 11.5 * rainPenalty;
    const brakeRate = 15.0 * rainPenalty;

    if (this.fuel > 0 && this.energy > 0) {
      if (effectiveThrottle > 0.05) {
        this.speed += accelRate * effectiveThrottle * dt;
      } else if (effectiveThrottle < -0.05) {
        if (this.speed > 0.5) {
          this.speed += brakeRate * effectiveThrottle * dt;
        } else {
          this.speed += 6.0 * effectiveThrottle * dt;
        }
      } else {
        // Gentle engine braking / rolling coast
        const drag = Math.sign(this.speed) * Math.min(Math.abs(this.speed), 3.2 * dt);
        this.speed -= drag;
      }
    } else {
      // Out of fuel or energy: coast gently to a stop
      const drag = Math.sign(this.speed) * Math.min(Math.abs(this.speed), 5.0 * dt);
      this.speed -= drag;
    }

    // Puddle drag and gentle steering pull if tires aren't upgraded
    if (this.inPuddle && Math.abs(this.speed) > 1.0) {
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

    this.speed = THREE.MathUtils.clamp(this.speed, maxReverse, maxSpeed);

    // Steering responsiveness (slightly looser / drifty in rain on stock tires)
    const speedFactor = Math.min(1, Math.abs(this.speed) / 3.2);
    const reverseSign = this.speed < -0.2 ? -1 : 1;
    const turnRate = 1.95 * (0.7 + 0.3 * rainPenalty);
    const targetSteer = -effectiveSteer * turnRate * speedFactor * reverseSign;

    // Wet roads add subtle lateral drift lag
    const steerLerp = THREE.MathUtils.lerp(9.0, 3.8 + spec.wetGrip * 4.5, wetness);
    this.currentSteerAngle = THREE.MathUtils.lerp(this.currentSteerAngle, targetSteer, Math.min(1, dt * steerLerp));
    this.slipVelocity = THREE.MathUtils.lerp(this.slipVelocity, 0, Math.min(1, dt * 4.0));

    this.heading += (this.currentSteerAngle + this.slipVelocity) * dt;

    // Move forward along -Z local direction + any decaying knockback velocity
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

    // Keep player smoothly within the scenic road + shoulder corridor
    const nearest = this.road.getNearestSample(this.position.x, this.position.z);
    if (Math.abs(nearest.lateralOffset) > SHOULDER_LIMIT) {
      const clampedLat = Math.sign(nearest.lateralOffset) * SHOULDER_LIMIT;
      this.position.x = nearest.sample.point.x + nearest.sample.right.x * clampedLat;
      this.position.z = nearest.sample.point.z + nearest.sample.right.z * clampedLat;
      this.speed *= 0.92;
    }

    // Off-asphalt grassy shoulder slows slightly unless Lv.3 tires
    if (Math.abs(nearest.lateralOffset) > 4.9 && Math.abs(this.speed) > 7.5 && this.tireLevel < 3) {
      this.speed *= Math.max(0.85, 1 - 0.8 * dt);
    }

    // Ground height
    const groundY = this.road.computeTerrainHeight(this.position.x, this.position.z);
    const onAsphalt = Math.abs(nearest.lateralOffset) <= 4.6;
    this.position.y = groundY + (onAsphalt ? 0.12 : 0.0);

    // Fuel & Energy gentle consumption
    if (Math.abs(this.speed) > 0.3) {
      const fuelDrain = (0.48 + (Math.abs(this.speed) / maxSpeed) * 1.15) * dt;
      this.fuel = Math.max(0, this.fuel - fuelDrain);
    }
    const weatherEnergyMult = weather === 'rain' ? 1.32 : weather === 'fog' ? 1.15 : 1.0;
    const energyDrain = (0.42 + (Math.abs(this.speed) / maxSpeed) * 0.45) * weatherEnergyMult * dt;
    this.energy = Math.max(0, this.energy - energyDrain);

    // Visual animations: lean, wheel spin, handlebars, scarf flutter, headlight
    const targetLean = THREE.MathUtils.clamp(effectiveSteer * 0.28 * speedFactor, -0.32, 0.32);
    this.currentLean = THREE.MathUtils.lerp(this.currentLean, targetLean, Math.min(1, dt * 8));

    this.wheelSpin += (this.speed / 0.34) * dt;
    if (this.wheelFront) this.wheelFront.rotation.x = -this.wheelSpin;
    if (this.wheelRear) this.wheelRear.rotation.x = -this.wheelSpin;
    if (this.handlebarPivot) {
      this.handlebarPivot.rotation.y = THREE.MathUtils.lerp(
        this.handlebarPivot.rotation.y,
        -effectiveSteer * 0.38,
        Math.min(1, dt * 10),
      );
    }
    if (this.scarfTail) {
      const flutter = Math.sin(elapsed * (6 + Math.abs(this.speed) * 0.9)) * (0.06 + Math.abs(this.speed) * 0.015);
      this.scarfTail.rotation.y = flutter;
      this.scarfTail.rotation.x = Math.min(0.45, Math.abs(this.speed) * 0.025);
    }

    // Turn headlight brighter in fog and rain
    const targetLight = weather === 'fog' ? 120 : weather === 'rain' ? 65 : 12;
    this.headlight.intensity = THREE.MathUtils.lerp(this.headlight.intensity, targetLight, Math.min(1, dt * 2.5));

    this.syncTransform(elapsed);
  }

  private syncTransform(elapsed = 0): void {
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
    const hitWobble = this.hitWobbleTimer > 0 ? Math.sin(this.hitWobbleTimer * 36) * 0.22 * this.hitWobbleTimer : 0;
    this.modelContainer.rotation.z = -this.currentLean + hitWobble;
    // Subtle cozy suspension hum + tiny hop on bump
    const bumpHop = this.hitWobbleTimer > 0.35 ? Math.sin(((this.hitWobbleTimer - 0.35) / 0.37) * Math.PI) * 0.14 : 0;
    const bob = Math.abs(this.speed) > 0.4 ? Math.sin(elapsed * 16) * 0.015 : Math.sin(elapsed * 4) * 0.006;
    this.modelContainer.position.y = bob + bumpHop;
  }

  public getSpeedKmh(): number {
    return Math.round(Math.abs(this.speed) * 3.6);
  }
}
