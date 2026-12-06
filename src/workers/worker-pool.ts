import { chunkKey } from '../core/coords';
import type {
  ChunkDeltaEntry,
  ChunkWorkerRequest,
  MeshWorkerResponse
} from './chunk.worker';

export const WORKER_POOL_SIZE = 3;

export interface WorkerLike {
  onmessage: ((event: MessageEvent<MeshWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: ChunkWorkerRequest, transfer?: Transferable[]): void;
  terminate(): void;
}

interface QueuedJob {
  readonly jobId: number;
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly key: string;
  readonly request: ChunkWorkerRequest;
  readonly transfer: Transferable[];
  readonly resolve: (value: MeshWorkerResponse) => void;
  readonly reject: (reason: Error) => void;
}

interface WorkerSlot {
  readonly worker: WorkerLike;
  activeJob: QueuedJob | null;
}

function createDefaultWorker(): WorkerLike {
  return new Worker(new URL('./chunk.worker.ts', import.meta.url), {
    type: 'module'
  }) as unknown as WorkerLike;
}

export class WorkerPool {
  readonly size: number;
  private readonly slots: WorkerSlot[] = [];
  private readonly queue: QueuedJob[] = [];
  private nextJobId = 1;
  private disposed = false;

  constructor(workerFactory: () => WorkerLike = createDefaultWorker, size: number = WORKER_POOL_SIZE) {
    this.size = size;
    for (let i = 0; i < size; i++) {
      const worker = workerFactory();
      const slot: WorkerSlot = { worker, activeJob: null };

      worker.onmessage = (event: MessageEvent<MeshWorkerResponse>): void => {
        const job = slot.activeJob;
        slot.activeJob = null;
        if (job) {
          job.resolve(event.data);
        }
        this.pumpQueue();
      };

      worker.onerror = (event: ErrorEvent): void => {
        const job = slot.activeJob;
        slot.activeJob = null;
        if (job) {
          job.reject(new Error(event.message || 'Chunk worker execution error'));
        }
        this.pumpQueue();
      };

      this.slots.push(slot);
    }
  }

  getPendingCount(): number {
    return this.queue.length;
  }

  getActiveCount(): number {
    let active = 0;
    for (const slot of this.slots) {
      if (slot.activeJob !== null) {
        active++;
      }
    }
    return active;
  }

  generateAndMesh(
    chunkX: number,
    chunkZ: number,
    seed: number,
    deltas?: readonly ChunkDeltaEntry[]
  ): Promise<MeshWorkerResponse> {
    const jobId = this.nextJobId++;
    const request: ChunkWorkerRequest = {
      type: 'GENERATE_AND_MESH',
      jobId,
      chunkX,
      chunkZ,
      seed,
      deltas
    };
    return this.enqueue(jobId, chunkX, chunkZ, request, []);
  }

  remeshPadded(
    chunkX: number,
    chunkZ: number,
    paddedVoxels: Uint8Array
  ): Promise<MeshWorkerResponse> {
    const jobId = this.nextJobId++;
    const request: ChunkWorkerRequest = {
      type: 'REMESH_PADDED',
      jobId,
      chunkX,
      chunkZ,
      paddedVoxels
    };
    return this.enqueue(jobId, chunkX, chunkZ, request, [paddedVoxels.buffer]);
  }

  /**
   * Cancels queued (not yet started) jobs for a specific chunk that left the view radius.
   */
  cancelChunk(chunkX: number, chunkZ: number): number {
    const targetKey = chunkKey(chunkX, chunkZ);
    let cancelled = 0;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const job = this.queue[i];
      if (job && job.key === targetKey) {
        this.queue.splice(i, 1);
        job.reject(new CancelledChunkJobError(chunkX, chunkZ));
        cancelled++;
      }
    }
    return cancelled;
  }

  /**
   * Cancels all queued jobs outside the active radius around (centerCx, centerCz).
   */
  pruneOutOfRange(centerCx: number, centerCz: number, maxRadius: number): number {
    let cancelled = 0;
    for (let i = this.queue.length - 1; i >= 0; i--) {
      const job = this.queue[i];
      if (!job) {
        continue;
      }
      if (
        Math.abs(job.chunkX - centerCx) > maxRadius ||
        Math.abs(job.chunkZ - centerCz) > maxRadius
      ) {
        this.queue.splice(i, 1);
        job.reject(new CancelledChunkJobError(job.chunkX, job.chunkZ));
        cancelled++;
      }
    }
    return cancelled;
  }

  dispose(): void {
    this.disposed = true;
    while (this.queue.length > 0) {
      const job = this.queue.shift();
      job?.reject(new Error('WorkerPool disposed'));
    }
    for (const slot of this.slots) {
      slot.activeJob = null;
      slot.worker.terminate();
    }
  }

  private enqueue(
    jobId: number,
    chunkX: number,
    chunkZ: number,
    request: ChunkWorkerRequest,
    transfer: Transferable[]
  ): Promise<MeshWorkerResponse> {
    if (this.disposed) {
      return Promise.reject(new Error('WorkerPool disposed'));
    }

    return new Promise<MeshWorkerResponse>((resolve, reject) => {
      this.queue.push({
        jobId,
        chunkX,
        chunkZ,
        key: chunkKey(chunkX, chunkZ),
        request,
        transfer,
        resolve,
        reject
      });
      this.pumpQueue();
    });
  }

  private pumpQueue(): void {
    if (this.disposed || this.queue.length === 0) {
      return;
    }

    for (const slot of this.slots) {
      if (slot.activeJob !== null) {
        continue;
      }
      const nextJob = this.queue.shift();
      if (!nextJob) {
        break;
      }
      slot.activeJob = nextJob;
      slot.worker.postMessage(nextJob.request, nextJob.transfer);
    }
  }
}

export class CancelledChunkJobError extends Error {
  readonly chunkX: number;
  readonly chunkZ: number;

  constructor(chunkX: number, chunkZ: number) {
    super(`Chunk job cancelled: (${chunkX}, ${chunkZ})`);
    this.name = 'CancelledChunkJobError';
    this.chunkX = chunkX;
    this.chunkZ = chunkZ;
  }
}
