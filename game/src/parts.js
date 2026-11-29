// parts.js — the parts a player can build with. Each factory adds particles
// and constraints to the world and returns what it made, so the toolbar, the
// challenges and the scripted screenshot scenes all build from the same
// pieces. Masses are inverse masses: a beam end is light, a weight is heavy,
// a pinned joint does not move at all.

import { Particle, Constraint } from './physics.js';

const SNAP = 14; // px: snap a new joint onto a nearby existing particle

function joint(world, x, y, radius, kind, invMass) {
  const near = world.nearestParticle(x, y, SNAP);
  if (near && near.kind !== 'ball' && near.kind !== 'wheel' && near.kind !== 'weight') return near;
  const p = new Particle(x, y, invMass, radius, kind);
  world.addParticle(p);
  return p;
}

export function makeBeam(world, x1, y1, x2, y2) {
  const a = joint(world, x1, y1, 6, 'joint', 1);
  const b = joint(world, x2, y2, 6, 'joint', 1);
  if (a === b) return null;
  const c = new Constraint(a, b, 'beam');
  world.addConstraint(c);
  return { a, b, constraint: c, kind: 'beam' };
}

export function makeSpring(world, x1, y1, x2, y2) {
  const a = joint(world, x1, y1, 6, 'joint', 1);
  const b = joint(world, x2, y2, 6, 'joint', 1);
  if (a === b) return null;
  const c = new Constraint(a, b, 'spring');
  world.addConstraint(c);
  return { a, b, constraint: c, kind: 'spring' };
}

export function makeRope(world, x1, y1, x2, y2) {
  const a = joint(world, x1, y1, 5, 'joint', 1);
  const b = joint(world, x2, y2, 5, 'joint', 1);
  if (a === b) return null;
  const c = new Constraint(a, b, 'rope');
  world.addConstraint(c);
  return { a, b, constraint: c, kind: 'rope' };
}

// A rigid square: four corner particles braced by edge struts and two
// diagonals, so it keeps its shape under load instead of folding.
export function makeBlock(world, cx, cy, size) {
  const s = (size || 60) / 2;
  const corners = [
    new Particle(cx - s, cy - s, 0.8, 7, 'block'),
    new Particle(cx + s, cy - s, 0.8, 7, 'block'),
    new Particle(cx + s, cy + s, 0.8, 7, 'block'),
    new Particle(cx - s, cy + s, 0.8, 7, 'block'),
  ];
  for (const p of corners) {
    p.color = '#7d9bbd';
    world.addParticle(p);
  }
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
  const cons = edges.map(([i, j]) => world.addConstraint(new Constraint(corners[i], corners[j], 'strut')));
  return { corners, constraints: cons, kind: 'block', cx, cy, size: size || 60 };
}

export function makeBall(world, x, y, radius) {
  const r = radius || 14;
  const p = new Particle(x, y, 1, r, 'ball');
  p.color = '#e05252';
  world.addParticle(p);
  return { particle: p, kind: 'ball' };
}

export function makeWheel(world, x, y, radius) {
  const r = radius || 18;
  const p = new Particle(x, y, 0.9, r, 'wheel');
  p.color = '#2e3138';
  world.addParticle(p);
  return { particle: p, kind: 'wheel' };
}

// A heavy steel weight for load tests and for knocking things over.
export function makeWeight(world, x, y) {
  const p = new Particle(x, y, 0.22, 20, 'weight');
  p.color = '#4a4f57';
  world.addParticle(p);
  return { particle: p, kind: 'weight' };
}

// The star target for the "knock the star off its perch" goal.
export function makeStar(world, x, y) {
  const p = new Particle(x, y, 0.7, 13, 'star');
  p.color = '#f5c542';
  world.addParticle(p);
  return { particle: p, kind: 'star' };
}

// A thruster clamps onto the nearest particle and pushes it while the game
// is running. It is a part, not a particle of its own.
export function makeThruster(world, x, y) {
  let target = null;
  let best = 46;
  for (const p of world.particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < best) { best = d; target = p; }
  }
  if (!target) return null;
  const t = { particle: target, angle: -Math.PI / 2, kind: 'thruster', power: 2600 };
  world.thrusters = world.thrusters || [];
  world.thrusters.push(t);
  return t;
}

// Weld a particle to the sky: it stops moving entirely.
export function makePin(world, x, y) {
  let target = null;
  let best = 30;
  for (const p of world.particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < best) { best = d; target = p; }
  }
  if (!target) return null;
  target.invMass = 0;
  target.fixed = true;
  world.pins = world.pins || [];
  world.pins.push(target);
  return target;
}

// The load-test cart: a block body riding on two wheels, heavy enough to
// break a weak bridge. It drives itself to the right while playing.
export function makeCart(world, x, y) {
  const body = makeBlock(world, x, y - 26, 64);
  const w1 = makeWheel(world, x - 26, y + 8, 16);
  const w2 = makeWheel(world, x + 26, y + 8, 16);
  const axles = [
    world.addConstraint(new Constraint(body.corners[3], w1.particle, 'axle')),
    world.addConstraint(new Constraint(body.corners[2], w2.particle, 'axle')),
  ];
  const load = makeWeight(world, x, y - 80);
  const cart = { body, wheels: [w1, w2], axles, load, kind: 'cart', drive: 260 };
  world.carts = world.carts || [];
  world.carts.push(cart);
  return cart;
}

// Remove every part touching a point: the particle and its constraints, or
// a thruster clamped nearby.
export function eraseAt(world, x, y, radius) {
  let removed = false;
  const r = radius || 22;
  for (const p of [...world.particles]) {
    if (p.fixed) continue;
    if (Math.hypot(p.x - x, p.y - y) < r) {
      world.removeParticle(p);
      removed = true;
    }
  }
  if (world.thrusters) {
    const before = world.thrusters.length;
    world.thrusters = world.thrusters.filter(
      (t) => Math.hypot(t.particle.x - x, t.particle.y - y) >= r,
    );
    if (world.thrusters.length !== before) removed = true;
  }
  return removed;
}
