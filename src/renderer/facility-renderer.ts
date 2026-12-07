import * as THREE from 'three';
import { BlockId } from '../core/blocks';
import { FACILITY_FLOOR_Y, type FacilityZone } from '../core/scene-loader';
import type { WorldStore } from '../core/world-store';
import { type ExtractedPart, ModelCache } from './model-cache';

interface WallSlot {
  readonly wx: number;
  readonly wz: number;
  readonly zone: FacilityZone;
  readonly isWindow: boolean;
  readonly isPerimeterOuter: boolean;
  readonly outerNormalX: number;
  readonly outerNormalZ: number;
  readonly fullMatrix: THREE.Matrix4;
  readonly lowMatrix: THREE.Matrix4;
  readonly batchKey: string;
  isCut: boolean;
}

interface WallBatch {
  readonly fullParts: readonly ExtractedPart[];
  readonly lowParts: readonly ExtractedPart[];
  readonly fullMeshes: THREE.InstancedMesh[];
  readonly lowMeshes: THREE.InstancedMesh[];
  readonly slots: WallSlot[];
}

interface WallMountedProp {
  readonly hostWx: number;
  readonly hostWz: number;
  readonly parts: readonly ExtractedPart[];
  readonly matrix: THREE.Matrix4;
}

interface WallMountBatch {
  readonly meshes: THREE.InstancedMesh[];
  readonly items: WallMountedProp[];
}

function makeMatrix(x: number, y: number, z: number, rotY = 0, scale = 1): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
  const s = new THREE.Vector3(scale, scale, scale);
  m.compose(new THREE.Vector3(x, y, z), q, s);
  return m;
}

function getWallZone(wx: number, wz: number): FacilityZone {
  if (wx <= -1 && wz <= 16) return 'induccion';
  if (wx >= 0 && wx <= 24 && wz <= 16) return 'bodega';
  if (wx <= 20 && wz >= 17) return 'oficina';
  return 'taller';
}

function isWindowWallCell(wx: number, wz: number): boolean {
  // Patio-facing front windows & back exterior windows
  if (wz === 0 && ((wx >= -9 && wx <= -8) || (wx >= -3 && wx <= -2) || (wx >= 3 && wx <= 8) || (wx >= 14 && wx <= 19))) {
    return true;
  }
  if (wz === 30 && ((wx >= 3 && wx <= 7) || (wx >= 13 && wx <= 17) || (wx >= 25 && wx <= 30))) {
    return true;
  }
  if (wx === -10 && (wz >= 7 && wz <= 10)) {
    return true;
  }
  if (wx === 38 && (wz >= 21 && wz <= 25)) {
    return true;
  }
  return false;
}

/**
 * Renders the modular "Planta Ilustrada" 3D facility (Two Point Hospital diorama style):
 * - Instanced architectural floors & two-tone zone walls with dynamic camera-facing cutaway
 * - Normalized CC0 furniture, racks, machines, bins, trees, fence, and delivery truck
 * - Synchronized removable obstacles (CardboardBox / HazardCrate) with WorldStore
 */
export class FacilityRenderer {
  readonly group = new THREE.Group();

  private readonly staticMeshes: THREE.Object3D[] = [];
  private readonly wallBatches = new Map<string, WallBatch>();
  private readonly wallSlots: WallSlot[] = [];
  private readonly wallMountBatches: WallMountBatch[] = [];
  private readonly destructibleProps = new Map<string, THREE.Object3D>();
  private readonly extraDisposables: Array<{ geometry?: THREE.BufferGeometry; material?: THREE.Material }> = [];

  private built = false;
  private ready = false;
  private lastCutKey = '';

  constructor(
    scene: THREE.Scene,
    private readonly modelCache: ModelCache
  ) {
    this.group.name = 'two-point-facility';
    scene.add(this.group);
  }

  isReady(): boolean {
    return this.ready;
  }

