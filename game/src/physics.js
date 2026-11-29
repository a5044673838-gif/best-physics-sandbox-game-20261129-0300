// physics.js — the simulation: verlet particles, distance constraints and
// segment collision, written from scratch for this game. Nothing here comes
// from a physics library: a beam is two particles held apart by a stiff
// constraint, a spring is a soft one, a rope only pulls, and a block is four
// particles braced by struts. Beams snap when their strain passes a limit,
// which is what makes structures collapse instead of stretching forever.

export const GRAVITY = 1500; // px / s^2, at the game's fixed 60 Hz step

export class Particle {
  constructor(x, y, invMass, radius, kind) {
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.invMass = invMass;
    this.r = radius;
    this.kind = kind || 'dot';
    this.fixed = invMass === 0;
    // Rendering hints, set by the part factories in parts.js.
    this.color = '#888888';
    this.label = '';
  }

  speedSq() {
    const dx = this.x - this.px;
    const dy = this.y - this.py;
    return dx * dx + dy * dy;
  }
}

// A constraint between two particles. `type` decides how it behaves:
//   beam   stiff both ways, snaps past breakStrain
//   strut  stiff both ways, almost never snaps (block bracing)
//   spring soft both ways, stretches a long way before snapping
//   rope   only pulls when taut, snaps when overstretched
//   axle   stiff, used inside vehicles
export class Constraint {
  constructor(a, b, type) {
    this.a = a;
    this.b = b;
    this.type = type;
    this.rest = Math.hypot(b.x - a.x, b.y - a.y);
    this.stiffness = type === 'spring' ? 0.25 : 1;
    this.breakStrain = type === 'beam' ? 0.16
      : type === 'rope' ? 0.35
      : type === 'spring' ? 0.8
      : type === 'axle' ? 0.3
      : 10;
    this.broken = false;
    this.strain = 0; // updated every solve, read by the renderer for stress colour
  }

  currentStrain() {
    const d = Math.hypot(this.b.x - this.a.x, this.b.y - this.a.y);
    return this.rest > 0 ? (d - this.rest) / this.rest : 0;
  }
}

