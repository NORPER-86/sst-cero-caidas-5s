import { greedyMeshChunk } from '../core/greedy-mesher';
import { TerrainGenerator } from '../core/terrain-generator';
import {
  CHUNK_SIZE_X,
  CHUNK_SIZE_Y,
  CHUNK_SIZE_Z,
  PADDED_VOLUME,
  localBlockIndex,
  paddedBlockIndex
} from '../core/coords';

export interface ChunkDeltaEntry {
  readonly index: number;
  readonly id: number;
}

export interface GenerateAndMeshRequest {
  readonly type: 'GENERATE_AND_MESH';
  readonly jobId: number;
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly seed: number;
  readonly deltas?: readonly ChunkDeltaEntry[];
}

export interface RemeshPaddedRequest {
  readonly type: 'REMESH_PADDED';
  readonly jobId: number;
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly paddedVoxels: Uint8Array;
}

export type ChunkWorkerRequest = GenerateAndMeshRequest | RemeshPaddedRequest;

export interface MeshWorkerResponse {
  readonly jobId: number;
  readonly chunkX: number;
  readonly chunkZ: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly texLayers: Float32Array;
  readonly colors: Float32Array;
  readonly indices: Uint32Array;
  readonly vertexCount: number;
  readonly triangleCount: number;
  readonly voxels?: Uint8Array;
}

let cachedSeed: number | null = null;
let cachedGenerator: TerrainGenerator | null = null;

function getGenerator(seed: number): TerrainGenerator {
  if (cachedGenerator && cachedSeed === (seed | 0)) {
    return cachedGenerator;
  }
  cachedSeed = seed | 0;
  cachedGenerator = new TerrainGenerator(cachedSeed);
  return cachedGenerator;
}

function buildPaddedFromGenerator(
  generator: TerrainGenerator,
  cx: number,
  cz: number,
  centerVoxels: Uint8Array
): Uint8Array {
  const padded = new Uint8Array(PADDED_VOLUME);

  // Copy center chunk
  for (let y = 0; y < CHUNK_SIZE_Y; y++) {
    for (let z = 0; z < CHUNK_SIZE_Z; z++) {
      const srcOffset = localBlockIndex(0, y, z);
      const dstOffset = paddedBlockIndex(1, y, z + 1);
      padded.set(centerVoxels.subarray(srcOffset, srcOffset + CHUNK_SIZE_X), dstOffset);
    }
  }

  // Generate 4 cardinal neighbor slices for seamless initial meshing
  const west = generator.generateChunkVoxels(cx - 1, cz);
  const east = generator.generateChunkVoxels(cx + 1, cz);
  const north = generator.generateChunkVoxels(cx, cz - 1);
  const south = generator.generateChunkVoxels(cx, cz + 1);

  for (let y = 0; y < CHUNK_SIZE_Y; y++) {
    for (let z = 0; z < CHUNK_SIZE_Z; z++) {
      padded[paddedBlockIndex(0, y, z + 1)] = west[localBlockIndex(CHUNK_SIZE_X - 1, y, z)] ?? 0;
      padded[paddedBlockIndex(CHUNK_SIZE_X + 1, y, z + 1)] = east[localBlockIndex(0, y, z)] ?? 0;
    }
    const northSrc = localBlockIndex(0, y, CHUNK_SIZE_Z - 1);
    padded.set(north.subarray(northSrc, northSrc + CHUNK_SIZE_X), paddedBlockIndex(1, y, 0));

    const southSrc = localBlockIndex(0, y, 0);
    padded.set(
      south.subarray(southSrc, southSrc + CHUNK_SIZE_X),
      paddedBlockIndex(1, y, CHUNK_SIZE_Z + 1)
    );
  }

  return padded;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<ChunkWorkerRequest>) => void) | null;
  postMessage: (message: MeshWorkerResponse, transfer: Transferable[]) => void;
};

workerScope.onmessage = (event: MessageEvent<ChunkWorkerRequest>): void => {
  const req = event.data;

  if (req.type === 'GENERATE_AND_MESH') {
    const generator = getGenerator(req.seed);
    const voxels = generator.generateChunkVoxels(req.chunkX, req.chunkZ);

    if (req.deltas) {
      for (const delta of req.deltas) {
        if (delta.index >= 0 && delta.index < voxels.length) {
          voxels[delta.index] = delta.id;
        }
      }
    }

    const padded = buildPaddedFromGenerator(generator, req.chunkX, req.chunkZ, voxels);
    const mesh = greedyMeshChunk(padded);

    const response: MeshWorkerResponse = {
      jobId: req.jobId,
      chunkX: req.chunkX,
      chunkZ: req.chunkZ,
      positions: mesh.positions,
      normals: mesh.normals,
      uvs: mesh.uvs,
      texLayers: mesh.texLayers,
      colors: mesh.colors,
      indices: mesh.indices,
      vertexCount: mesh.vertexCount,
      triangleCount: mesh.triangleCount,
      voxels
    };

    const transfers: Transferable[] = [
      mesh.positions.buffer,
      mesh.normals.buffer,
      mesh.uvs.buffer,
      mesh.texLayers.buffer,
      mesh.colors.buffer,
      mesh.indices.buffer,
      voxels.buffer
    ];

    workerScope.postMessage(response, transfers);
    return;
  }

  const mesh = greedyMeshChunk(req.paddedVoxels);
  const response: MeshWorkerResponse = {
    jobId: req.jobId,
    chunkX: req.chunkX,
    chunkZ: req.chunkZ,
    positions: mesh.positions,
    normals: mesh.normals,
    uvs: mesh.uvs,
    texLayers: mesh.texLayers,
    colors: mesh.colors,
    indices: mesh.indices,
    vertexCount: mesh.vertexCount,
    triangleCount: mesh.triangleCount
  };

  const transfers: Transferable[] = [
    mesh.positions.buffer,
    mesh.normals.buffer,
    mesh.uvs.buffer,
    mesh.texLayers.buffer,
    mesh.colors.buffer,
    mesh.indices.buffer
  ];

  workerScope.postMessage(response, transfers);
};
