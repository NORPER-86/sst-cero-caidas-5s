import * as THREE from 'three';
import { TEXTURE_LAYER_COUNT, TextureLayer } from '../core/blocks';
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
 * Generates deterministic 16x16x9 pixel-art RGBA textures packed into a single DataArrayTexture.
 * Uses NearestFilter + RepeatWrapping for crisp greedy-meshed tiling with zero UV bleeding.
 */
export function createVoxelTextureArray(seed = 777): THREE.DataArrayTexture {
  const data = new Uint8Array(LAYER_BYTE_SIZE * TEXTURE_LAYER_COUNT);
  const rng = new Mulberry32(seed);

  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      // 0: Bedrock (dark high-contrast fractured stone)
      {
        const n = rng.next();
        const base = n < 0.25 ? 28 : n < 0.65 ? 46 : 68;
        setPixel(data, TextureLayer.Bedrock, x, y, base, base, base + 4);
      }

      // 1: Stone (cool mineral grey with subtle horizontal strata)
      {
        const strata = ((y + (x >> 2)) % 4 === 0 ? -7 : 0);
        const jitter = (rng.next() - 0.5) * 20;
        const v = 128 + strata + jitter;
        setPixel(data, TextureLayer.Stone, x, y, v - 2, v, v + 5);
      }

      // 2: Dirt (warm earthy brown with pebble speckles)
      {
        const pebble = rng.next() < 0.14 ? -18 : (rng.next() - 0.5) * 18;
        setPixel(data, TextureLayer.Dirt, x, y, 126 + pebble, 88 + pebble * 0.7, 56 + pebble * 0.5);
      }

      // 3: GrassTop (lush varied green)
      {
        const blade = (rng.next() - 0.5) * 26;
        setPixel(data, TextureLayer.GrassTop, x, y, 78 + blade * 0.6, 154 + blade, 62 + blade * 0.5);
      }

      // 4: GrassSide (y=0 is bottom v=0, y=15 is top v=1 in DataArrayTexture)
      {
        const edgeHeight = 12 + ((x * 7 + 3) % 3); // 12..14
        if (y >= edgeHeight) {
          const blade = (rng.next() - 0.5) * 24;
          setPixel(data, TextureLayer.GrassSide, x, y, 76 + blade * 0.6, 152 + blade, 60 + blade * 0.5);
        } else {
          const pebble = rng.next() < 0.14 ? -16 : (rng.next() - 0.5) * 18;
          setPixel(data, TextureLayer.GrassSide, x, y, 124 + pebble, 86 + pebble * 0.7, 54 + pebble * 0.5);
        }
      }

      // 5: Sand (warm golden sand with fine grain)
      {
        const ripple = ((y + (x >> 1)) % 3 === 0 ? 5 : -3);
        const grain = (rng.next() - 0.5) * 16 + ripple;
        setPixel(data, TextureLayer.Sand, x, y, 220 + grain, 204 + grain * 0.9, 150 + grain * 0.7);
      }

      // 6: WoodBark (vertical bark grooves)
      {
        const groove = x % 3 === 0 ? -18 : x % 3 === 1 ? 8 : 0;
        const grain = (rng.next() - 0.5) * 12 + groove;
        setPixel(data, TextureLayer.WoodBark, x, y, 102 + grain, 70 + grain * 0.7, 44 + grain * 0.5);
      }

      // 7: WoodTop (concentric tree rings + outer bark rim)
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

      // 8: Leaves (deep foliage cluster pattern)
      {
        const darkSpot = rng.next() < 0.25 ? -26 : (rng.next() - 0.5) * 22;
        setPixel(data, TextureLayer.Leaves, x, y, 52 + darkSpot * 0.5, 118 + darkSpot, 44 + darkSpot * 0.4);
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
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates an inline CSS-friendly hex color preview for a given block ID (used by HUD hotbar).
 */
export const BLOCK_PREVIEW_COLORS: Record<number, string> = {
  1: '#3a3a40',
  2: '#82858c',
  3: '#7e5838',
  4: '#529a3e',
  5: '#dccc96',
  6: '#66462c',
  7: '#34762c'
};