  async build(worldStore: WorldStore, nightShift: boolean): Promise<void> {
    if (this.built) return;
    this.built = true;

    const floorY = FACILITY_FLOOR_Y + 1; // y = 11.0 (top surface of floor blocks)

    // 1. Collect floor tiles across Patio & 4 interior rooms
    const floorBatches = new Map<string, THREE.Matrix4[]>([
      ['floor_grass_light.glb', []],
      ['floor_grass_dark.glb', []],
      ['floor_walkway.glb', []],
      ['floor_checkered.glb', []],
      ['floor_concrete.glb', []],
      ['floor_epoxy.glb', []]
    ]);

    for (let wz = -12; wz <= 31; wz++) {
      for (let wx = -14; wx <= 40; wx++) {
        let model = 'floor_concrete.glb';
        if (wz < 0) {
          if (wx >= -9 && wx <= -2 && wz >= -10) {
            model = 'floor_walkway.glb';
          } else {
            const stripe = Math.floor((wx + 20) / 2) % 2 === 0;
            model = stripe ? 'floor_grass_light.glb' : 'floor_grass_dark.glb';
          }
        } else if (wx <= -1 && wz <= 16) {
          model = 'floor_checkered.glb';
        } else if (wx >= 0 && wx <= 24 && wz <= 16) {
          model = 'floor_concrete.glb';
        } else if (wx >= 0 && wx <= 20 && wz >= 17 && wz <= 30) {
          model = 'floor_checkered.glb';
        } else if (wx >= 21 && wx <= 38 && wz >= 17 && wz <= 30) {
          model = 'floor_epoxy.glb';
        } else {
          continue;
        }
        floorBatches.get(model)!.push(makeMatrix(wx + 0.5, floorY, wz + 0.5));
      }
    }

    // 2. Collect walls from WorldStore perimeter cells
    type WallGroupSpec = {
      fullModel: string;
      lowModel: string;
      cells: Array<Omit<WallSlot, 'batchKey' | 'isCut'>>;
    };
    const wallGroupMap = new Map<string, WallGroupSpec>();

    const registerWall = (wx: number, wz: number): void => {
      const id = worldStore.getWorldBlock(wx, FACILITY_FLOOR_Y + 1, wz);
      if (id !== BlockId.WallBlock) return;
      const zone = getWallZone(wx, wz);
      const isWin = isWindowWallCell(wx, wz);
      const fullModel = isWin ? `wall_window_${zone}.glb` : `wall_full_${zone}.glb`;
      const lowModel = `wall_low_${zone}.glb`;
      const batchKey = `${fullModel}|${lowModel}`;

      let spec = wallGroupMap.get(batchKey);
      if (!spec) {
        spec = { fullModel, lowModel, cells: [] };
        wallGroupMap.set(batchKey, spec);
      }

      const isOuterN = wz === 0 && wx >= -10 && wx <= 24;
      const isOuterS = wz === 30 && wx >= 0 && wx <= 38;
      const isOuterW = wx === -10 && wz >= 0 && wz <= 16;
      const isOuterE = (wx === 24 && wz <= 16) || (wx === 38 && wz >= 17);
      const isOuter = isOuterN || isOuterS || isOuterW || isOuterE;
      const nx = isOuterW ? -1 : isOuterE ? 1 : 0;
      const nz = isOuterN ? -1 : isOuterS ? 1 : 0;

      // Rotate window wall 90° if running along N-S axis (X fixed)
      const rotY = (wx === -10 || wx === 38) && isWin ? Math.PI / 2 : 0;
      const fullMatrix = makeMatrix(wx + 0.5, floorY, wz + 0.5, rotY, 1);
      const lowMatrix = makeMatrix(wx + 0.5, floorY, wz + 0.5, 0, 1);

      spec.cells.push({
        wx,
        wz,
        zone,
        isWindow: isWin,
        isPerimeterOuter: isOuter,
        outerNormalX: nx,
        outerNormalZ: nz,
        fullMatrix,
        lowMatrix
      });
    };

    for (let wz = 0; wz <= 30; wz++) {
      for (let wx = -10; wx <= 38; wx++) {
        registerWall(wx, wz);
      }
    }

    // 3. Collect instanced furniture, SST equipment & outdoor landscape props
    const propBatches = new Map<string, THREE.Matrix4[]>();
    const addProp = (model: string, x: number, y: number, z: number, rotY = 0, scale = 1): void => {
      let arr = propBatches.get(model);
      if (!arr) {
        arr = [];
        propBatches.set(model, arr);
      }
      arr.push(makeMatrix(x, y, z, rotY, scale));
    };

    // Patio: Perimeter fence, trees, bushes, delivery truck & car
    for (let fx = -13; fx <= 39; fx++) {
      if (fx >= -7 && fx <= -4) continue; // Entrance gate opening
      addProp('prop_fence.glb', fx + 0.5, floorY, -11.5, 0);
    }
    for (let fz = -11; fz <= -1; fz++) {
      addProp('prop_fence.glb', -13.5, floorY, fz + 0.5, Math.PI / 2);
      addProp('prop_fence.glb', 39.5, floorY, fz + 0.5, Math.PI / 2);
    }

    // Delivery truck at loading dock + visitor car
    addProp('prop_truck.glb', 13.5, floorY, -6.0, Math.PI / 2);
    addProp('prop_car.glb', 29.5, floorY, -6.5, Math.PI * 0.15);

    // Outdoor trees & bushes (Patio + surrounding perimeter)
    const treePlacements: ReadonlyArray<readonly [string, number, number, number]> = [
      ['prop_tree_oak.glb', -11.5, -9.5, 0.4],
      ['prop_tree_simple.glb', -11.8, -3.5, 1.1],
      ['prop_bush.glb', -9.8, -1.6, 0.2],
      ['prop_bush.glb', -1.2, -1.6, 0.9],
      ['prop_tree_oak.glb', 3.5, -9.2, 2.0],
      ['prop_tree_simple.glb', 22.5, -9.0, 0.7],
      ['prop_tree_oak.glb', 36.5, -9.2, 1.5],
      ['prop_bush.glb', 37.5, -3.0, 0.5],
      ['prop_tree_oak.glb', -13.2, 12.0, 0.8],
      ['prop_tree_simple.glb', -12.5, 22.0, 1.9],
      ['prop_tree_oak.glb', 40.5, 8.0, 2.3],
      ['prop_tree_simple.glb', 40.8, 25.0, 0.3],
      ['prop_tree_oak.glb', 8.0, 33.5, 1.2],
      ['prop_tree_simple.glb', 20.0, 34.0, 2.5],
      ['prop_tree_oak.glb', 33.0, 33.5, 0.6]
    ];
    for (const [m, tx, tz, rot] of treePlacements) {
      addProp(m, tx, floorY, tz, rot);
    }

    // Inducción furniture & plants
    addProp('prop_desk.glb', -8.5, floorY, 12.5, Math.PI / 2);
    addProp('prop_monitor.glb', -8.4, floorY + 0.76, 12.5, Math.PI / 2);
    addProp('prop_chair.glb', -7.6, floorY, 12.5, -Math.PI / 2);
    addProp('prop_bench.glb', -8.6, floorY, 5.5, Math.PI / 2);
    addProp('prop_plant.glb', -8.0, floorY, 2.1, 0.2);
    addProp('prop_plant.glb', -2.3, floorY, 1.6, 1.4);
    addProp('prop_plant_small.glb', -2.3, floorY, 14.5, 0.8);

    // Bodega industrial racks (3-tier steel shelves matching WorldStore sx=6,12,18, z=3..6,10..13)
    for (const sx of [6, 12, 18]) {
      for (const sz of [3, 4, 5, 6, 10, 11, 12, 13]) {
        addProp('sst_rack.glb', sx + 0.5, floorY, sz + 0.5, 0);
      }
    }
    // Bodega conveyor along north wall
    addProp('prop_conveyor.glb', 21.5, floorY, 1.5, Math.PI / 2);
    addProp('prop_conveyor.glb', 22.5, floorY, 1.5, Math.PI / 2);
    addProp('prop_plant_small.glb', 1.6, floorY, 14.6, 0.3);

    // Oficina desks, chairs, monitors, coffee area, bookcase & plants
    addProp('prop_desk.glb', 4.0, floorY, 20.5, 0);
    addProp('prop_monitor.glb', 4.0, floorY + 0.76, 20.5, 0);
    addProp('prop_chair.glb', 4.0, floorY, 21.5, Math.PI);

    addProp('prop_desk.glb', 13.0, floorY, 24.5, 0);
    addProp('prop_monitor.glb', 13.0, floorY + 0.76, 24.5, 0);
    addProp('prop_chair.glb', 13.0, floorY, 25.5, Math.PI);

    addProp('prop_bookcase.glb', 2.5, floorY, 29.2, Math.PI);
    addProp('prop_desk.glb', 8.8, floorY, 29.2, Math.PI);
    addProp('prop_coffee_machine.glb', 8.5, floorY + 0.76, 29.2, Math.PI);
    addProp('prop_fridge.glb', 10.2, floorY, 29.2, Math.PI);
    addProp('prop_plant.glb', 1.6, floorY, 18.6, 0.5);
    addProp('prop_plant.glb', 18.5, floorY, 28.6, 1.7);

    // Taller machinery, workbench/conveyor & 4 Res. 2184 bins
    addProp('sst_machine.glb', 26.5, floorY, 21.0, 0);
    addProp('prop_conveyor.glb', 31.5, floorY, 18.5, Math.PI / 2);
    addProp('prop_conveyor.glb', 32.5, floorY, 18.5, Math.PI / 2);
    addProp('sst_bin_red.glb', 33.5, floorY, 28.5, Math.PI);
    addProp('sst_bin_green.glb', 34.5, floorY, 28.5, Math.PI);
    addProp('sst_bin_black.glb', 35.5, floorY, 28.5, Math.PI);
    addProp('sst_bin_white.glb', 36.5, floorY, 28.5, Math.PI);

    // 4. Upload Floor & Prop InstancedBatches in parallel
    const uploadPromises: Array<Promise<void>> = [];
    for (const [model, matrices] of [...floorBatches.entries(), ...propBatches.entries()]) {
      if (matrices.length === 0) continue;
      uploadPromises.push(this.createInstancedBatch(model, matrices));
    }

    // 5. Upload Wall InstancedBatches (paired Full + Low cutaway slots)
    for (const [batchKey, spec] of wallGroupMap.entries()) {
      uploadPromises.push(
        Promise.all([
          this.modelCache.getParts(spec.fullModel),
          this.modelCache.getParts(spec.lowModel)
        ]).then(([fullParts, lowParts]) => {
          const count = spec.cells.length;
          const fullMeshes: THREE.InstancedMesh[] = [];
          const lowMeshes: THREE.InstancedMesh[] = [];

          for (const part of fullParts) {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, count);
            inst.castShadow = part.castShadow;
            inst.receiveShadow = part.receiveShadow;
            inst.frustumCulled = false;
            this.group.add(inst);
            this.staticMeshes.push(inst);
            fullMeshes.push(inst);
          }

          for (const part of lowParts) {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, count);
            inst.castShadow = false;
            inst.receiveShadow = part.receiveShadow;
            inst.frustumCulled = false;
            inst.count = 0;
            inst.visible = false;
            this.group.add(inst);
            this.staticMeshes.push(inst);
            lowMeshes.push(inst);
          }

          const slots: WallSlot[] = [];
          for (let i = 0; i < count; i++) {
            const cell = spec.cells[i]!;
            for (let p = 0; p < fullMeshes.length; p++) {
              const m = new THREE.Matrix4().multiplyMatrices(cell.fullMatrix, fullParts[p]!.localMatrix);
              fullMeshes[p]!.setMatrixAt(i, m);
            }
            const slot: WallSlot = {
              ...cell,
              batchKey,
              isCut: false
            };
            slots.push(slot);
            this.wallSlots.push(slot);
          }

          this.wallBatches.set(batchKey, {
            fullParts,
            lowParts,
            fullMeshes,
            lowMeshes,
            slots
          });

          for (const m of fullMeshes) {
            m.count = count;
            m.visible = count > 0;
            m.instanceMatrix.needsUpdate = true;
          }
        })
      );
    }

    // 6. Wall-mounted props (synchronized with wall cutaway!)
    const wallMounts: ReadonlyArray<{
      model: string;
      hostWx: number;
      hostWz: number;
      x: number;
      z: number;
      rotY: number;
    }> = [
      { model: 'prop_poster_sst.glb', hostWx: -5, hostWz: 16, x: -4.5, z: 15.8, rotY: Math.PI },
      { model: 'prop_clock.glb', hostWx: -2, hostWz: 16, x: -1.5, z: 15.8, rotY: Math.PI },
      { model: 'prop_poster_sst.glb', hostWx: 8, hostWz: 16, x: 8.5, z: 15.8, rotY: Math.PI },
      { model: 'prop_clock.glb', hostWx: 16, hostWz: 16, x: 16.5, z: 15.8, rotY: Math.PI },
      { model: 'prop_exit_sign.glb', hostWx: 23, hostWz: 16, x: 23.5, z: 15.75, rotY: Math.PI },
      { model: 'sst_extinguisher.glb', hostWx: 22, hostWz: 16, x: 22.5, z: 15.65, rotY: Math.PI },
      { model: 'prop_poster_sst.glb', hostWx: 6, hostWz: 30, x: 6.5, z: 29.8, rotY: Math.PI },
      { model: 'prop_clock.glb', hostWx: 11, hostWz: 30, x: 11.5, z: 29.8, rotY: Math.PI },
      { model: 'prop_exit_sign.glb', hostWx: 1, hostWz: 30, x: 1.5, z: 29.75, rotY: Math.PI },
      { model: 'sst_toolboard.glb', hostWx: 38, hostWz: 23, x: 37.8, z: 23.5, rotY: -Math.PI / 2 },
      { model: 'sst_extinguisher.glb', hostWx: 38, hostWz: 19, x: 37.65, z: 19.5, rotY: -Math.PI / 2 },
      {
        model: nightShift ? 'prop_luminaire_off.glb' : 'prop_luminaire_on.glb',
        hostWx: 4,
        hostWz: 16,
        x: 4.5,
        z: 15.6,
        rotY: Math.PI
      },
      {
        model: 'prop_luminaire_on.glb',
        hostWx: 14,
        hostWz: 16,
        x: 14.5,
        z: 15.6,
        rotY: Math.PI
      },
      {
        model: 'prop_luminaire_on.glb',
        hostWx: 29,
        hostWz: 30,
        x: 29.5,
        z: 29.6,
        rotY: Math.PI
      }
    ];

    const mountByModel = new Map<string, typeof wallMounts[number][]>();
    for (const m of wallMounts) {
      let arr = mountByModel.get(m.model);
      if (!arr) {
        arr = [];
        mountByModel.set(m.model, arr);
      }
      arr.push(m);
    }

    for (const [model, items] of mountByModel.entries()) {
      uploadPromises.push(
        this.modelCache.getParts(model).then((parts) => {
          const castMountShadow =
            model !== 'prop_poster_sst.glb' &&
            model !== 'prop_clock.glb' &&
            model !== 'prop_exit_sign.glb';
          const meshes: THREE.InstancedMesh[] = [];
          for (const part of parts) {
            const inst = new THREE.InstancedMesh(part.geometry, part.material, items.length);
            inst.castShadow = castMountShadow && part.castShadow;
            inst.receiveShadow = part.receiveShadow;
            inst.frustumCulled = false;
            this.group.add(inst);
            this.staticMeshes.push(inst);
            meshes.push(inst);
          }

          const batchItems: WallMountedProp[] = [];
          items.forEach((item, idx) => {
            const mat = makeMatrix(item.x, floorY, item.z, item.rotY, 1);
            for (let p = 0; p < meshes.length; p++) {
              const combined = new THREE.Matrix4().multiplyMatrices(mat, parts[p]!.localMatrix);
              meshes[p]!.setMatrixAt(idx, combined);
            }
            batchItems.push({
              hostWx: item.hostWx,
              hostWz: item.hostWz,
              parts,
              matrix: mat
            });
          });
          for (const inst of meshes) inst.instanceMatrix.needsUpdate = true;
          this.wallMountBatches.push({ meshes, items: batchItems });
        })
      );
    }

    // 7. Destructible obstacle props (CardboardBox / HazardCrate) synced with WorldStore
    const destructiblePlacements: ReadonlyArray<readonly [string, number, number]> = [
      ['prop_box.glb', 10, 5],
      ['sst_pallet_crate.glb', 16, 8],
      ['prop_box.glb', 11, 22]
    ];
    for (const [model, wx, wz] of destructiblePlacements) {
      uploadPromises.push(
        this.modelCache.cloneStaticModel(model).then((obj) => {
          obj.position.set(wx + 0.5, floorY, wz + 0.5);
          this.group.add(obj);
          this.destructibleProps.set(`${wx},${wz}`, obj);
        })
      );
    }

    // 8. Add crisp SURA entrance banner + floor safety lane decals + exterior distant hills
    this.addSignboardAndDecals(floorY);

    await Promise.all(uploadPromises);
    this.syncDestructibleProps(worldStore);
    this.ready = true;
  }

  private async createInstancedBatch(modelName: string, matrices: THREE.Matrix4[]): Promise<void> {
    const parts = await this.modelCache.getParts(modelName);
    const skipShadow =
      modelName.startsWith('floor_') ||
      modelName === 'prop_fence.glb' ||
      modelName === 'prop_bush.glb' ||
      modelName === 'prop_plant_small.glb';

    for (const part of parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
      inst.castShadow = skipShadow ? false : part.castShadow;
      inst.receiveShadow = part.receiveShadow;
      inst.frustumCulled = false;

      const tmp = new THREE.Matrix4();
      for (let i = 0; i < matrices.length; i++) {
        tmp.multiplyMatrices(matrices[i]!, part.localMatrix);
        inst.setMatrixAt(i, tmp);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
      this.staticMeshes.push(inst);
    }
  }

  private addSignboardAndDecals(floorY: number): void {
    // Company Entrance Arch Signboard above Inducción doorway (x=-5.5, z=0)
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0033a0';
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = '#00a896';
      ctx.fillRect(0, 108, 512, 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PLANTA SEGURA · 5S', 256, 56);
      ctx.fillStyle = '#a7f3d0';
      ctx.font = '600 20px "Segoe UI", system-ui, sans-serif';
      ctx.fillText('MISIÓN CERO CAÍDAS · ARL SURA', 256, 90);
    }

    const signTex = new THREE.CanvasTexture(canvas);
    signTex.colorSpace = THREE.SRGBColorSpace;
    const signGeo = new THREE.BoxGeometry(3.8, 0.85, 0.16);
    const signMat = new THREE.MeshStandardMaterial({
      map: signTex,
      roughness: 0.35,
      metalness: 0.1
    });
    const signMesh = new THREE.Mesh(signGeo, signMat);
    signMesh.position.set(-5.0, floorY + 2.85, 0.5);
    signMesh.castShadow = false;
    this.group.add(signMesh);
    this.staticMeshes.push(signMesh);
    this.extraDisposables.push({ geometry: signGeo, material: signMat });

    // Door arch side pillars at entrance
    const pillarGeo = new THREE.BoxGeometry(0.18, 2.55, 0.24);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x0f3c68, roughness: 0.4, metalness: 0.3 });
    for (const px of [-6.95, -3.05]) {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(px, floorY + 1.275, 0.5);
      p.castShadow = false;
      this.group.add(p);
      this.staticMeshes.push(p);
    }
    this.extraDisposables.push({ geometry: pillarGeo, material: pillarMat });

    // Yellow safety lane border decals along main Bodega aisle
    const laneGeo = new THREE.PlaneGeometry(21.0, 0.11);
    laneGeo.rotateX(-Math.PI / 2);
    const laneMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    });
    for (const lz of [7.1, 9.9]) {
      const strip = new THREE.Mesh(laneGeo, laneMat);
      strip.position.set(12.0, floorY + 0.008, lz);
      strip.receiveShadow = true;
      this.group.add(strip);
      this.staticMeshes.push(strip);
    }
    this.extraDisposables.push({ geometry: laneGeo, material: laneMat });
  }

  syncDestructibleProps(worldStore: WorldStore): void {
    for (const [coordKey, obj] of this.destructibleProps) {
      const [wxStr, wzStr] = coordKey.split(',');
      const wx = Number(wxStr);
      const wz = Number(wzStr);
      const id = worldStore.getWorldBlock(wx, FACILITY_FLOOR_Y + 1, wz);
      obj.visible = id === BlockId.CardboardBox || id === BlockId.HazardCrate;
    }
  }

  /**
   * Lowers camera-facing front walls & intermediate partition walls to 0.52m cutaway height
   * so the 3/4 view always shows interior floors, hazards, furniture, and workers clearly.
   */
  updateCutaway(playerX: number, playerZ: number, camForwardX: number, camForwardZ: number): void {
    if (!this.ready || this.wallSlots.length === 0) {
      return;
    }

    const px = Math.floor(playerX);
    const pz = Math.floor(playerZ);
    const dirX = Math.round(camForwardX * 10);
    const dirZ = Math.round(camForwardZ * 10);
    const cutKey = `${px},${pz},${dirX},${dirZ}`;
    if (cutKey === this.lastCutKey) {
      return;
    }
    this.lastCutKey = cutKey;

    const toCamX = -camForwardX;
    const toCamZ = -camForwardZ;
    const dirtyBatches = new Set<WallBatch>();
    const cutHosts = new Set<string>();

    for (const slot of this.wallSlots) {
      const dx = slot.wx + 0.5 - playerX;
      const dz = slot.wz + 0.5 - playerZ;
      const alongCam = dx * toCamX + dz * toCamZ;
      const dist = Math.hypot(dx, dz);

      const outerFacingCam =
        slot.isPerimeterOuter && slot.outerNormalX * toCamX + slot.outerNormalZ * toCamZ > 0.25;
      const inFrontOfPlayer = alongCam > 0.25 && dist < 17.5;
      const shouldCut = outerFacingCam || inFrontOfPlayer;

      if (shouldCut) {
        cutHosts.add(`${slot.wx},${slot.wz}`);
      }

      if (shouldCut !== slot.isCut) {
        slot.isCut = shouldCut;
        const batch = this.wallBatches.get(slot.batchKey);
        if (batch) {
          dirtyBatches.add(batch);
        }
      }
    }

    const tmpMatrix = new THREE.Matrix4();
    for (const batch of dirtyBatches) {
      let fullCount = 0;
      let lowCount = 0;
      for (const slot of batch.slots) {
        if (slot.isCut) {
          for (let p = 0; p < batch.lowMeshes.length; p++) {
            tmpMatrix.multiplyMatrices(slot.lowMatrix, batch.lowParts[p]!.localMatrix);
            batch.lowMeshes[p]!.setMatrixAt(lowCount, tmpMatrix);
          }
          lowCount++;
        } else {
          for (let p = 0; p < batch.fullMeshes.length; p++) {
            tmpMatrix.multiplyMatrices(slot.fullMatrix, batch.fullParts[p]!.localMatrix);
            batch.fullMeshes[p]!.setMatrixAt(fullCount, tmpMatrix);
          }
          fullCount++;
        }
      }
      for (const m of batch.fullMeshes) {
        m.count = fullCount;
        m.visible = fullCount > 0;
        m.instanceMatrix.needsUpdate = true;
      }
      for (const m of batch.lowMeshes) {
        m.count = lowCount;
        m.visible = lowCount > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }

    // Hide wall-mounted posters/clocks/signs whose host wall is currently cut down (pack visible instances)
    for (const batch of this.wallMountBatches) {
      let activeCount = 0;
      for (const prop of batch.items) {
        if (cutHosts.has(`${prop.hostWx},${prop.hostWz}`)) continue;
        for (let p = 0; p < batch.meshes.length; p++) {
          tmpMatrix.multiplyMatrices(prop.matrix, prop.parts[p]!.localMatrix);
          batch.meshes[p]!.setMatrixAt(activeCount, tmpMatrix);
        }
        activeCount++;
      }
      for (const m of batch.meshes) {
        m.count = activeCount;
        m.visible = activeCount > 0;
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  dispose(): void {
    for (const d of this.extraDisposables) {
      d.geometry?.dispose();
      d.material?.dispose();
    }
    for (const obj of this.destructibleProps.values()) {
      obj.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.geometry?.dispose();
        }
      });
    }
    this.destructibleProps.clear();
    this.staticMeshes.length = 0;
    this.wallBatches.clear();
    this.wallSlots.length = 0;
    this.wallMountBatches.length = 0;
    this.group.removeFromParent();
  }
}
