import * as THREE from 'three';
import {
  INTERACTION_COVERAGE_MATRIX,
  type CarryItemKind,
  type MopCondition,
  type ToolPoseId
} from '../core/interaction/interaction-engine';
import type { SstToolId } from '../core/tools/tool-belt';
import type { ModelCache } from './model-cache';

const CARRY_MODELS: Record<Exclude<CarryItemKind, 'none'>, string> = {
  box: 'prop_box.glb',
  hazard_crate: 'sst_pallet_crate.glb',
  trash_bag: 'tool_spill_kit.glb'
};

/**
 * Attaches the active 3D SST tool to the worker's right arm (1 draw call)
 * and renders physically carried boxes/bags in front of the torso.
 */
export class HeldToolRenderer {
  private readonly toolHolder = new THREE.Group();
  private readonly carryHolder = new THREE.Group();
  private readonly loadedTools = new Map<SstToolId, THREE.Object3D>();
  private readonly loadedCarries = new Map<Exclude<CarryItemKind, 'none'>, THREE.Object3D>();

  private activeTool: SstToolId = 'hand';
  private activeCarry: CarryItemKind = 'none';
  private mopCondition: MopCondition = 'clean';
  private activePose: ToolPoseId = 'idle_hold';
  private poseTimer = 0;
  private mounted = false;

  constructor(private readonly modelCache: ModelCache) {
    this.toolHolder.name = 'sst-held-tool';
    this.carryHolder.name = 'sst-carry-prop';
  }

  attachToCharacter(root: THREE.Object3D): void {
    const rightArm = root.getObjectByName('arm-right') ?? root.getObjectByName('torso') ?? root;
    const torso = root.getObjectByName('torso') ?? root;

    this.toolHolder.position.set(-0.02, -0.10, 0.05);
    this.toolHolder.rotation.set(Math.PI * 0.56, 0.06, -0.08);
    this.toolHolder.scale.setScalar(1.08);
    rightArm.add(this.toolHolder);

    this.carryHolder.position.set(0, 0.04, 0.25);
    this.carryHolder.scale.setScalar(0.36);
    torso.add(this.carryHolder);

    this.mounted = true;
    void this.syncVisuals();
  }

  setState(tool: SstToolId, carry: CarryItemKind, mopCondition: MopCondition): void {
    const changed =
      this.activeTool !== tool ||
      this.activeCarry !== carry ||
      this.mopCondition !== mopCondition;
    this.activeTool = tool;
    this.activeCarry = carry;
    this.mopCondition = mopCondition;
    if (changed && this.mounted) {
      void this.syncVisuals();
    }
  }

  triggerPose(pose: ToolPoseId, durationSec = 0.45): void {
    this.activePose = pose;
    this.poseTimer = durationSec;
  }

  update(dt: number): void {
    if (this.poseTimer > 0) {
      this.poseTimer = Math.max(0, this.poseTimer - dt);
      const t = 1 - this.poseTimer / 0.45;
      if (this.activePose === 'sweep_mop') {
        this.toolHolder.rotation.set(
          Math.PI * 0.56 + Math.sin(t * Math.PI * 3) * 0.18,
          0.06 + Math.cos(t * Math.PI * 3) * 0.36,
          -0.08
        );
      } else if (this.activePose === 'aim_tablet' || this.activePose === 'scan_inspect') {
        this.toolHolder.rotation.set(Math.PI * 0.16, -0.22, 0);
      } else {
        this.toolHolder.rotation.set(
          Math.PI * 0.56 + Math.sin(t * Math.PI) * 0.42,
          0.06,
          -0.08
        );
      }
      if (this.poseTimer === 0) {
        this.toolHolder.rotation.set(Math.PI * 0.56, 0.06, -0.08);
      }
    }
  }

  private async syncVisuals(): Promise<void> {
    // Hide all loaded tools and carries first
    for (const obj of this.loadedTools.values()) obj.visible = false;
    for (const obj of this.loadedCarries.values()) obj.visible = false;

    if (this.activeCarry !== 'none') {
      const carryKey = this.activeCarry;
      let carryObj = this.loadedCarries.get(carryKey);
      if (!carryObj) {
        carryObj = await this.modelCache.cloneStaticModel(CARRY_MODELS[carryKey]).catch(() => {
          const fallback = new THREE.Mesh(
            new THREE.BoxGeometry(0.5, 0.4, 0.5),
            new THREE.MeshStandardMaterial({ color: 0xd97706 })
          );
          const g = new THREE.Group();
          g.add(fallback);
          return g;
        });
        carryObj.traverse((c) => {
          if (c instanceof THREE.Mesh) c.castShadow = false;
        });
        this.carryHolder.add(carryObj);
        this.loadedCarries.set(carryKey, carryObj);
      }
      carryObj.visible = true;
      return;
    }

    const modelFile = INTERACTION_COVERAGE_MATRIX[this.activeTool].heldModel;
    if (!modelFile) return;

    let toolObj = this.loadedTools.get(this.activeTool);
    if (!toolObj) {
      toolObj = await this.modelCache.cloneStaticModel(modelFile).catch(() => {
        const g = new THREE.Group();
        g.add(
          new THREE.Mesh(
            new THREE.CylinderGeometry(0.02, 0.02, 0.35, 8),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8 })
          )
        );
        return g;
      });
      toolObj.traverse((c) => {
        if (c instanceof THREE.Mesh) {
          c.castShadow = false;
          c.receiveShadow = false;
        }
      });
      this.toolHolder.add(toolObj);
      this.loadedTools.set(this.activeTool, toolObj);
    }

    if (this.activeTool === 'mop') {
      toolObj.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshStandardMaterial) {
          if (this.mopCondition === 'oil_contaminated') {
            c.material.color.setHex(0x6b4423);
          } else if (this.mopCondition === 'saturated') {
            c.material.color.setHex(0x93c5fd);
          } else {
            c.material.color.setHex(0xffffff);
          }
        }
      });
    }

    toolObj.visible = true;
  }

  dispose(): void {
    this.loadedTools.clear();
    this.loadedCarries.clear();
  }
}
