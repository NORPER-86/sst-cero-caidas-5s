import {
  chunkKey,
  localBlockIndex,
  worldToChunkCoord,
  worldToLocalCoord
} from '../core/coords';
import type { ChunkDeltaEntry } from '../workers/chunk.worker';

export interface PersistedWorldState {
  readonly seed: number;
  readonly playerPos: [number, number, number];
  readonly deltas: Record<string, Array<[number, number]>>;
}

const DB_NAME = 'voxel-web-foundation-db';
const DB_VERSION = 1;
const STORE_NAME = 'worlds';
const DEFAULT_WORLD_KEY = 'active-world';
const SAVE_DEBOUNCE_MS = 500;

/**
 * Pure in-memory delta map that tracks only player-modified blocks relative to procedural terrain.
 * Can run 100% in Node.js for unit tests and serializes compactly to IndexedDB.
 */
export class WorldDeltaStore {
  private seed: number;
  private playerPos: [number, number, number];
  private readonly chunkDeltas = new Map<string, Map<number, number>>();

  constructor(seed: number, playerPos: [number, number, number] = [0.5, 40, 0.5]) {
    this.seed = seed | 0;
    this.playerPos = [...playerPos];
  }

  getSeed(): number {
    return this.seed;
  }

  setSeed(seed: number): void {
    this.seed = seed | 0;
  }

  getPlayerPos(): [number, number, number] {
    return [...this.playerPos];
  }

  setPlayerPos(x: number, y: number, z: number): void {
    this.playerPos = [x, y, z];
  }

  recordBlockEdit(wx: number, wy: number, wz: number, blockId: number): void {
    const cx = worldToChunkCoord(wx);
    const cz = worldToChunkCoord(wz);
    const lx = worldToLocalCoord(wx);
    const lz = worldToLocalCoord(wz);
    const ly = Math.floor(wy);
    const key = chunkKey(cx, cz);
    const idx = localBlockIndex(lx, ly, lz);

    let map = this.chunkDeltas.get(key);
    if (!map) {
      map = new Map<number, number>();
      this.chunkDeltas.set(key, map);
    }
    map.set(idx, blockId);
  }

  getChunkDeltas(cx: number, cz: number): ChunkDeltaEntry[] | undefined {
    const map = this.chunkDeltas.get(chunkKey(cx, cz));
    if (!map || map.size === 0) {
      return undefined;
    }
    const entries: ChunkDeltaEntry[] = [];
    for (const [index, id] of map.entries()) {
      entries.push({ index, id });
    }
    return entries;
  }

  clearAll(newSeed: number, spawnPos: [number, number, number] = [0.5, 40, 0.5]): void {
    this.seed = newSeed | 0;
    this.playerPos = [...spawnPos];
    this.chunkDeltas.clear();
  }

  serialize(): PersistedWorldState {
    const deltas: Record<string, Array<[number, number]>> = {};
    for (const [key, map] of this.chunkDeltas.entries()) {
      if (map.size > 0) {
        deltas[key] = Array.from(map.entries());
      }
    }
    return {
      seed: this.seed,
      playerPos: [...this.playerPos],
      deltas
    };
  }

  static deserialize(data: PersistedWorldState): WorldDeltaStore {
    const store = new WorldDeltaStore(data.seed, data.playerPos);
    for (const [key, pairs] of Object.entries(data.deltas)) {
      const map = new Map<number, number>();
      for (const [index, id] of pairs) {
        map.set(index, id);
      }
      if (map.size > 0) {
        store.chunkDeltas.set(key, map);
      }
    }
    return store;
  }
}

export function applyDeltasToVoxels(
  voxels: Uint8Array,
  deltas: readonly ChunkDeltaEntry[] | undefined
): Uint8Array {
  if (!deltas || deltas.length === 0) {
    return voxels;
  }
  for (const entry of deltas) {
    if (entry.index >= 0 && entry.index < voxels.length) {
      voxels[entry.index] = entry.id;
    }
  }
  return voxels;
}

export class WorldStorage {
  private db: IDBDatabase | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingState: PersistedWorldState | null = null;

  async open(): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      return;
    }
    if (this.db) {
      return;
    }

    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
    });
  }

  async load(): Promise<PersistedWorldState | null> {
    await this.open();
    if (!this.db) {
      return null;
    }

    const db = this.db;
    return new Promise<PersistedWorldState | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(DEFAULT_WORLD_KEY);
      req.onsuccess = () => {
        const result = req.result as PersistedWorldState | undefined;
        resolve(result ?? null);
      };
      req.onerror = () => reject(req.error ?? new Error('Failed to read world state'));
    });
  }

  scheduleSave(state: PersistedWorldState, debounceMs = SAVE_DEBOUNCE_MS): void {
    this.pendingState = state;
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.flush();
    }, debounceMs);
  }

  async flush(): Promise<void> {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (!this.pendingState) {
      return;
    }
    const snapshot = this.pendingState;
    this.pendingState = null;
    await this.writeImmediate(snapshot);
  }

  async writeImmediate(state: PersistedWorldState): Promise<void> {
    await this.open();
    if (!this.db) {
      return;
    }
    const db = this.db;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(state, DEFAULT_WORLD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to write world state'));
    });
  }

  close(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
