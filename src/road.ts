import * as THREE from 'three';

export interface RoadSample {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
}

export interface ScenicArea {
  t: number;
  nameJa: string;
}

export const SCENIC_AREAS: ScenicArea[] = [
  { t: 0.0, nameJa: '木漏れ日の森' },
  { t: 0.2, nameJa: 'せせらぎ渓谷' },
  { t: 0.42, nameJa: '湯けむり温泉郷' },
  { t: 0.65, nameJa: '見晴らし峠' },
  { t: 0.84, nameJa: 'どんぐり茶屋通り' },
];

export const ROAD_WIDTH = 9.0;
export const SHOULDER_LIMIT = 11.5;

export class ScenicRoad {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: RoadSample[] = [];
  public readonly sampleCount = 480;
  public readonly totalLength: number;
  public readonly roadMesh: THREE.Mesh;
  public readonly roadMaterial: THREE.MeshStandardMaterial;
  public readonly terrainMesh: THREE.Mesh;

  constructor(roadTex: THREE.Texture, grassTex: THREE.Texture) {
    // Scenic winding mountain-valley closed loop (~1250m circumference)
    // Starts on a gentle picturesque straightaway heading -Z so opening sightline is unobstructed
    const controlPoints = [
      new THREE.Vector3(0, 1.0, 0),
      new THREE.Vector3(6, 1.4, -58),
      new THREE.Vector3(42, 3.4, -118),
      new THREE.Vector3(114, 5.8, -138),
      new THREE.Vector3(182, 4.4, -92),
      new THREE.Vector3(208, 2.4, -14),
      new THREE.Vector3(184, 1.8, 72),
      new THREE.Vector3(122, 4.0, 134),
      new THREE.Vector3(44, 7.2, 152),
      new THREE.Vector3(-42, 8.2, 138),
      new THREE.Vector3(-118, 6.0, 102),
      new THREE.Vector3(-164, 3.6, 44),
      new THREE.Vector3(-162, 2.2, -32),
      new THREE.Vector3(-116, 2.4, -84),
      new THREE.Vector3(-48, 1.6, -72),
      new THREE.Vector3(-8, 1.1, 46),
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.5);
    this.totalLength = this.curve.getLength();

    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / this.sampleCount;
      const point = this.curve.getPointAt(t);
      const tangent = this.curve.getTangentAt(t).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();
      this.samples.push({ t, point, tangent, right });
    }

    // Build road ribbon geometry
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
      polygonOffsetUnits: -2,
    });
    this.roadMesh = new THREE.Mesh(roadGeo, this.roadMaterial);
    this.roadMesh.receiveShadow = true;

    // Build sculpted valley terrain blending seamlessly to the road
    grassTex.wrapS = THREE.RepeatWrapping;
    grassTex.wrapT = THREE.RepeatWrapping;
    grassTex.repeat.set(42, 42);
    grassTex.colorSpace = THREE.SRGBColorSpace;
    grassTex.anisotropy = 8;

    const terrainGeo = this.buildTerrainGeometry();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    this.terrainMesh.receiveShadow = true;
  }

  private buildRoadGeometry(): THREE.BufferGeometry {
    const segs = this.sampleCount;
    const halfW = ROAD_WIDTH * 0.5;
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const repeatV = this.totalLength / 10.0;

    for (let i = 0; i <= segs; i++) {
      const sample = this.samples[i % segs];
      const v = (i / segs) * repeatV;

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
        // Counter-clockwise winding viewed from +Y so FrontSide faces upward
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildTerrainGeometry(): THREE.BufferGeometry {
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

  private rawHillNoise(x: number, z: number): number {
    const h1 = Math.sin(x * 0.014 + 0.5) * Math.cos(z * 0.013 - 0.3) * 10.0;
    const h2 = Math.sin((x + z) * 0.025) * 4.5;
    const h3 = Math.cos(x * 0.045 - z * 0.038) * 1.8;
    // Gentle outer valley rim hills
    const radial = Math.hypot(x - 15, z - 15);
    const rim = Math.max(0, (radial - 185) * 0.14);
    return 3.5 + h1 + h2 + h3 + rim;
  }

  public computeTerrainHeight(x: number, z: number): number {
    const nearest = this.getNearestSample(x, z);
    const dist = nearest.dist;
    const roadY = nearest.sample.point.y - 0.05;

    // Flat roadbed + shoulder up to 9.5m, smooth blend out to 36m
    if (dist <= 9.5) {
      return roadY;
    }
    const hillY = this.rawHillNoise(x, z);
    const blend = Math.min(1, (dist - 9.5) / 26.5);
    const smooth = blend * blend * (3 - 2 * blend);
    return THREE.MathUtils.lerp(roadY, hillY, smooth);
  }

  public getNearestSample(x: number, z: number): {
    sample: RoadSample;
    index: number;
    dist: number;
    lateralOffset: number;
  } {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    // Coarse stride search then local refine for speed
    const stride = 6;
    for (let i = 0; i < this.sampleCount; i += stride) {
      const p = this.samples[i].point;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }

    let finalIdx = bestIdx;
    for (let offset = -stride; offset <= stride; offset++) {
      const idx = (bestIdx + offset + this.sampleCount) % this.sampleCount;
      const p = this.samples[idx].point;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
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
      lateralOffset,
    };
  }

  public getAreaNameAtT(t: number): string {
    const normT = ((t % 1) + 1) % 1;
    let current = SCENIC_AREAS[0].nameJa;
    for (const area of SCENIC_AREAS) {
      if (normT >= area.t) {
        current = area.nameJa;
      }
    }
    return current;
  }

  public getPointOnRoad(t: number, lateralOffset = 0): { position: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3 } {
    const normT = ((t % 1) + 1) % 1;
    const point = this.curve.getPointAt(normT);
    const tangent = this.curve.getTangentAt(normT).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
    const position = point.clone().addScaledVector(right, lateralOffset);
    position.y = this.computeTerrainHeight(position.x, position.z) + (Math.abs(lateralOffset) <= ROAD_WIDTH * 0.5 ? 0.12 : 0);
    return { position, tangent, right };
  }
}