export class World {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.particles = [];
    this.constraints = [];
    // Static segments the particles collide with: {x1,y1,x2,y2, kind}
    this.statics = [];
    this.wind = 0; // horizontal acceleration, px/s^2
    this.time = 0;
    this.onBreak = null; // (constraint, x, y) => void
    this.onImpact = null; // (particle, speed) => void, throttled by caller
  }

  addParticle(p) {
    this.particles.push(p);
    return p;
  }

  addConstraint(c) {
    this.constraints.push(c);
    return c;
  }

  addStatic(x1, y1, x2, y2, kind) {
    this.statics.push({ x1, y1, x2, y2, kind: kind || 'ground' });
  }

  // Find the nearest free particle within `radius` of a point, for snapping
  // a new part onto an existing joint.
  nearestParticle(x, y, radius) {
    let best = null;
    let bestD = radius;
    for (const p of this.particles) {
      if (p.fixed) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  removeParticle(p) {
    const i = this.particles.indexOf(p);
    if (i !== -1) this.particles.splice(i, 1);
    this.constraints = this.constraints.filter((c) => c.a !== p && c.b !== p);
  }

  removeConstraint(c) {
    const i = this.constraints.indexOf(c);
    if (i !== -1) this.constraints.splice(i, 1);
  }

  clearDynamic() {
    this.particles = [];
    this.constraints = [];
  }

  step(dt) {
    this.time += dt;
    const g = GRAVITY * dt * dt;
    const w = this.wind * dt * dt;
    const damp = 0.999;

    for (const p of this.particles) {
      if (p.fixed) continue;
      const vx = (p.x - p.px) * damp;
      const vy = (p.y - p.py) * damp;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + w * p.invMass;
      p.y += vy + g * p.invMass;
    }

    // Solve constraints several times; each pass moves the structure
    // closer to its rest shape, which is what makes beams feel stiff.
    for (let iter = 0; iter < 5; iter++) {
      for (const c of this.constraints) {
        if (c.broken) continue;
        const dx = c.b.x - c.a.x;
        const dy = c.b.y - c.a.y;
        const dist = Math.hypot(dx, dy) || 0.0001;
        const strain = (dist - c.rest) / c.rest;
        c.strain = strain;
        if (c.type === 'rope' && strain <= 0) continue;
        const diff = (dist - c.rest) / dist;
        const w1 = c.a.invMass;
        const w2 = c.b.invMass;
        const sum = w1 + w2;
        if (sum === 0) continue;
        const k = c.stiffness;
        const ox = dx * diff * k;
        const oy = dy * diff * k;
        c.a.x += (ox * w1) / sum;
        c.a.y += (oy * w1) / sum;
        c.b.x -= (ox * w2) / sum;
        c.b.y -= (oy * w2) / sum;
      }
    }

    // Snap over-strained constraints once per step, after solving.
    for (const c of this.constraints) {
      if (c.broken) continue;
      const strain = Math.abs(c.currentStrain());
      if (strain > c.breakStrain) {
        c.broken = true;
        if (this.onBreak) {
          this.onBreak(c, (c.a.x + c.b.x) / 2, (c.a.y + c.b.y) / 2);
        }
      }
    }
    if (this.constraints.some((c) => c.broken)) {
      this.constraints = this.constraints.filter((c) => !c.broken);
    }

    this.collide();
  }

  collide() {
    const ps = this.particles;
    // Particle vs static segment (ground, cliff tops and sides, pit floor).
    for (const p of ps) {
      if (p.fixed) continue;
      for (const s of this.statics) {
        const dx = s.x2 - s.x1;
        const dy = s.y2 - s.y1;
        const lenSq = dx * dx + dy * dy || 1;
        let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / lenSq;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = s.x1 + dx * t;
        const cy = s.y1 + dy * t;
        let ox = p.x - cx;
        let oy = p.y - cy;
        const dist = Math.hypot(ox, oy);
        if (dist < p.r && dist > 0.0001) {
          ox /= dist;
          oy /= dist;
          const push = p.r - dist;
          p.x += ox * push;
          p.y += oy * push;
          // Kill a little of the velocity into the surface: friction.
          const vx = p.x - p.px;
          const vy = p.y - p.py;
          const vn = vx * ox + vy * oy;
          if (vn < 0) {
            p.px += ox * vn * 0.4;
            p.py += oy * vn * 0.4;
          }
          const speed = Math.hypot(vx, vy);
          if (speed > 14 && this.onImpact) this.onImpact(p, speed);
        } else if (dist <= 0.0001) {
          p.y -= p.r;
        }
      }
      // World walls.
      if (p.x < p.r) p.x = p.r;
      if (p.x > this.width - p.r) p.x = this.width - p.r;
      if (p.y < p.r) p.y = p.r;
      if (p.y > this.height - p.r) p.y = this.height - p.r;
    }

    // Particle vs particle: circles push each other apart.
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (a.fixed && b.fixed) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const min = a.r + b.r;
        const dSq = dx * dx + dy * dy;
        if (dSq >= min * min || dSq === 0) continue;
        const d = Math.sqrt(dSq);
        const push = (min - d) / d;
        const wSum = a.invMass + b.invMass;
        if (wSum === 0) continue;
        const ax = (dx * push * a.invMass) / wSum;
        const ay = (dy * push * a.invMass) / wSum;
        const bx = (dx * push * b.invMass) / wSum;
        const by = (dy * push * b.invMass) / wSum;
        a.x -= ax;
        a.y -= ay;
        b.x += bx;
        b.y += by;
      }
    }

    // Particle vs beam / strut / axle segment: a beam is a solid plank the
    // player can roll a wheel across, so its load reaches its endpoints and
    // a weak bridge sags and snaps under a cart instead of letting it pass
    // through. Springs and ropes are not solid.
    for (const c of this.constraints) {
      if (c.broken) continue;
      if (c.type !== 'beam' && c.type !== 'strut' && c.type !== 'axle') continue;
      const a = c.a;
      const b = c.b;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy || 1;
      for (const p of ps) {
        if (p === a || p === b || p.fixed) continue;
        let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const cx = a.x + dx * t;
        const cy = a.y + dy * t;
        let ox = p.x - cx;
        let oy = p.y - cy;
        const dist = Math.hypot(ox, oy);
        const min = p.r + 3.5;
        if (dist >= min || dist <= 0.0001) continue;
        ox /= dist;
        oy /= dist;
        const pen = min - dist;
        // Share the push between the particle and the beam's two ends,
        // weighted by inverse mass, so the bridge carries the load.
        const wP = p.invMass;
        const wA = a.invMass * (1 - t);
        const wB = b.invMass * t;
        const wSum = wP + wA + wB;
        if (wSum === 0) continue;
        p.x += (ox * pen * wP) / wSum;
        p.y += (oy * pen * wP) / wSum;
        a.x -= (ox * pen * wA) / wSum;
        a.y -= (oy * pen * wA) / wSum;
        b.x -= (ox * pen * wB) / wSum;
        b.y -= (oy * pen * wB) / wSum;
      }
    }
  }

  // A radial blast: every particle inside `radius` is shoved away from
  // (x, y) with an impulse that falls off with distance, and any beam
  // caught in it takes damage through strain on the next solve.
  explode(x, y, radius, power) {
    for (const p of this.particles) {
      if (p.fixed) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d > radius || d < 0.001) continue;
      const fall = 1 - d / radius;
      const imp = power * fall * p.invMass;
      p.x += (dx / d) * imp;
      p.y += (dy / d) * imp - imp * 0.35;
    }
  }
}
