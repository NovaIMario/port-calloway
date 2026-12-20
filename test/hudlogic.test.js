import test from 'node:test';
import assert from 'node:assert/strict';
import { subtitleSeconds, SubtitleFilter, placeLabels, overlapArea, pickObjectiveTarget } from '../js/hudlogic.js';

test('subtitles stay longer when they are longer, and never shorter than asked', () => {
  assert.ok(subtitleSeconds('Hi') >= 2.2);
  assert.ok(subtitleSeconds('x'.repeat(120)) > subtitleSeconds('x'.repeat(20)));
  assert.equal(subtitleSeconds('Hi', 4.5), 4.5);
  assert.ok(subtitleSeconds('x'.repeat(5000)) <= 10);
});

test('the same line is not repeated within the cooldown', () => {
  const f = new SubtitleFilter(30);
  assert.ok(f.allow('Bea', 'Come straight to the shop in Old Town.'));
  assert.ok(!f.allow('Bea', 'Come straight to the shop in Old Town.'));
  assert.ok(f.allow('Mo', 'Come straight to the shop in Old Town.'));
  f.tick(31);
  assert.ok(f.allow('Bea', 'Come straight to the shop in Old Town.'));
});

test('labels that would sit on each other are moved apart', () => {
  const a = { text: 'A', x: 100, y: 100, w: 60, h: 14, prio: 1 };
  const b = { text: 'B', x: 105, y: 102, w: 60, h: 14, prio: 0 };
  const out = placeLabels([b, a]);
  assert.equal(out.length, 2);
  assert.equal(out[0].item, a); // higher priority first, in its own spot
  assert.equal(out[0].x, 100);
  const r = (o) => ({ x: o.x - o.item.w / 2, y: o.y - o.item.h, w: o.item.w, h: o.item.h });
  assert.equal(overlapArea(r(out[0]), r(out[1])), 0);
});

test('a label with nowhere to go is skipped, and obstacles are avoided', () => {
  const big = { text: 'X', x: 55, y: 22, w: 100, h: 20, prio: 5 };
  const small = { text: 'Y', x: 55, y: 22, w: 100, h: 20, prio: 1 };
  const boxed = placeLabels([big, small], { bounds: { x: 0, y: 0, w: 110, h: 26 } });
  assert.deepEqual(boxed.map((o) => o.item.text), ['X']);
  const obs = [{ x: 40, y: 36, w: 20, h: 20 }];
  const [l] = placeLabels([{ text: 'Z', x: 50, y: 50, w: 30, h: 10, prio: 1 }], { obstacles: obs });
  assert.equal(overlapArea({ x: l.x - 15, y: l.y - 10, w: 30, h: 10 }, obs[0]), 0);
});

test('objective route: nearest real marker, none when a waypoint is set', () => {
  const marks = [
    { x: 500, z: 0, kind: 'mission' }, { x: 10, z: 10, kind: 'mission', faint: true },
    { x: 40, z: 0, kind: 'target', small: true }, { x: 100, z: 0, kind: 'target', vehicle: true },
  ];
  assert.deepEqual(pickObjectiveTarget(marks, { x: 0, z: 0 }), { x: 100, z: 0, vehicle: true });
  assert.equal(pickObjectiveTarget(marks, { x: 0, z: 0 }, true), null);
  assert.equal(pickObjectiveTarget([], { x: 0, z: 0 }), null);
  assert.equal(pickObjectiveTarget([{ x: NaN, z: 0 }], { x: 0, z: 0 }), null);
});
