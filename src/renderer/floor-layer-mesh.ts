import * as THREE from 'three';
import type { FloorLayerEntry, FloorLayerStore } from '../core/floor-layers';
import { MOP_WASH_STATION_POS } from '../core/tools/tool-belt';
import type { SstToolId } from '../core/tools/tool-belt';
import type { ModelCache } from './model-cache';

function buildOrganicPuddleGeometry(seed: number, radius = 0.44): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const points = 18;
  for (let i = 0; i <= points; i++) {
    const angle = (i / points) * Math.PI * 2;
    const wave =
      0.78 +
      0.16 * Math.sin(angle * 3 + seed * 1.7) +
      0.1 * Math.cos(angle * 5 - seed * 2.3);
    const r = radius * wave;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.014, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function buildCurvedTubeGeometry(seed: number, radius: number): THREE.TubeGeometry {
  const flip = seed % 2 === 0 ? 1 : -1;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.55, radius, -0.14 * flip),
    new THREE.Vector3(-0.75, radius, 0.28 * flip),
    new THREE.Vector3(0.0, radius, -0.22 * flip),
    new THREE.Vector3(0.8, radius, 0.24 * flip),
    new THREE.Vector3(1.55, radius, -0.10 * flip)
  ]);
  return new THREE.TubeGeometry(curve, 32, radius, 8, false);
}

/**
 * Renders organic, readable 3D floor hazards & SST engineering controls
 * with glossy specular puddles, curved cables/hoses, A-frame warning signs, and 5S tape.
 */
export class FloorLayerRenderer {
  readonly group = new THREE.Group();
  private readonly cellMeshes = new Map<string, THREE.Object3D>();
  private readonly animatedRipples: THREE.Mesh[] = [];
  private readonly ghostPreview: THREE.Mesh;

