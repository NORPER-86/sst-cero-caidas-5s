import { describe, expect, it } from 'vitest';
import type { ChunkWorkerRequest, MeshWorkerResponse } from '../../src/workers/chunk.worker';
import {
  CancelledChunkJobError,
  WORKER_POOL_SIZE,
  WorkerPool,
  type WorkerLike
} from '../../src/workers/worker-pool';

class MockWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<MeshWorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  readonly inFlight: Array<{ req: ChunkWorkerRequest; transfer?: Transferable[] }> = [];
  terminated = false;

  postMessage(message: ChunkWorkerRequest, transfer?: Transferable[]): void {
    this.inFlight.push({ req: message, transfer });
  }

  completeNext(): void {
    const item = this.inFlight.shift();
    if (!item || !this.onmessage) {
      return;
    }
    const response: MeshWorkerResponse = {
      jobId: item.req.jobId,
      chunkX: item.req.chunkX,
      chunkZ: item.req.chunkZ,
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      uvs: new Float32Array(0),
      texLayers: new Float32Array(0),
      colors: new Float32Array(0),
      indices: new Uint32Array(0),
      vertexCount: 0,
      triangleCount: 0
    };
    this.onmessage({ data: response } as MessageEvent<MeshWorkerResponse>);
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('WorkerPool', () => {
  it('enforces a strict pool size of 3 workers and FIFO queue dispatch', async () => {
    const mocks: MockWorker[] = [];
    const pool = new WorkerPool(() => {
      const w = new MockWorker();
      mocks.push(w);
      return w;
    });

    expect(pool.size).toBe(3);
    expect(WORKER_POOL_SIZE).toBe(3);
    expect(mocks).toHaveLength(3);

    const p1 = pool.generateAndMesh(0, 0, 123);
    const p2 = pool.generateAndMesh(1, 0, 123);
    const p3 = pool.generateAndMesh(2, 0, 123);
    const p4 = pool.generateAndMesh(3, 0, 123);
    const p5 = pool.generateAndMesh(4, 0, 123);

    expect(pool.getActiveCount()).toBe(3);
    expect(pool.getPendingCount()).toBe(2);

    mocks[0]!.completeNext();
    const r1 = await p1;
    expect(r1.chunkX).toBe(0);
    expect(pool.getActiveCount()).toBe(3);
    expect(pool.getPendingCount()).toBe(1);

    mocks[1]!.completeNext();
    mocks[2]!.completeNext();
    mocks[0]!.completeNext();
    mocks[1]!.completeNext();

    const results = await Promise.all([p2, p3, p4, p5]);
    expect(results.map((r) => r.chunkX)).toEqual([1, 2, 3, 4]);
    expect(pool.getActiveCount()).toBe(0);
    expect(pool.getPendingCount()).toBe(0);

    pool.dispose();
    expect(mocks.every((m) => m.terminated)).toBe(true);
  });

  it('cancels queued out-of-range jobs without interrupting active slots', async () => {
    const mocks: MockWorker[] = [];
    const pool = new WorkerPool(() => {
      const w = new MockWorker();
      mocks.push(w);
      return w;
    });

    const active1 = pool.generateAndMesh(0, 0, 1);
    const active2 = pool.generateAndMesh(0, 1, 1);
    const active3 = pool.generateAndMesh(1, 0, 1);
    const queuedIn = pool.generateAndMesh(2, 2, 1);
    const queuedFar = pool.generateAndMesh(20, 20, 1);

    const cancelled = pool.pruneOutOfRange(0, 0, 6);
    expect(cancelled).toBe(1);
    await expect(queuedFar).rejects.toBeInstanceOf(CancelledChunkJobError);

    // Remaining queued job executes once a worker finishes
    mocks[0]!.completeNext();
    mocks[1]!.completeNext();
    mocks[2]!.completeNext();
    mocks[0]!.completeNext();

    const [r1, r2, r3, rIn] = await Promise.all([active1, active2, active3, queuedIn]);
    expect(r1.chunkX).toBe(0);
    expect(r2.chunkZ).toBe(1);
    expect(r3.chunkX).toBe(1);
    expect(rIn.chunkX).toBe(2);

    pool.dispose();
  });

  it('passes paddedVoxels.buffer in transfer list for REMESH_PADDED', async () => {
    const mocks: MockWorker[] = [];
    const pool = new WorkerPool(() => {
      const w = new MockWorker();
      mocks.push(w);
      return w;
    });

    const padded = new Uint8Array(20736);
    const promise = pool.remeshPadded(0, 0, padded);

    expect(mocks[0]!.inFlight[0]!.transfer).toEqual([padded.buffer]);
    mocks[0]!.completeNext();
    await promise;
    pool.dispose();
  });
});
