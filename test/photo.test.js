import test from 'node:test';
import assert from 'node:assert/strict';
import { FILTERS, FILTER_ORDER, lookFor, photoName, limitCamera, clampFov, MAX_RANGE, FOV_MIN, FOV_MAX } from '../js/photo.js';

test('every filter gives a look with a vignette and sane uniform values', () => {
  assert.deepEqual(FILTER_ORDER, ['none', 'warm', 'cool', 'noir', 'vivid', 'sunset']);
  for (const name of FILTER_ORDER) {
    const l = lookFor(name, 0.4);
    assert.equal(l.vignette, 0.4);
    for (const k of ['warm', 'cool', 'monoTint']) if (l[k]) assert.equal(l[k].length, 3);
    if ('sat' in l) assert.ok(l.sat > 0 && l.sat < 3);
  }
  assert.deepEqual(lookFor('none', 0.1), { vignette: 0.1 }); // None leaves the game's own look
  assert.equal(lookFor('noir').mono, 1);
  assert.ok(FILTERS.vivid.look.sat > FILTERS.cool.look.sat);
});

test('vignette is clamped and bad input falls back; unknown filters mean none', () => {
  assert.equal(lookFor('warm', 5).vignette, 1);
  assert.equal(lookFor('warm', -1).vignette, 0);
  assert.equal(lookFor('warm', NaN).vignette, 0.25);
  assert.deepEqual(lookFor('nope', 0.3), { vignette: 0.3 });
});

test('photo file names are port-calloway-YYYYMMDD-HHMMSS.png in local time', () => {
  assert.equal(photoName(new Date(2026, 0, 5, 7, 8, 9)), 'port-calloway-20260105-070809.png');
  assert.match(photoName(), /^port-calloway-\d{8}-\d{6}\.png$/);
});

test('the photo camera stays within range of the player and above the ground', () => {
  const c = { x: 100, z: 50 };
  const far = limitCamera({ x: 300, y: 5, z: 50 }, c);
  assert.ok(Math.abs(Math.hypot(far.x - c.x, far.z - c.z) - MAX_RANGE) < 1e-9);
  const near = limitCamera({ x: 105, y: -3, z: 52 }, c);
  assert.deepEqual([near.x, near.z], [105, 52]);
  assert.ok(near.y > 0);
  assert.ok(limitCamera({ x: 100, y: 500, z: 50 }, c).y <= 60);
});

test('the field of view is clamped', () => {
  assert.equal(clampFov(5), FOV_MIN);
  assert.equal(clampFov(170), FOV_MAX);
  assert.equal(clampFov(60), 60);
});
