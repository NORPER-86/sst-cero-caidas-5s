import { describe, expect, it } from 'vitest';
import { FloorLayerStore } from '../../src/core/floor-layers';
import { evaluateSurfaceTraction } from '../../src/core/physics/traction';
import {
  applyPlayerFall,
  applyScoreDelta,
  createInitialVitals,
  getInjuryForIncident
} from '../../src/core/player/vitals';
import { MAX_REPLAY_FRAMES, ReplayCircularBuffer } from '../../src/core/replay/replay-buffer';
import { applySstToolOnFloor } from '../../src/core/tools/tool-belt';

describe('SST Tools, Traction, Vitals and Replay', () => {
  it('penalizes mopping oil and rewards spill kit on source leak', () => {
    const store = new FloorLayerStore();
    store.set({
      id: 'oil-1',
      wx: 5,
      wy: 10,
      wz: 4,
      kind: 'oil_spill',
      inspected: false,
      controlled: false,
      sourceControlled: false,
      hasWetSign: false,
      zone: 'bodega'
    });

    const wrong = applySstToolOnFloor('mop', store, 5, 10, 4, 'bodega');
    expect(wrong.pointsDelta).toBeLessThan(0);

    const right = applySstToolOnFloor('spill_kit', store, 5, 10, 4, 'bodega');
    expect(right.pointsDelta).toBe(120);
    expect(right.controlLevel).toBe('root_cause');
    expect(store.getAt(5, 10, 4)?.kind).toBe('drip_tray');
  });

  it('triggers slip evaluation on oil spill when sprinting', () => {
    const store = new FloorLayerStore();
    store.set({
      id: 'oil-1',
      wx: 5,
      wy: 10,
      wz: 4,
      kind: 'oil_spill',
      inspected: false,
      controlled: false,
      sourceControlled: true,
      hasWetSign: false,
      zone: 'bodega'
    });

    const res = evaluateSurfaceTraction({
      entry: store.getAt(5, 10, 4),
      horizontalSpeed: 6,
      isSprinting: true,
      isCarryingBox: false,
      isUsingRadioWhileWalking: false,
      isDarkZone: false,
      roll: 0.1
    });
    expect(res.incidentType).toBe('slip');
    expect(res.warningTriggered).toBe(true);
  });

  it('never drops health below zero and ends turn on fatal fall', () => {
    const vitals = createInitialVitals();
    applyScoreDelta(vitals, 100);
    expect(vitals.score).toBe(100);

    const severe = getInjuryForIncident('slip', true); // -45
    applyPlayerFall(vitals, severe);
    applyPlayerFall(vitals, severe);
    const third = applyPlayerFall(vitals, severe);

    expect(third.newHealth).toBe(0);
    expect(third.gameOver).toBe(true);
    expect(vitals.terminatedByAccident).toBe(true);
  });

  it('caps replay circular buffer at 480 frames', () => {
    const buf = new ReplayCircularBuffer();
    for (let i = 0; i < 600; i++) {
      buf.push({ t: i, x: i, y: 11, z: 0, yaw: 0, pitch: 0 });
    }
    expect(buf.getFrames()).toHaveLength(MAX_REPLAY_FRAMES);
    expect(buf.getFrames()[0]?.t).toBe(120);
  });
});
