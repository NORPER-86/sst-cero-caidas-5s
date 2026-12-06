import * as THREE from 'three';
import { BlockId, TEXTURE_LAYER_COUNT, TextureLayer } from '../core/blocks';
import { Mulberry32 } from '../core/rng';

const TEX_SIZE = 16;
const BYTES_PER_PIXEL = 4;
const LAYER_BYTE_SIZE = TEX_SIZE * TEX_SIZE * BYTES_PER_PIXEL;

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function setPixel(
  data: Uint8Array,
  layer: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 255
): void {
  const offset = layer * LAYER_BYTE_SIZE + (y * TEX_SIZE + x) * BYTES_PER_PIXEL;
  data[offset] = clampByte(r);
  data[offset + 1] = clampByte(g);
  data[offset + 2] = clampByte(b);
  data[offset + 3] = clampByte(a);
}

/**
 * Generates deterministic 16x16x25 pixel-art RGBA textures packed into a single DataArrayTexture.
 * Uses NearestFilter + RepeatWrapping for crisp greedy-meshed tiling with zero UV bleeding.
 */
export function createVoxelTextureArray(seed = 777): THREE.DataArrayTexture {
  const data = new Uint8Array(LAYER_BYTE_SIZE * TEXTURE_LAYER_COUNT);
  const rng = new Mulberry32(seed);

  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      // 0: Bedrock
      {
        const n = rng.next();
        const base = n < 0.25 ? 28 : n < 0.65 ? 46 : 68;
        setPixel(data, TextureLayer.Bedrock, x, y, base, base, base + 4);
      }

      // 1: Stone
      {
        const strata = (y + (x >> 2)) % 4 === 0 ? -7 : 0;
        const jitter = (rng.next() - 0.5) * 20;
        const v = 128 + strata + jitter;
        setPixel(data, TextureLayer.Stone, x, y, v - 2, v, v + 5);
      }

      // 2: Dirt
      {
        const pebble = rng.next() < 0.14 ? -18 : (rng.next() - 0.5) * 18;
        setPixel(data, TextureLayer.Dirt, x, y, 126 + pebble, 88 + pebble * 0.7, 56 + pebble * 0.5);
      }

      // 3: GrassTop
      {
        const blade = (rng.next() - 0.5) * 26;
        setPixel(data, TextureLayer.GrassTop, x, y, 78 + blade * 0.6, 154 + blade, 62 + blade * 0.5);
      }

      // 4: GrassSide
      {
        const edgeHeight = 12 + ((x * 7 + 3) % 3);
        if (y >= edgeHeight) {
          const blade = (rng.next() - 0.5) * 24;
          setPixel(data, TextureLayer.GrassSide, x, y, 76 + blade * 0.6, 152 + blade, 60 + blade * 0.5);
        } else {
          const pebble = rng.next() < 0.14 ? -16 : (rng.next() - 0.5) * 18;
          setPixel(data, TextureLayer.GrassSide, x, y, 124 + pebble, 86 + pebble * 0.7, 54 + pebble * 0.5);
        }
      }

      // 5: Sand
      {
        const ripple = (y + (x >> 1)) % 3 === 0 ? 5 : -3;
        const grain = (rng.next() - 0.5) * 16 + ripple;
        setPixel(data, TextureLayer.Sand, x, y, 220 + grain, 204 + grain * 0.9, 150 + grain * 0.7);
      }

      // 6: WoodBark
      {
        const groove = x % 3 === 0 ? -18 : x % 3 === 1 ? 8 : 0;
        const grain = (rng.next() - 0.5) * 12 + groove;
        setPixel(data, TextureLayer.WoodBark, x, y, 102 + grain, 70 + grain * 0.7, 44 + grain * 0.5);
      }

      // 7: WoodTop
      {
        const dx = x - 7.5;
        const dy = y - 7.5;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist >= 6.8) {
          const g = (rng.next() - 0.5) * 12;
          setPixel(data, TextureLayer.WoodTop, x, y, 96 + g, 66 + g * 0.7, 42 + g * 0.5);
        } else {
          const ring = Math.floor(dist) % 2 === 0 ? 12 : -8;
          const g = (rng.next() - 0.5) * 10 + ring;
          setPixel(data, TextureLayer.WoodTop, x, y, 178 + g, 140 + g * 0.85, 92 + g * 0.6);
        }
      }

      // 8: Leaves
      {
        const darkSpot = rng.next() < 0.25 ? -26 : (rng.next() - 0.5) * 22;
        setPixel(data, TextureLayer.Leaves, x, y, 52 + darkSpot * 0.5, 118 + darkSpot, 44 + darkSpot * 0.4);
      }

      // 9: Concrete (industrial polished grey with subtle expansion seam)
      {
        const seam = x === 0 || y === 0 ? -14 : 0;
        const speck = (rng.next() - 0.5) * 8;
        const v = 164 + seam + speck;
        setPixel(data, TextureLayer.Concrete, x, y, v, v + 2, v + 6);
      }

      // 10: TileFloor (clean light office tile with grout border)
      {
        const grout = x === 0 || y === 0 || x === 8 || y === 8 ? -24 : 0;
        const sheen = (rng.next() - 0.5) * 6;
        const v = 224 + grout + sheen;
        setPixel(data, TextureLayer.TileFloor, x, y, v - 4, v, v + 8);
      }

      // 11: WallBlock (clean light industrial wall with wainscot stripe)
      {
        const stripe = y < 4 ? -30 : y === 4 ? -45 : 0;
        const g = (rng.next() - 0.5) * 6;
        setPixel(data, TextureLayer.WallBlock, x, y, 212 + stripe + g, 218 + stripe + g, 224 + stripe + g);
      }

      // 12: Glass (translucent sky-tinted frame)
      {
        const frame = x === 0 || x === 15 || y === 0 || y === 15;
        if (frame) {
          setPixel(data, TextureLayer.Glass, x, y, 90, 105, 120, 255);
        } else {
          const glint = (x + y) % 7 === 0 ? 30 : 0;
          setPixel(data, TextureLayer.Glass, x, y, 165 + glint, 215 + glint, 240, 180);
        }
      }

      // 13: CardboardBox (kraft brown with tape stripe)
      {
        const tape = x >= 6 && x <= 9;
        if (tape) {
          setPixel(data, TextureLayer.CardboardBox, x, y, 226, 206, 152);
        } else {
          const border = x === 0 || x === 15 || y === 0 || y === 15 ? -20 : 0;
          const g = (rng.next() - 0.5) * 10;
          setPixel(data, TextureLayer.CardboardBox, x, y, 178 + border + g, 134 + border + g, 84 + border + g);
        }
      }

      // 14: Shelf (steel blue-grey rack with yellow safety edge)
      {
        const yellowEdge = y === 7 || y === 15;
        if (yellowEdge) {
          setPixel(data, TextureLayer.Shelf, x, y, 236, 188, 32);
        } else if (x <= 1 || x >= 14) {
          setPixel(data, TextureLayer.Shelf, x, y, 58, 78, 108);
        } else {
          setPixel(data, TextureLayer.Shelf, x, y, 96, 114, 136);
        }
      }

      // 15: LuminaireOn (bright warm-white LED panel)
      {
        const rim = x === 0 || x === 15 || y === 0 || y === 15;
        if (rim) {
          setPixel(data, TextureLayer.LuminaireOn, x, y, 110, 118, 128);
        } else {
          setPixel(data, TextureLayer.LuminaireOn, x, y, 255, 250, 225);
        }
      }

      // 16: LuminaireOff (dark burnt-out panel)
      {
        const rim = x === 0 || x === 15 || y === 0 || y === 15;
        setPixel(data, TextureLayer.LuminaireOff, x, y, rim ? 50 : 72, rim ? 52 : 76, rim ? 58 : 84);
      }

      // 17: HazardCrate (broken splintered wood pallet with red warning)
      {
        const diag = (x + y) % 5 === 0;
        if (diag) {
          setPixel(data, TextureLayer.HazardCrate, x, y, 210, 62, 50);
        } else {
          const plank = y % 4 === 0 ? -24 : 0;
          setPixel(data, TextureLayer.HazardCrate, x, y, 152 + plank, 108 + plank, 64 + plank);
        }
      }

      // 18..21: Recycling Bins (White, Black, Green, Red)
      const binRim = y >= 13 || x === 0 || x === 15;
      const binShade = binRim ? -25 : (rng.next() - 0.5) * 8;
      setPixel(data, TextureLayer.BinWhite, x, y, 238 + binShade, 240 + binShade, 244 + binShade);
      setPixel(data, TextureLayer.BinBlack, x, y, 48 + binShade, 50 + binShade, 54 + binShade);
      setPixel(data, TextureLayer.BinGreen, x, y, 46 + binShade, 168 + binShade, 78 + binShade);
      setPixel(data, TextureLayer.BinRed, x, y, 208 + binShade, 44 + binShade, 44 + binShade);

      // 22: EmergencyExit (green sign with white running figure motif)
      {
        const border = x === 0 || x === 15 || y === 0 || y === 15;
        const icon = x >= 6 && x <= 9 && y >= 4 && y <= 11;
        if (border) {
          setPixel(data, TextureLayer.EmergencyExit, x, y, 24, 108, 52);
        } else if (icon) {
          setPixel(data, TextureLayer.EmergencyExit, x, y, 246, 252, 248);
        } else {
          setPixel(data, TextureLayer.EmergencyExit, x, y, 32, 166, 82);
        }
      }

      // 23: Extinguisher (red cabinet with white cross/badge)
      {
        const badge = x >= 5 && x <= 10 && y >= 5 && y <= 11;
        if (badge) {
          setPixel(data, TextureLayer.Extinguisher, x, y, 245, 245, 245);
        } else {
          setPixel(data, TextureLayer.Extinguisher, x, y, 204, 38, 38);
        }
      }

      // 24: ToolBoard (pegboard with dark tool silhouettes)
      {
        const peg = x % 3 === 1 && y % 3 === 1;
        const toolSilhouette = (x >= 4 && x <= 6 && y >= 3 && y <= 12) || (x >= 10 && x <= 12 && y >= 5 && y <= 12);
        if (toolSilhouette) {
          setPixel(data, TextureLayer.ToolBoard, x, y, 42, 48, 58);
        } else {
          setPixel(data, TextureLayer.ToolBoard, x, y, peg ? 140 : 196, peg ? 146 : 204, peg ? 154 : 212);
        }
      }
    }
  }

  const texture = new THREE.DataArrayTexture(data, TEX_SIZE, TEX_SIZE, TEXTURE_LAYER_COUNT);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return texture;
}

