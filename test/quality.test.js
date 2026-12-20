import test from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, LEVELS, pixelRatioFor, normalizeChoice, fpsOf, autoStep, AutoTuner } from '../js/quality.js';

test('presets step down in cost', () => {
  assert.deepEqual(LEVELS, ['low', 'medium', 'high']);
  assert.ok(PRESETS.low.lamps < PRESETS.medium.lamps && PRESETS.medium.lamps < PRESETS.high.lamps);
  assert.ok(PRESETS.low.samples < PRESETS.medium.samples && PRESETS.medium.samples < PRESETS.high.samples);
  assert.ok(PRESETS.low.envEvery > PRESETS.high.envEvery);
  assert.equal(PRESETS.low.shadows, false);
});

test('pixel ratio is capped per level', () => {
  assert.equal(pixelRatioFor('high', 3), 2);
  assert.equal(pixelRatioFor('medium', 3), 1.25);
  assert.equal(pixelRatioFor('medium', 1), 1);
  assert.equal(pixelRatioFor('low', 2), 0.75);
});

test('bad saved choices fall back to auto', () => {
  assert.equal(normalizeChoice('nonsense'), 'auto');
  assert.equal(normalizeChoice(null), 'auto');
  assert.equal(normalizeChoice('low'), 'low');
});

test('fps from frame times', () => {
  assert.equal(fpsOf([]), 0);
  assert.ok(Math.abs(fpsOf([20, 20, 20]) - 50) < 1e-9);
});

test('autoStep: down when slow, up only after enough calm windows', () => {
  assert.equal(autoStep('high', 30, 0), 'down');
  assert.equal(autoStep('low', 30, 0), null);
  assert.equal(autoStep('medium', 60, 0), null);
  assert.equal(autoStep('medium', 60, 7), 'up');
  assert.equal(autoStep('high', 60, 20), null);
  assert.equal(autoStep('medium', 50, 20), null);
});

const feed = (t, ms, seconds) => { let r = null; for (let s = 0; s < seconds * 1000; s += ms) r = t.push(ms) ?? r; return r; };

test('AutoTuner steps down on a slow game, ignores warm-up and hitches', () => {
  const t = new AutoTuner('high');
  assert.equal(feed(t, 40, 1.5), null);       // still warming up
  assert.equal(t.push(5000), null);           // a hitch is ignored
  assert.equal(feed(t, 40, 8), 'medium');     // 25 fps
  assert.equal(feed(t, 40, 8), 'low');
  assert.equal(feed(t, 40, 20), null);        // nowhere lower
});

test('AutoTuner steps up after a long calm and backs off if it flaps', () => {
  const t = new AutoTuner('low');
  assert.equal(feed(t, 16, 2 + 4 * 7), null);
  assert.equal(feed(t, 16, 4), 'medium');
  assert.equal(feed(t, 40, 2 + 4), 'low');     // too slow straight after: the wait doubles
  assert.equal(t.upNeed, 16);
  assert.equal(feed(t, 16, 2 + 4 * 15), null);
  assert.equal(feed(t, 16, 4), 'medium');
});

test('AutoTuner holds steady between 45 and 58 fps', () => {
  const t = new AutoTuner('medium');
  assert.equal(feed(t, 1000 / 52, 120), null);
});
