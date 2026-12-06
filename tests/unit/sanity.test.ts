import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION } from '../../src/main';

describe('sanity check', () => {
  it('exposes the expected engine version', () => {
    expect(ENGINE_VERSION).toBe('0.1.0');
  });
});
