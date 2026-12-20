import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCity } from '../js/citygen.js';
import { onRoad, line, CANAL, BRIDGES } from '../js/city.js';
import { findRoute, snapToRoad, roadGraph, nearestOnRoute, Gps, ARRIVE } from '../js/gps.js';

const city = generateCity();

// A tiny road map: a square of four roads, and a separate road off on its own.
function toyCity() {
  const nodes = [
    { id: 0, x: 0, z: 0 }, { id: 1, x: 100, z: 0 }, { id: 2, x: 100, z: 100 }, { id: 3, x: 0, z: 100 },
    { id: 4, x: 500, z: 0 }, { id: 5, x: 600, z: 0 },
  ];
  const segments = [
    { id: 0, a: 0, b: 1, axis: 'x' }, { id: 1, a: 1, b: 2, axis: 'z' },
    { id: 2, a: 3, b: 2, axis: 'x' }, { id: 3, a: 0, b: 3, axis: 'z' },
    { id: 4, a: 4, b: 5, axis: 'x' },
  ];
  return { nodes, segments };
}

test('a route is found between two far apart points', () => {
  const from = { x: line(1) + 2, z: line(1) + 40 }, to = { x: line(6) - 3, z: line(8) + 55 };
  const r = findRoute(city, from, to);
  assert.ok(r, 'no route');
  const P = r.points;
  assert.deepEqual(P[0], from);
  assert.deepEqual(P[P.length - 1], to);
  const crow = Math.hypot(to.x - from.x, to.z - from.z);
  assert.ok(r.length >= crow - 1e-6, 'shorter than a straight line');
  // on a grid the shortest way is (about) the Manhattan distance, give or take merged blocks
  assert.ok(r.length < Math.abs(to.x - from.x) + Math.abs(to.z - from.z) + 250, `a long way round: ${r.length.toFixed(0)} m`);
});

test('a route follows connected roads, and crosses the canal on a bridge', () => {
  const from = { x: line(2), z: line(2) + 30 }, to = { x: line(9), z: line(2) + 50 };
  const r = findRoute(city, from, to);
  assert.ok(r);
  const P = r.points;
  // between the two ends, every corner is a junction and every leg runs along a road
  const inner = P.slice(1, -1);
  for (let k = 0; k + 1 < inner.length; k++) {
    const A = inner[k], B = inner[k + 1];
    assert.ok(A.x === B.x || A.z === B.z, 'roads run straight along the grid');
    for (let t = 0.05; t < 1; t += 0.1) {
      const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
      assert.ok(onRoad(city, x, z), `leg ${k} leaves the road at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
  }
  for (const q of inner.slice(1, -1)) assert.ok(city.nodes.some((n) => n.x === q.x && n.z === q.z), 'a corner that is not a junction');
  // it crosses the Cut, so it must use one of the bridges
  const mid = (CANAL.x0 + CANAL.x1) / 2;
  let crossed = false;
  for (let k = 0; k + 1 < P.length; k++) {
    const A = P[k], B = P[k + 1];
    if ((A.x - mid) * (B.x - mid) < 0) {
      crossed = true;
      assert.ok(A.z === B.z && BRIDGES.some((j) => line(j) === A.z), 'crossed the canal off a bridge');
    }
  }
  assert.ok(crossed);
});

test('the shortest way is taken: round a square the short side wins', () => {
  const c = toyCity();
  // from part way along the top road to part way along the left one: via corner 0
  const r = findRoute(c, { x: 20, z: 0 }, { x: 0, z: 30 });
  assert.deepEqual(r.points, [{ x: 20, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 30 }]);
  assert.equal(r.length, 50);
  // along one road: straight there
  const s = findRoute(c, { x: 10, z: 4 }, { x: 90, z: -3 });
  assert.deepEqual(s.points, [{ x: 10, z: 4 }, { x: 10, z: 0 }, { x: 90, z: 0 }, { x: 90, z: -3 }]);
});

test('no route by road gives null, and a city with no roads does too', () => {
  const c = toyCity();
  assert.equal(findRoute(c, { x: 50, z: 0 }, { x: 550, z: 0 }), null);
  assert.equal(findRoute({ nodes: [], segments: [] }, { x: 0, z: 0 }, { x: 10, z: 10 }), null);
  assert.equal(snapToRoad({ nodes: [], segments: [] }, 0, 0), null);
  // the graph has both directions of every road
  assert.equal(roadGraph(c).get(4).length, 1);
  assert.equal(roadGraph(c).get(0).length, 2);
});

test('nearest point on a route', () => {
  const pts = [{ x: 0, z: 0 }, { x: 100, z: 0 }, { x: 100, z: 100 }];
  const q = nearestOnRoute(pts, 104, 60);
  assert.equal(q.i, 1);
  assert.equal(q.x, 100);
  assert.equal(q.z, 60);
  assert.equal(q.d, 4);
});

test('the GPS reroutes when you stray, and clears the waypoint when you arrive', () => {
  const gps = new Gps(city);
  const start = { x: line(1), z: line(1) + 50 };
  const goal = { x: line(4), z: line(5) + 40 };
  gps.set(goal.x, goal.z, start);
  assert.ok(gps.route);
  const first = gps.route;
  // a little way along: no new search, and the line ahead starts where you are
  gps.update(0.5, { x: start.x, z: start.z + 10 });
  assert.equal(gps.route, first);
  assert.equal(gps.ahead[0].z, start.z + 10);
  // far off the route: searched again once the wait is over, not before
  const off = { x: line(8) + 40, z: line(1) + 50 };
  gps.wait = 1;
  gps.update(0.5, off);
  assert.equal(gps.route, first);
  gps.update(0.6, off);
  assert.notEqual(gps.route, first);
  assert.deepEqual(gps.route.points[0], off);
  // clicking on the waypoint clears it, elsewhere moves it
  assert.equal(gps.toggleAt(goal.x + 3, goal.z, start), false);
  assert.equal(gps.waypoint, null);
  assert.equal(gps.toggleAt(goal.x, goal.z, start), true);
  assert.equal(gps.update(0.1, { x: goal.x + ARRIVE - 1, z: goal.z }), 'arrived');
  assert.equal(gps.waypoint, null);
  assert.equal(gps.route, null);
});
