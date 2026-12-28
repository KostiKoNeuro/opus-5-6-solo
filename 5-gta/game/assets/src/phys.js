// Rapier world, static colliders and shared queries
import RAPIER from '@dimforge/rapier3d-compat';
import { THREE, G, L, HL, ISL, GAP0, deckH, clamp } from './core.js';
export { RAPIER };
export const DT = 1 / 60;
const grp = (m, f) => ((m << 16) | f) >>> 0;
export const GRP = { stat: grp(1, 0xffff), car: grp(2, 1 | 2 | 4 | 8), prop: grp(4, 1 | 2 | 4), chr: grp(8, 1 | 2), rayStatic: grp(0xffff, 1), rayAll: grp(0xffff, 1 | 2) };
export const P = { world: null, events: null, seam: [], onImpact: null, byHandle: new Map() };

export async function initPhysics(city) {
  await RAPIER.init(); const w = (P.world = new RAPIER.World({ x: 0, y: -15, z: 0 })); w.timestep = DT; P.events = new RAPIER.EventQueue(true); P.fixed = w.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const box = (x, y, z, hx, hy, hz, q, fr = 0.7) => { const d = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(fr).setCollisionGroups(GRP.stat); if (q) d.setRotation(q); return w.createCollider(d, P.fixed); };
  P.grid = new Map(); for (const b of city.boxes) { box((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, (b.y1 - b.y0) / 2, (b.z1 - b.z0) / 2, null, b.y1 < .3 ? .8 : .15); if (b.y1 > 0.5) for (let i = Math.floor(b.x0 / 20); i <= Math.floor(b.x1 / 20); i++) for (let j = Math.floor(b.z0 / 20); j <= Math.floor(b.z1 / 20); j++) { const k = i + ',' + j; (P.grid.get(k) ?? P.grid.set(k, []).get(k)).push(b); } }
  for (const t of ['tree', 'palm']) for (const p of city.props[t]) { w.createCollider(RAPIER.ColliderDesc.cylinder(2, .2).setTranslation(p.x, 2, p.z).setCollisionGroups(GRP.stat).setFriction(.2), P.fixed); }
  // beach
  { const a = Math.atan2(4.6, 46), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a); box(0, -2.3 - .5 * Math.cos(a) + .07, 287, 434, .5, 23.3, q); }
  // bridge deck + parapets, and the mirrored copies beyond the seam
  const pr = city.deck.profile, q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); const deck = (s, off, seam) => { for (let k = 0; k < pr.length - 1; k++) { const a = pr[k], b = pr[k + 1], ya = deckH(a), yb = deckH(b), l = Math.hypot(b - a, yb - ya), ang = Math.atan2(yb - ya, b - a) * s; q.setFromAxisAngle(Z, ang); const mx = s * (a + b) / 2 + off, my = (ya + yb) / 2, nx = -Math.sin(ang), ny = Math.cos(ang); const c = [box(mx - nx * .4, my - ny * .4, 0, l / 2 + .02, .4, 8.3, q)]; for (const z of [-7.95, 7.95]) c.push(box(mx + nx * .8, my + ny * .8, z, l / 2 + .02, .9, .16, q, .05)); if (seam) c.forEach((x) => { x.setEnabled(false); P.seam.push(x); }); } };
  for (const s of [-1, 1]) { deck(s, 0, false); deck(s, -s * L, true); }
  for (const r of city.ramps) { const C = Math.cos(r.ry), S = Math.sin(r.ry), w2 = r.w / 2, l = r.l / 2, pt = []; for (const [a, b, c] of [[-w2, 0, l], [w2, 0, l], [-w2, 0, -l], [w2, 0, -l], [-w2, r.h, -l], [w2, r.h, -l]]) pt.push(r.x + a * C + c * S, r.y + b, r.z - a * S + c * C); w.createCollider(RAPIER.ColliderDesc.convexHull(new Float32Array(pt)).setCollisionGroups(GRP.stat).setFriction(.8), P.fixed); }
  G.phys = P; return P;
}
export function setSeam(on) { for (const c of P.seam) c.setEnabled(on); }
const ray = { origin: { x: 0, y: 0, z: 0 }, dir: { x: 0, y: -1, z: 0 } }; let RAY = null;
export function cast(ox, oy, oz, dx, dy, dz, len, groups = GRP.rayStatic) { RAY ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 }); RAY.origin.x = ox; RAY.origin.y = oy; RAY.origin.z = oz; RAY.dir.x = dx; RAY.dir.y = dy; RAY.dir.z = dz; const h = P.world.castRay(RAY, len, true, undefined, groups); return h ? h.timeOfImpact : -1; }
export function los(ax, ay, az, bx, by, bz) { const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz) || 1; return cast(ax, ay, az, dx / l, dy / l, dz / l, l - .3) < 0; }
// push a circle out of building footprints; returns true when touching something
export function pushOut(o, r, y = 0.6) { const l = P.grid.get(Math.floor(o.x / 20) + ',' + Math.floor(o.z / 20)); if (!l) return false; let hit = false; for (const b of l) { if (y > b.y1 || y < b.y0 - .5) continue; const cx = clamp(o.x, b.x0, b.x1), cz = clamp(o.z, b.z0, b.z1), dx = o.x - cx, dz = o.z - cz, d = dx * dx + dz * dz; if (d > r * r) continue; hit = true; if (d > 1e-6) { const s = Math.sqrt(d); o.x = cx + dx / s * r; o.z = cz + dz / s * r; } else { const e = [o.x - b.x0, b.x1 - o.x, o.z - b.z0, b.z1 - o.z], m = Math.min(...e); if (m === e[0]) o.x = b.x0 - r; else if (m === e[1]) o.x = b.x1 + r; else if (m === e[2]) o.z = b.z0 - r; else o.z = b.z1 + r; } } return hit; }
export function stepPhysics() { P.world.step(P.events); P.events.drainContactForceEvents((e) => { const a = P.byHandle.get(e.collider1()), b = P.byHandle.get(e.collider2()); if (!a && !b) return; let f = e.totalForceMagnitude(), pt = null, n = null; const c1 = P.world.getCollider(e.collider1()), c2 = P.world.getCollider(e.collider2()); if (c1 && c2) P.world.contactPair(c1, c2, (m, fl) => { if (!pt && m.numSolverContacts() > 0) { const s = m.solverContactPoint(0); if (s) pt = { x: s.x, y: s.y, z: s.z }; const q = m.normal(); n = { x: fl ? -q.x : q.x, y: q.y, z: fl ? -q.z : q.z }; } }); P.onImpact?.(a, b, f * DT, pt, n); }); }