  constructor(
    scene: THREE.Scene,
    private readonly modelCache?: ModelCache
  ) {
    this.group.name = 'sst-floor-layers';
    scene.add(this.group);

    // Estación de Aseo (Mop Wash Bucket in Inducción corner)
    const station = new THREE.Group();
    station.position.set(MOP_WASH_STATION_POS[0] + 0.5, 11.01, MOP_WASH_STATION_POS[1] + 0.5);
    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.2, 0.38, 12),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.35 })
    );
    bucket.position.y = 0.19;
    bucket.castShadow = false;
    const waterTop = new THREE.Mesh(
      new THREE.CircleGeometry(0.21, 12),
      new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.08, clearcoat: 1 })
    );
    waterTop.rotation.x = -Math.PI / 2;
    waterTop.position.y = 0.36;
    station.add(bucket, waterTop);
    this.group.add(station);

    // Ghost preview for wet sign placement
    const ghostGeo = new THREE.ConeGeometry(0.18, 0.56, 4);
    const ghostMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.45,
      depthWrite: false
    });
    this.ghostPreview = new THREE.Mesh(ghostGeo, ghostMat);
    this.ghostPreview.visible = false;
    this.group.add(this.ghostPreview);
  }

  setHoverPreview(wx: number, wy: number, wz: number, activeTool: SstToolId): void {
    const mat = this.ghostPreview.material;
    if (activeTool === 'wet_sign') {
      this.ghostPreview.visible = true;
      this.ghostPreview.scale.set(1, 1, 1);
      if (mat instanceof THREE.MeshBasicMaterial) mat.color.setHex(0xfacc15);
      this.ghostPreview.position.set(wx + 0.5, wy + 1.29, wz + 0.5);
    } else if (activeTool === 'cable_cover') {
      this.ghostPreview.visible = true;
      this.ghostPreview.scale.set(1.3, 0.2, 1.3);
      if (mat instanceof THREE.MeshBasicMaterial) mat.color.setHex(0xfb923c);
      this.ghostPreview.position.set(wx + 0.5, wy + 1.07, wz + 0.5);
    } else if (activeTool === 'spill_kit') {
      this.ghostPreview.visible = true;
      this.ghostPreview.scale.set(1.2, 0.15, 1.2);
      if (mat instanceof THREE.MeshBasicMaterial) mat.color.setHex(0xf59e0b);
      this.ghostPreview.position.set(wx + 0.5, wy + 1.05, wz + 0.5);
    } else {
      this.ghostPreview.visible = false;
    }
  }

  sync(store: FloorLayerStore): void {
    const activeKeys = new Set<string>();

    for (const entry of store.values()) {
      const vol = Number((entry.remainingVolume ?? 1).toFixed(2));
      const abs = Number((entry.absorbentApplied ?? 0).toFixed(2));
      const key = `${entry.wx},${entry.wy},${entry.wz}:${entry.kind}:${entry.hasWetSign ? 1 : 0}:${vol}:${entry.smearedByMop ? 1 : 0}:${abs}`;
      activeKeys.add(key);

      if (this.cellMeshes.has(key)) {
        continue;
      }

      const obj = this.buildHazardMesh(entry);
      obj.position.set(entry.wx + 0.5, entry.wy + 1.005, entry.wz + 0.5);
      this.group.add(obj);
      this.cellMeshes.set(key, obj);
    }

    for (const [key, obj] of this.cellMeshes) {
      if (!activeKeys.has(key)) {
        this.disposeObject(obj);
        this.group.remove(obj);
        this.cellMeshes.delete(key);
      }
    }
  }

  update(dt: number): void {
    const t = performance.now() * 0.0028;
    for (let i = 0; i < this.animatedRipples.length; i++) {
      const ring = this.animatedRipples[i]!;
      if (!ring.parent) continue;
      const phase = (t + i * 0.7) % 1;
      const s = 0.65 + phase * 0.55;
      ring.scale.set(s, 1, s);
      const mat = ring.material;
      if (mat instanceof THREE.MeshBasicMaterial) {
        mat.opacity = (1 - phase) * 0.55;
      }
    }
    void dt;
  }

  private buildHazardMesh(entry: FloorLayerEntry): THREE.Group {
    const g = new THREE.Group();
    const seed = Math.abs(entry.wx * 31 + entry.wz * 17);

    switch (entry.kind) {
      case 'water_puddle': {
        const volScale = Math.max(0.35, Math.sqrt(entry.remainingVolume ?? 1));
        const geo = buildOrganicPuddleGeometry(seed, 0.44 * volScale);
        const mat = new THREE.MeshPhysicalMaterial({
          color: 0x38bdf8,
          roughness: 0.06,
          metalness: 0.05,
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          transparent: true,
          opacity: 0.82
        });
        const puddle = new THREE.Mesh(geo, mat);
        puddle.receiveShadow = true;
        g.add(puddle);

        const ringGeo = new THREE.RingGeometry(0.18, 0.22, 20);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xe0f2fe,
          transparent: true,
          opacity: 0.5,
          depthWrite: false
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.y = 0.022;
        g.add(ring);
        this.animatedRipples.push(ring);
        break;
      }

      case 'oil_spill': {
        const radius = entry.smearedByMop ? 0.56 : 0.45;
        const geo = buildOrganicPuddleGeometry(seed + 3, radius);
        const mat = new THREE.MeshPhysicalMaterial({
          color: entry.smearedByMop ? 0x1c1208 : 0x2a1b0e,
          roughness: 0.04,
          metalness: 0.25,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          iridescence: 0.9,
          iridescenceIOR: 1.35
        });
        const spill = new THREE.Mesh(geo, mat);
        spill.receiveShadow = true;
        g.add(spill);

        if ((entry.absorbentApplied ?? 0) > 0) {
          const granGeo = new THREE.CylinderGeometry(0.24, 0.34, 0.045, 10);
          const granMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.92 });
          const gran = new THREE.Mesh(granGeo, granMat);
          gran.position.y = 0.025;
          g.add(gran);
        }

        const rimGeo = new THREE.RingGeometry(0.32, 0.37, 20);
        rimGeo.rotateX(-Math.PI / 2);
        const rimMat = new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.42,
          depthWrite: false
        });
        const rim = new THREE.Mesh(rimGeo, rimMat);
        rim.position.y = 0.02;
        g.add(rim);
        break;
      }

      case 'coffee_spill': {
        const volScale = Math.max(0.35, Math.sqrt(entry.remainingVolume ?? 1));
        const geo = buildOrganicPuddleGeometry(seed + 7, 0.36 * volScale);
        const mat = new THREE.MeshPhysicalMaterial({
          color: 0x6b3e26,
          roughness: 0.08,
          clearcoat: 0.95
        });
        g.add(new THREE.Mesh(geo, mat));

        // Tipped disposable coffee cup beside the spill
        const cupGeo = new THREE.CylinderGeometry(0.065, 0.048, 0.14, 12);
        const cupMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
        const cup = new THREE.Mesh(cupGeo, cupMat);
        cup.position.set(0.28, 0.06, 0.22);
        cup.rotation.set(Math.PI / 2, 0.5, 0.4);
        cup.castShadow = true;
        g.add(cup);
        break;
      }

      case 'loose_cable':
      case 'air_hose': {
        const isHose = entry.kind === 'air_hose';
        const radius = isHose ? 0.042 : 0.026;
        const tubeGeo = buildCurvedTubeGeometry(seed, radius);
        const tubeMat = new THREE.MeshStandardMaterial({
          color: isHose ? 0xea580c : 0x1e293b,
          roughness: 0.42,
          metalness: 0.1
        });
        const tube = new THREE.Mesh(tubeGeo, tubeMat);
        tube.castShadow = true;
        g.add(tube);

        const plugGeo = new THREE.BoxGeometry(0.14, 0.07, 0.10);
        const plugMat = new THREE.MeshStandardMaterial({
          color: isHose ? 0xfacc15 : 0xf97316,
          roughness: 0.35
        });
        const plug = new THREE.Mesh(plugGeo, plugMat);
        plug.position.set(1.52, 0.035, (seed % 2 === 0 ? -1 : 1) * 0.10);
        plug.castShadow = false;
        g.add(plug);

        const stripGeo = new THREE.BoxGeometry(0.28, 0.055, 0.11);
        const stripMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45 });
        const strip = new THREE.Mesh(stripGeo, stripMat);
        strip.position.set(-1.52, 0.028, (seed % 2 === 0 ? -1 : 1) * 0.14);
        g.add(strip);
        break;
      }

      case 'plastic_wrap': {
        const sheetGeo = new THREE.PlaneGeometry(0.74, 0.68, 4, 4);
        sheetGeo.rotateX(-Math.PI / 2);
        const pos = sheetGeo.attributes['position']!;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          pos.setY(i, 0.02 + Math.abs(Math.sin(x * 8 + z * 6)) * 0.06);
        }
        sheetGeo.computeVertexNormals();
        const sheetMat = new THREE.MeshPhysicalMaterial({
          color: 0xe2e8f0,
          roughness: 0.22,
          clearcoat: 0.8,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide
        });
        const sheet = new THREE.Mesh(sheetGeo, sheetMat);
        sheet.castShadow = true;
        g.add(sheet);

        const strapGeo = new THREE.TorusGeometry(0.18, 0.015, 6, 16);
        strapGeo.rotateX(Math.PI / 2);
        const strapMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
        const strap = new THREE.Mesh(strapGeo, strapMat);
        strap.position.set(0.12, 0.04, -0.08);
        g.add(strap);
        break;
      }

      case 'metal_shavings': {
        const sliverGeo = new THREE.TorusGeometry(0.055, 0.014, 6, 10, Math.PI * 1.4);
        const sliverMat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          metalness: 0.9,
          roughness: 0.24
        });
        for (let i = 0; i < 8; i++) {
          const s = new THREE.Mesh(sliverGeo, sliverMat);
          const a = (i / 8) * Math.PI * 2 + seed;
          const r = 0.12 + (i % 3) * 0.1;
          s.position.set(Math.cos(a) * r, 0.022, Math.sin(a) * r);
          s.rotation.set(0.6 * (i % 2), a, 0.4);
          s.castShadow = false;
          g.add(s);
        }
        break;
      }

      case 'raised_mat': {
        const matGeo = new THREE.BoxGeometry(0.84, 0.024, 0.72);
        const matMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
        const rug = new THREE.Mesh(matGeo, matMat);
        rug.position.y = 0.012;
        rug.receiveShadow = true;
        g.add(rug);

        const flapGeo = new THREE.BoxGeometry(0.28, 0.024, 0.28);
        const flapMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6 });
        const flap = new THREE.Mesh(flapGeo, flapMat);
        flap.position.set(0.28, 0.08, 0.22);
        flap.rotation.set(-0.45, 0, 0.45);
        flap.castShadow = true;
        g.add(flap);
        break;
      }

      case 'open_grate': {
        const frameGeo = new THREE.BoxGeometry(0.86, 0.04, 0.86);
        const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.45 });
        g.add(new THREE.Mesh(frameGeo, frameMat));

        const pitGeo = new THREE.BoxGeometry(0.7, 0.05, 0.7);
        const pitMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.95 });
        const pit = new THREE.Mesh(pitGeo, pitMat);
        pit.position.y = 0.005;
        g.add(pit);

        // Displaced grate lid leaned on side
        const lidGeo = new THREE.BoxGeometry(0.68, 0.03, 0.68);
        const lidMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7, roughness: 0.35 });
        const lid = new THREE.Mesh(lidGeo, lidMat);
        lid.position.set(0.35, 0.06, -0.32);
        lid.rotation.set(0.2, 0.35, -0.15);
        lid.castShadow = true;
        g.add(lid);
        break;
      }

      case 'loose_trash': {
        const paperColors = [0xf8fafc, 0xfef3c7, 0xbfdbfe, 0xd6b08c];
        const ballGeo = new THREE.DodecahedronGeometry(0.085, 0);
        for (let i = 0; i < 5; i++) {
          const m = new THREE.Mesh(
            ballGeo,
            new THREE.MeshStandardMaterial({ color: paperColors[i % paperColors.length], roughness: 0.8 })
          );
          const a = i * 1.3 + seed;
          m.position.set(Math.cos(a) * 0.24, 0.06, Math.sin(a) * 0.24);
          m.scale.set(1.2, 0.65, 1.0);
          m.castShadow = true;
          g.add(m);
        }
        break;
      }

      case 'cable_cover': {
        const rampGeo = new THREE.BoxGeometry(2.65, 0.09, 0.36);
        const rampMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.42 });
        const ramp = new THREE.Mesh(rampGeo, rampMat);
        ramp.position.y = 0.045;
        ramp.castShadow = true;
        g.add(ramp);

        const stripeGeo = new THREE.BoxGeometry(2.65, 0.095, 0.13);
        const stripeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
        const stripe = new THREE.Mesh(stripeGeo, stripeMat);
        stripe.position.y = 0.048;
        g.add(stripe);
        break;
      }

      case 'yellow_tape': {
        const tapeMat = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          roughness: 0.4,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1
        });
        const hBar = new THREE.BoxGeometry(0.94, 0.015, 0.12);
        const vBar = new THREE.BoxGeometry(0.12, 0.015, 0.94);
        const top = new THREE.Mesh(hBar, tapeMat);
        top.position.set(0, 0.01, -0.4);
        const bot = new THREE.Mesh(hBar, tapeMat);
        bot.position.set(0, 0.01, 0.4);
        const left = new THREE.Mesh(vBar, tapeMat);
        left.position.set(-0.4, 0.01, 0);
        const right = new THREE.Mesh(vBar, tapeMat);
        right.position.set(0.4, 0.01, 0);
        g.add(top, bot, left, right);
        break;
      }

      case 'drip_tray': {
        const panGeo = new THREE.BoxGeometry(0.76, 0.08, 0.76);
        const panMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.45, roughness: 0.35 });
        const pan = new THREE.Mesh(panGeo, panMat);
        pan.position.y = 0.04;
        pan.castShadow = true;
        g.add(pan);

        const padGeo = new THREE.BoxGeometry(0.56, 0.04, 0.56);
        const padMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.8 });
        const pad = new THREE.Mesh(padGeo, padMat);
        pad.position.y = 0.08;
        g.add(pad);
        break;
      }

      case 'absorbent': {
        const moundGeo = new THREE.CylinderGeometry(0.28, 0.42, 0.06, 12);
        const moundMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.92 });
        const mound = new THREE.Mesh(moundGeo, moundMat);
        mound.position.y = 0.03;
        g.add(mound);
        break;
      }

      case 'grate_cover': {
        const grateGeo = new THREE.BoxGeometry(0.84, 0.035, 0.84);
        const grateMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.75, roughness: 0.35 });
        const grate = new THREE.Mesh(grateGeo, grateMat);
        grate.position.y = 0.018;
        g.add(grate);
        break;
      }

      case 'wet_floor_sign':
        break;

      default: {
        const fallbackGeo = new THREE.BoxGeometry(0.75, 0.03, 0.75);
        const fallbackMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65 });
        g.add(new THREE.Mesh(fallbackGeo, fallbackMat));
      }
    }

    if (entry.hasWetSign || entry.kind === 'wet_floor_sign') {
      const signHolder = new THREE.Group();
      signHolder.position.set(entry.kind === 'wet_floor_sign' ? 0 : 0.28, 0, entry.kind === 'wet_floor_sign' ? 0 : 0.28);
      signHolder.rotation.y = Math.PI / 5;
      g.add(signHolder);

      if (this.modelCache) {
        void this.modelCache.cloneStaticModel('sst_wet_sign.glb').then((signObj) => {
          if (signHolder.parent) {
            signHolder.add(signObj);
          }
        });
      } else {
        const coneGeo = new THREE.ConeGeometry(0.18, 0.56, 4);
        const coneMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.38 });
        const cone = new THREE.Mesh(coneGeo, coneMat);
        cone.position.y = 0.28;
        cone.castShadow = true;
        signHolder.add(cone);
      }
    }

    return g;
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (child.material instanceof THREE.Material) {
          child.material.dispose();
        }
      }
    });
  }

  dispose(): void {
    for (const obj of this.cellMeshes.values()) {
      this.disposeObject(obj);
      this.group.remove(obj);
    }
    this.cellMeshes.clear();
    this.animatedRipples.length = 0;
    this.group.removeFromParent();
  }
}
