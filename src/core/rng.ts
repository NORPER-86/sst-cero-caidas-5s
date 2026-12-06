/**
 * Deterministic 32-bit Mulberry32 PRNG.
 * Never uses Math.random() so world generation and procedural textures are 100% reproducible.
 */
export function createMulberry32(seed: number): () => number {
  let state = seed | 0;
  return (): number => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Mulberry32 {
  private state: number;

  constructor(seed: number) {
    this.state = seed | 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  nextInt(min: number, maxExclusive: number): number {
    if (maxExclusive <= min) {
      return min;
    }
    return min + Math.floor(this.next() * (maxExclusive - min));
  }

  nextFloat(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  fork(salt: number): Mulberry32 {
    const mixed = mix32(this.state ^ (salt | 0));
    return new Mulberry32(mixed);
  }
}

export function mix32(value: number): number {
  let h = value | 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function hashCoords2D(seed: number, x: number, z: number): number {
  let h = (seed | 0) ^ Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  return mix32(h);
}

export function hashCoords3D(seed: number, x: number, y: number, z: number): number {
  let h =
    (seed | 0) ^
    Math.imul(x | 0, 374761393) ^
    Math.imul(y | 0, 2147483647) ^
    Math.imul(z | 0, 668265263);
  return mix32(h);
}
