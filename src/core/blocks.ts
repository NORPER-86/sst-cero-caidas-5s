export const BlockId = {
  Air: 0,
  Bedrock: 1,
  Stone: 2,
  Dirt: 3,
  Grass: 4,
  Sand: 5,
  Wood: 6,
  Leaves: 7
} as const;

export type BlockId = (typeof BlockId)[keyof typeof BlockId];

export const TextureLayer = {
  Bedrock: 0,
  Stone: 1,
  Dirt: 2,
  GrassTop: 3,
  GrassSide: 4,
  Sand: 5,
  WoodBark: 6,
  WoodTop: 7,
  Leaves: 8
} as const;

export type TextureLayer = (typeof TextureLayer)[keyof typeof TextureLayer];

export const TEXTURE_LAYER_COUNT = 9;
export const BLOCK_COUNT = 8;

export interface BlockMeta {
  readonly id: BlockId;
  readonly name: string;
  readonly isSolid: boolean;
  readonly isOpaque: boolean;
  readonly isDestructible: boolean;
  readonly topLayer: TextureLayer;
  readonly sideLayer: TextureLayer;
  readonly bottomLayer: TextureLayer;
}

const AIR_META: BlockMeta = Object.freeze({
  id: BlockId.Air,
  name: 'Air',
  isSolid: false,
  isOpaque: false,
  isDestructible: false,
  topLayer: TextureLayer.Stone,
  sideLayer: TextureLayer.Stone,
  bottomLayer: TextureLayer.Stone
});

export const BLOCK_REGISTRY: readonly BlockMeta[] = Object.freeze([
  AIR_META,
  Object.freeze({
    id: BlockId.Bedrock,
    name: 'Bedrock',
    isSolid: true,
    isOpaque: true,
    isDestructible: false,
    topLayer: TextureLayer.Bedrock,
    sideLayer: TextureLayer.Bedrock,
    bottomLayer: TextureLayer.Bedrock
  }),
  Object.freeze({
    id: BlockId.Stone,
    name: 'Stone',
    isSolid: true,
    isOpaque: true,
    isDestructible: true,
    topLayer: TextureLayer.Stone,
    sideLayer: TextureLayer.Stone,
    bottomLayer: TextureLayer.Stone
  }),
  Object.freeze({
    id: BlockId.Dirt,
    name: 'Dirt',
    isSolid: true,
    isOpaque: true,
    isDestructible: true,
    topLayer: TextureLayer.Dirt,
    sideLayer: TextureLayer.Dirt,
    bottomLayer: TextureLayer.Dirt
  }),
  Object.freeze({
    id: BlockId.Grass,
    name: 'Grass',
    isSolid: true,
    isOpaque: true,
    isDestructible: true,
    topLayer: TextureLayer.GrassTop,
    sideLayer: TextureLayer.GrassSide,
    bottomLayer: TextureLayer.Dirt
  }),
  Object.freeze({
    id: BlockId.Sand,
    name: 'Sand',
    isSolid: true,
    isOpaque: true,
    isDestructible: true,
    topLayer: TextureLayer.Sand,
    sideLayer: TextureLayer.Sand,
    bottomLayer: TextureLayer.Sand
  }),
  Object.freeze({
    id: BlockId.Wood,
    name: 'Wood',
    isSolid: true,
    isOpaque: true,
    isDestructible: true,
    topLayer: TextureLayer.WoodTop,
    sideLayer: TextureLayer.WoodBark,
    bottomLayer: TextureLayer.WoodTop
  }),
  Object.freeze({
    id: BlockId.Leaves,
    name: 'Leaves',
    isSolid: true,
    isOpaque: true,
    isDestructible: true,
    topLayer: TextureLayer.Leaves,
    sideLayer: TextureLayer.Leaves,
    bottomLayer: TextureLayer.Leaves
  })
]);

export const HOTBAR_BLOCK_IDS: readonly BlockId[] = Object.freeze([
  BlockId.Grass,
  BlockId.Dirt,
  BlockId.Stone,
  BlockId.Sand,
  BlockId.Wood,
  BlockId.Leaves,
  BlockId.Bedrock
]);

export function getBlockMeta(id: number): BlockMeta {
  if (!Number.isInteger(id) || id < 0 || id >= BLOCK_REGISTRY.length) {
    return AIR_META;
  }
  return BLOCK_REGISTRY[id] ?? AIR_META;
}

export function isBlockSolid(id: number): boolean {
  return getBlockMeta(id).isSolid;
}

export function isBlockOpaque(id: number): boolean {
  return getBlockMeta(id).isOpaque;
}

export function isBlockDestructible(id: number): boolean {
  return getBlockMeta(id).isDestructible;
}

export function getBlockFaceLayer(id: number, normalY: number): TextureLayer {
  const meta = getBlockMeta(id);
  if (normalY > 0) {
    return meta.topLayer;
  }
  if (normalY < 0) {
    return meta.bottomLayer;
  }
  return meta.sideLayer;
}
