export const BlockId = {
  Air: 0,
  Bedrock: 1,
  Stone: 2,
  Dirt: 3,
  Grass: 4,
  Sand: 5,
  Wood: 6,
  Leaves: 7,
  Concrete: 8,
  TileFloor: 9,
  WallBlock: 10,
  Glass: 11,
  CardboardBox: 12,
  Shelf: 13,
  LuminaireOn: 14,
  LuminaireOff: 15,
  HazardCrate: 16,
  BinWhite: 17,
  BinBlack: 18,
  BinGreen: 19,
  BinRed: 20,
  EmergencyExit: 21,
  Extinguisher: 22,
  ToolBoard: 23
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
  Leaves: 8,
  Concrete: 9,
  TileFloor: 10,
  WallBlock: 11,
  Glass: 12,
  CardboardBox: 13,
  Shelf: 14,
  LuminaireOn: 15,
  LuminaireOff: 16,
  HazardCrate: 17,
  BinWhite: 18,
  BinBlack: 19,
  BinGreen: 20,
  BinRed: 21,
  EmergencyExit: 22,
  Extinguisher: 23,
  ToolBoard: 24
} as const;

export type TextureLayer = (typeof TextureLayer)[keyof typeof TextureLayer];

export const TEXTURE_LAYER_COUNT = 25;
export const BLOCK_COUNT = 24;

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

function solidBlock(
  id: BlockId,
  name: string,
  layer: TextureLayer,
  isDestructible = true,
  isOpaque = true
): BlockMeta {
  return Object.freeze({
    id,
    name,
    isSolid: true,
    isOpaque,
    isDestructible,
    topLayer: layer,
    sideLayer: layer,
    bottomLayer: layer
  });
}

export const BLOCK_REGISTRY: readonly BlockMeta[] = Object.freeze([
  AIR_META,
  solidBlock(BlockId.Bedrock, 'Bedrock', TextureLayer.Bedrock, false),
  solidBlock(BlockId.Stone, 'Stone', TextureLayer.Stone),
  solidBlock(BlockId.Dirt, 'Dirt', TextureLayer.Dirt),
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
  solidBlock(BlockId.Sand, 'Sand', TextureLayer.Sand),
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
  solidBlock(BlockId.Leaves, 'Leaves', TextureLayer.Leaves),
  solidBlock(BlockId.Concrete, 'Concreto Pulido', TextureLayer.Concrete, false),
  solidBlock(BlockId.TileFloor, 'Cerámica Oficina', TextureLayer.TileFloor, false),
  solidBlock(BlockId.WallBlock, 'Pared', TextureLayer.WallBlock, true),
  solidBlock(BlockId.Glass, 'Ventana / Claraboya', TextureLayer.Glass, false, false),
  solidBlock(BlockId.CardboardBox, 'Caja en Pasillo', TextureLayer.CardboardBox, true),
  solidBlock(BlockId.Shelf, 'Estantería', TextureLayer.Shelf, false),
  solidBlock(BlockId.LuminaireOn, 'Luminaria Encendida', TextureLayer.LuminaireOn, false),
  solidBlock(BlockId.LuminaireOff, 'Luminaria Fundida', TextureLayer.LuminaireOff, false),
  solidBlock(BlockId.HazardCrate, 'Estiba Rota', TextureLayer.HazardCrate, true),
  solidBlock(BlockId.BinWhite, 'Caneca Blanca', TextureLayer.BinWhite, false),
  solidBlock(BlockId.BinBlack, 'Caneca Negra', TextureLayer.BinBlack, false),
  solidBlock(BlockId.BinGreen, 'Caneca Verde', TextureLayer.BinGreen, false),
  solidBlock(BlockId.BinRed, 'Residuo Peligroso', TextureLayer.BinRed, false),
  solidBlock(BlockId.EmergencyExit, 'Salida de Emergencia', TextureLayer.EmergencyExit, false),
  solidBlock(BlockId.Extinguisher, 'Extintor', TextureLayer.Extinguisher, false),
  solidBlock(BlockId.ToolBoard, 'Tablero de Herramientas', TextureLayer.ToolBoard, false)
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
