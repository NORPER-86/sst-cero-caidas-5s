import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface ExtractedPart {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.Material;
  readonly localMatrix: THREE.Matrix4;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
}

/**
 * Shared GLB loader + Meshopt decoder + asset cache for modular props and rigged characters.
 */
export class ModelCache {
  private readonly loader = new GLTFLoader();
  private readonly rawCache = new Map<string, Promise<GLTF>>();
  private readonly partsCache = new Map<string, Promise<readonly ExtractedPart[]>>();
  private readyPromise: Promise<void> | null = null;
  private disposed = false;

  private ensureReady(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = MeshoptDecoder.ready.then(() => {
        this.loader.setMeshoptDecoder(MeshoptDecoder);
      });
    }
    return this.readyPromise;
  }

  loadGltf(modelName: string): Promise<GLTF> {
    const existing = this.rawCache.get(modelName);
    if (existing) {
      return existing;
    }

    const url = `/models/${modelName}`;
    const promise = this.ensureReady().then(
      () =>
        new Promise<GLTF>((resolve, reject) => {
          this.loader.load(
            url,
            (gltf) => {
              if (this.disposed) {
                reject(new Error('ModelCache disposed'));
                return;
              }
              gltf.scene.traverse((obj) => {
                if (obj instanceof THREE.Mesh) {
                  obj.castShadow = true;
                  obj.receiveShadow = true;
                  const mat = obj.material;
                  if (mat instanceof THREE.MeshStandardMaterial) {
                    mat.envMapIntensity = 0.85;
                  }
                }
              });
              resolve(gltf);
            },
            undefined,
            (err) => reject(err instanceof Error ? err : new Error(`Failed loading ${url}`))
          );
        })
    );

    this.rawCache.set(modelName, promise);
    return promise;
  }

  async getParts(modelName: string): Promise<readonly ExtractedPart[]> {
    const existing = this.partsCache.get(modelName);
    if (existing) {
      return existing;
    }

    const promise = this.loadGltf(modelName).then((gltf) => {
      gltf.scene.updateMatrixWorld(true);
      const parts: ExtractedPart[] = [];
      gltf.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.geometry) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const primaryMat = mats[0];
          if (!primaryMat) return;
          const clonedGeo = obj.geometry.clone();
          const isGlass = primaryMat.transparent || primaryMat.name.toLowerCase().includes('glass');
          parts.push({
            geometry: clonedGeo,
            material: primaryMat,
            localMatrix: obj.matrixWorld.clone(),
            castShadow: !isGlass,
            receiveShadow: true
          });
        }
      });
      return parts;
    });

    this.partsCache.set(modelName, promise);
    return promise;
  }

  async instantiateCharacter(
    modelName: string
  ): Promise<{ root: THREE.Object3D; animations: readonly THREE.AnimationClip[] }> {
    const gltf = await this.loadGltf(modelName);
    const root = cloneSkinned(gltf.scene);
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });
    return { root, animations: gltf.animations };
  }

  async cloneStaticModel(modelName: string): Promise<THREE.Group> {
    const gltf = await this.loadGltf(modelName);
    const group = new THREE.Group();
    const cloned = gltf.scene.clone(true);
    group.add(cloned);
    return group;
  }

  dispose(): void {
    this.disposed = true;
    for (const p of this.partsCache.values()) {
      void p
        .then((parts) => {
          for (const part of parts) {
            part.geometry.dispose();
            part.material.dispose();
          }
        })
        .catch(() => {});
    }
    this.partsCache.clear();
    this.rawCache.clear();
  }
}
