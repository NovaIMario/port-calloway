// GPS: a waypoint the player sets on the full map, and the shortest way there along the roads.
// The pathfinding is pure functions over the road network from city.js (nodes joined by straight
// segments), so it runs in Node for the tests. The Gps class keeps the waypoint and its route and
// decides when the route is worth working out again; drawing it is up to the HUD and the renderer.

export const ARRIVE = 15;   // metres from the waypoint that count as there
export const STRAY = 25;    // metres off the route before it is worked out again
export const REROUTE = 2;   // seconds between route searches, at most

// Neighbours of each node: node id -> [{ to, seg, len }]. Built from the segments alone, so a
// bare { nodes, segments } (as in the tests) works as well as the real city.
export function roadGraph(city) {
  const adj = new Map();
  const add = (a, b, s, len) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push({ to: b, seg: s.id, len }); };
  for (const s of city.segments) {
    const A = city.nodes[s.a], B = city.nodes[s.b];
    const len = Math.hypot(B.x - A.x, B.z - A.z);
    add(s.a, s.b, s, len);
    add(s.b, s.a, s, len);
  }
  return adj;
}

// The nearest point on any road centre line: { seg, t, x, z, d } (t runs 0..1 from end a to b).
export function snapToRoad(city, x, z) {
  let best = null;
  for (const s of city.segments) {
    const A = city.nodes[s.a], B = city.nodes[s.b];
    const sx = B.x - A.x, sz = B.z - A.z, l2 = sx * sx + sz * sz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - A.x) * sx + (z - A.z) * sz) / l2)) : 0;
    const px = A.x + sx * t, pz = A.z + sz * t;
    const d = Math.hypot(x - px, z - pz);
    if (!best || d < best.d) best = { seg: s, t, x: px, z: pz, d };
  }
  return best;
}

// The shortest way from one point to another along the roads (A* over the junctions), as
// { points: [{ x, z }], length }. It starts at `from` and ends at `to`, with the walk on and off
// the road at each end. Null when there are no roads or no road joins the two ends.
export function findRoute(city, from, to, graph = roadGraph(city)) {
  const a = snapToRoad(city, from.x, from.z), b = snapToRoad(city, to.x, to.z);
  if (!a || !b) return null;
  const N = city.nodes;
  const segLen = (s) => Math.hypot(N[s.b].x - N[s.a].x, N[s.b].z - N[s.a].z);
  let middle = null; // the road part: junction ids between the two snapped points

  if (a.seg === b.seg) {
    middle = []; // both on one straight piece of road: along it is as short as it gets
  } else {
    const GOAL = -1;
    const la = segLen(a.seg), lb = segLen(b.seg);
    const h = (id) => (id === GOAL ? 0 : Math.hypot(N[id].x - b.x, N[id].z - b.z));
    const g = new Map(), prev = new Map(), closed = new Set();
    const open = new Map(); // id -> f
    const push = (id, cost, from) => {
      if (closed.has(id) || cost >= (g.get(id) ?? Infinity)) return;
      g.set(id, cost); prev.set(id, from); open.set(id, cost + h(id));
    };
    push(a.seg.a, a.t * la, null);
    push(a.seg.b, (1 - a.t) * la, null);
    while (open.size) {
      let cur = null, cf = Infinity;
      for (const [id, f] of open) if (f < cf) { cf = f; cur = id; }
      open.delete(cur);
      if (cur === GOAL) break;
      closed.add(cur);
      const gc = g.get(cur);
      // the goal sits part way along its segment, reached from either end of it
      if (cur === b.seg.a) push(GOAL, gc + b.t * lb, cur);
      if (cur === b.seg.b) push(GOAL, gc + (1 - b.t) * lb, cur);
      for (const e of graph.get(cur) || []) push(e.to, gc + e.len, cur);
    }
    if (!g.has(GOAL)) return null;
    middle = [];
    for (let id = prev.get(GOAL); id !== null && id !== undefined; id = prev.get(id)) middle.unshift(id);
  }

  const pts = [];
  const put = (x, z) => {
    const q = pts[pts.length - 1];
    if (!q || Math.hypot(q.x - x, q.z - z) > 0.5) pts.push({ x, z });
  };
  put(from.x, from.z);
  put(a.x, a.z);
  for (const id of middle) put(N[id].x, N[id].z);
  put(b.x, b.z);
  put(to.x, to.z);
  return { points: pts, length: polyLength(pts) };
}

export function polyLength(pts) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
  return len;
}

// The nearest point on a route to (x, z): { i, x, z, d }, where the point lies on the piece from
// points[i] to points[i + 1].
export function nearestOnRoute(pts, x, z) {
  let best = { i: 0, x: pts[0].x, z: pts[0].z, d: Math.hypot(x - pts[0].x, z - pts[0].z) };
  for (let i = 0; i + 1 < pts.length; i++) {
    const A = pts[i], B = pts[i + 1];
    const sx = B.x - A.x, sz = B.z - A.z, l2 = sx * sx + sz * sz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - A.x) * sx + (z - A.z) * sz) / l2)) : 0;
    const px = A.x + sx * t, pz = A.z + sz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { i, x: px, z: pz, d };
  }
  return best;
}

// The waypoint, its route, and the part of the route still ahead of the player.
export class Gps {
  constructor(city) {
    this.city = city;
    this.graph = roadGraph(city);
    this.waypoint = null; // { x, z }
    this.route = null;    // { points, length } or null when there is no way by road
    this.ahead = null;    // the route from the player onwards, for drawing
    this.wait = 0;        // seconds before the route may be searched again
  }

  set(x, z, from) {
    this.waypoint = { x, z };
    this.reroute(from);
  }

  clear() { this.waypoint = this.route = this.ahead = null; }

  // A click on the map: on (or right next to) the waypoint it clears it, anywhere else it moves it.
  toggleAt(x, z, from, near = 12) {
    const w = this.waypoint;
    if (w && Math.hypot(w.x - x, w.z - z) <= near) { this.clear(); return false; }
    this.set(x, z, from);
    return true;
  }

  reroute(from) {
    this.route = this.waypoint ? findRoute(this.city, from, this.waypoint, this.graph) : null;
    this.ahead = this.route ? this.route.points : null;
    this.wait = REROUTE;
  }

  // Once a frame. Returns 'arrived' the moment the player gets there (and the waypoint goes).
  update(dt, from) {
    const w = this.waypoint;
    if (!w) return null;
    if (Math.hypot(w.x - from.x, w.z - from.z) < ARRIVE) { this.clear(); return 'arrived'; }
    this.wait -= dt;
    const pts = this.route?.points;
    const near = pts && pts.length > 1 ? nearestOnRoute(pts, from.x, from.z) : null;
    // off the route (or no route yet): search again, but only every couple of seconds
    if ((!near || near.d > STRAY) && this.wait <= 0) { this.reroute(from); return null; }
    if (near) this.ahead = [{ x: near.x, z: near.z }, ...pts.slice(near.i + 1)];
    return null;
  }

  // How far there is still to go along the route, in metres.
  remaining() { return this.ahead ? polyLength(this.ahead) : null; }
}