export const BLOCK_PREVIEW_COLORS: Record<number, string> = {
  [BlockId.Grass]: '#4e9a3e',
  [BlockId.Dirt]: '#7e5838',
  [BlockId.Stone]: '#808287',
  [BlockId.Sand]: '#dcca96',
  [BlockId.Wood]: '#66462c',
  [BlockId.Leaves]: '#34762c',
  [BlockId.Bedrock]: '#2e2e32',
  [BlockId.Concrete]: '#a4a6aa',
  [BlockId.TileFloor]: '#dce0e8',
  [BlockId.WallBlock]: '#d4dae0',
  [BlockId.Glass]: '#a5d7f0',
  [BlockId.CardboardBox]: '#b28654',
  [BlockId.Shelf]: '#3a4e6c',
  [BlockId.LuminaireOn]: '#fffac8',
  [BlockId.LuminaireOff]: '#484c54',
  [BlockId.HazardCrate]: '#986c40',
  [BlockId.BinWhite]: '#eef0f4',
  [BlockId.BinBlack]: '#303236',
  [BlockId.BinGreen]: '#2ea84e',
  [BlockId.BinRed]: '#d02c2c',
  [BlockId.EmergencyExit]: '#20a652',
  [BlockId.Extinguisher]: '#cc2626',
  [BlockId.ToolBoard]: '#c4ccd4'
};
