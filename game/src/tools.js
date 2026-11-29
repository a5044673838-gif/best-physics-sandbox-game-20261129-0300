// tools.js — the player's hands: the toolbar, mouse placement, and the
// three goals that turn free play into a game. A beam is dragged between
// two points, a block or ball drops where you click, and the challenges
// (bridge load test, tower line, knock-the-star) watch the simulation and
// pay out score when the player's construction survives.

import {
  makeBeam, makeBlock, makeBall, makeWheel, makeSpring, makeRope,
  makeThruster, makePin, makeWeight, makeStar, makeCart, eraseAt,
} from './parts.js';
import { CLIFF_Y, GAP_LEFT, GAP_RIGHT, GROUND_Y, TOWER_LINE_Y } from './render.js';
import { mulberry32, range } from './rng.js';
import { sfx } from './audio.js';

export const TOOLS = [
  { id: 'beam', key: '1', label: 'Beam', hint: 'drag between two points' },
  { id: 'block', key: '2', label: 'Block', hint: 'click to place' },
  { id: 'ball', key: '3', label: 'Ball', hint: 'click to place' },
  { id: 'wheel', key: '4', label: 'Wheel', hint: 'click to place' },
  { id: 'spring', key: '5', label: 'Spring', hint: 'drag between two points' },
  { id: 'rope', key: '6', label: 'Rope', hint: 'drag between two points' },
  { id: 'thruster', key: '7', label: 'Thruster', hint: 'click near a part' },
  { id: 'pin', key: '8', label: 'Pin', hint: 'click a part to fix it' },
  { id: 'grab', key: '9', label: 'Grab', hint: 'drag parts around' },
  { id: 'erase', key: '0', label: 'Erase', hint: 'click a part to remove' },
  { id: 'bomb', key: 'b', label: 'Bomb', hint: 'click to explode' },
  { id: 'weight', key: 'v', label: 'Weight', hint: 'click to drop 5t' },
];

const GRID = 20;

export function snap(v, on) {
  return on ? Math.round(v / GRID) * GRID : v;
}

export function spawnDebris(game, x, y, n, colors) {
  const rnd = game.fxRnd;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2;
    const sp = range(rnd, 60, 320);
    game.fx.push({
      kind: 'debris', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 120,
      life: 1, maxLife: range(rnd, 0.5, 1.1),
      size: range(rnd, 2, 5),
      color: colors[Math.floor(rnd() * colors.length)],
    });
  }
}

export function spawnConfetti(game, x, y) {
  const colors = ['#ffd94d', '#e05252', '#5da24a', '#42a5f5', '#ab47bc'];
  for (let i = 0; i < 90; i++) {
    const a = -Math.PI / 2 + range(game.fxRnd, -1.1, 1.1);
    const sp = range(game.fxRnd, 180, 520);
    game.fx.push({
      kind: 'confetti', x, y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      life: 1, maxLife: range(game.fxRnd, 1.2, 2.2),
      size: range(game.fxRnd, 3, 6),
      color: colors[i % colors.length],
    });
  }
}

export function spawnRing(game, x, y) {
  game.fx.push({ kind: 'ring', x, y, vx: 0, vy: 0, life: 1, maxLife: 0.5, size: 20, color: '#ff7828' });
}

export function updateEffects(game, dt) {
  const g = 1500 * dt * dt;
  for (const fx of game.fx) {
    fx.life -= dt / fx.maxLife;
    fx.x += fx.vx * dt;
    fx.y += fx.vy * dt;
    fx.vy += 900 * dt;
    if (fx.y > GROUND_Y - fx.size) { fx.y = GROUND_Y - fx.size; fx.vy *= -0.4; fx.vx *= 0.7; }
  }
  game.fx = game.fx.filter((fx) => fx.life > 0);
}

export function setBanner(game, text, sub, seconds) {
  game.banner = { text, sub: sub || '', until: game.world.time + (seconds || 4) };
}

export function addScore(game, n, why) {
  game.score += n;
  game.lastGain = { points: n, why, at: game.world.time };
}

// ---- pointer interaction -------------------------------------------------

export function pointerDown(game, x, y) {
  const world = game.world;
  const sx = snap(x, game.gridSnap);
  const sy = snap(y, game.gridSnap);
  game.drag = null;
  switch (game.tool) {
    case 'beam':
    case 'spring':
    case 'rope':
      game.drag = { tool: game.tool, x1: sx, y1: sy, x2: sx, y2: sy };
      break;
    case 'block':
      makeBlock(world, sx, sy, 60);
      sfx.place();
      break;
    case 'ball':
      makeBall(world, sx, sy, 14);
      sfx.place();
      break;
    case 'wheel':
      makeWheel(world, sx, sy, 18);
      sfx.place();
      break;
    case 'weight':
      makeWeight(world, sx, sy);
      sfx.place();
      break;
    case 'thruster': {
      const t = makeThruster(world, x, y);
      if (t) sfx.snap();
      break;
    }
    case 'pin': {
      const p = makePin(world, x, y);
      if (p) sfx.snap();
      break;
    }
    case 'erase':
      if (eraseAt(world, x, y, 24)) sfx.erase();
      break;
    case 'bomb':
      world.explode(x, y, 190, 26);
      spawnRing(game, x, y);
      spawnDebris(game, x, y, 26, ['#ff7828', '#ffd94d', '#5d4037']);
      sfx.boom();
      break;
    case 'grab': {
      let best = null;
      let bestD = 34;
      for (const p of world.particles) {
        if (p.fixed) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) { bestD = d; best = p; }
      }
      game.grabbed = best;
      break;
    }
    default:
      break;
  }
}

export function pointerMove(game, x, y) {
  game.hover = { x, y };
  if (game.drag) {
    game.drag.x2 = snap(x, game.gridSnap);
    game.drag.y2 = snap(y, game.gridSnap);
  }
  if (game.grabbed) {
    const p = game.grabbed;
    p.x = x;
    p.y = y;
    p.px = x;
    p.py = y;
  }
}

export function pointerUp(game) {
  const d = game.drag;
  game.drag = null;
  if (!d) return;
  const len = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
  if (len < 12) return;
  let made = null;
  if (d.tool === 'beam') made = makeBeam(game.world, d.x1, d.y1, d.x2, d.y2);
  else if (d.tool === 'spring') made = makeSpring(game.world, d.x1, d.y1, d.x2, d.y2);
  else if (d.tool === 'rope') made = makeRope(game.world, d.x1, d.y1, d.x2, d.y2);
  if (made) sfx.place();
}

// ---- challenges ----------------------------------------------------------

export function startLoadTest(game) {
  const c = game.challenge;
  if (c.loadTest) return;
  if (c.bridgeDone) {
    setBanner(game, 'BRIDGE ALREADY HELD', 'Clear the bridge (C) and build again to re-test', 3);
    return;
  }
  const cart = makeCart(game.world, 180, CLIFF_Y - 32);
  c.loadTest = true;
  c.loadCart = cart;
  c.loadTimer = 0;
  game.mode = 'play';
  sfx.click();
}

export function updateChallenges(game, dt) {
  const c = game.challenge;
  const world = game.world;
  if (c.loadTest && c.loadCart) {
    c.loadTimer += dt;
    const cart = c.loadCart;
    // Drive the cart to the right while it is on the bridge.
    for (const w of cart.wheels) {
      const p = w.particle;
      p.px -= cart.drive * dt * dt;
    }
    const bx = (cart.body.corners[0].x + cart.body.corners[2].x) / 2;
    const by = (cart.body.corners[0].y + cart.body.corners[2].y) / 2;
    if (!c.bridgeDone && bx > GAP_RIGHT + 60 && by < CLIFF_Y + 10) {
      c.bridgeDone = true;
      c.loadTest = false;
      addScore(game, 500, 'Bridge held the load test');
      setBanner(game, 'BRIDGE HELD!', '+500 — the cart crossed on your bridge', 5);
      spawnConfetti(game, bx, by - 60);
      sfx.win();
    } else if (by > GROUND_Y - 40 && bx > GAP_LEFT && bx < GAP_RIGHT) {
      c.loadTest = false;
      setBanner(game, 'BRIDGE FAILED', 'The cart fell in the gap — brace it and try again (L)', 4);
      sfx.breakBeam();
    } else if (c.loadTimer > 25) {
      c.loadTest = false;
      setBanner(game, 'LOAD TEST TIMED OUT', 'The cart stalled — press L to try again', 4);
    }
  }

  // Tower: any part held above the line for 5 seconds of play.
  if (!c.towerDone && game.mode === 'play') {
    const above = world.particles.some((p) => p.y < TOWER_LINE_Y);
    if (above) {
      c.towerHold += dt;
      if (c.towerHold > 5) {
        c.towerDone = true;
        addScore(game, 300, 'Tower held above the line');
        setBanner(game, 'TOWER HELD!', '+300 — five seconds above the line', 5);
        spawnConfetti(game, 640, TOWER_LINE_Y);
        sfx.win();
      }
    } else {
      c.towerHold = 0;
    }
  }

  // Star: knocked off its perch.
  if (!c.starDone && game.star) {
    if (game.star.particle.y > CLIFF_Y - 20) {
      c.starDone = true;
      addScore(game, 200, 'Star knocked off its perch');
      setBanner(game, 'STAR DOWN!', '+200 — nice shot', 4);
      spawnConfetti(game, game.star.particle.x, game.star.particle.y - 30);
      sfx.win();
    }
  }
}

// ---- scenes --------------------------------------------------------------

// The level every new game opens with: two cliffs, a gap, a perch with a
// star, and a half-built bridge so the player sees what to do.
export function buildStarterScene(game) {
  const world = game.world;
  makeStar(world, 1080, 445);
  // A half bridge: two beams from the left cliff, waiting to be finished.
  makeBeam(world, 480, CLIFF_Y, 560, CLIFF_Y - 8);
  makeBeam(world, 560, CLIFF_Y - 8, 600, CLIFF_Y - 20);
  makeBall(world, 200, 380, 14);
  makeBlock(world, 300, CLIFF_Y - 30, 60);
}

// Scripted scenes for screenshots: deterministic, built from the same part
// factories the player uses, then run a fixed number of steps.
export function buildShotScene(game, shot) {
  const world = game.world;
  const rnd = mulberry32(20261129);
  game.fxRnd = rnd;
  if (shot === 'cover') {
    makeStar(world, 1080, 445);
    // A full beam bridge across the gap, with a cart crossing it.
    let prev = [500, CLIFF_Y];
    const joints = [[560, CLIFF_Y - 6], [620, CLIFF_Y - 10], [680, CLIFF_Y - 10], [740, CLIFF_Y - 6]];
    for (const [x, y] of joints) {
      makeBeam(world, prev[0], prev[1], x, y);
      prev = [x, y];
    }
    makeBeam(world, 740, CLIFF_Y - 6, 780, CLIFF_Y);
    // Anchor both ends to the cliffs, as a player would with the Pin tool.
    makePin(world, 500, CLIFF_Y);
    makePin(world, 780, CLIFF_Y);
    // Truss above the deck.
    makeBeam(world, 560, CLIFF_Y - 6, 620, CLIFF_Y - 52);
    makeBeam(world, 620, CLIFF_Y - 52, 680, CLIFF_Y - 10);
    makeBeam(world, 680, CLIFF_Y - 10, 740, CLIFF_Y - 52);
    makeBeam(world, 620, CLIFF_Y - 52, 740, CLIFF_Y - 52);
    const cart = makeCart(world, 600, CLIFF_Y - 32);
    game.challenge.loadTest = true;
    game.challenge.loadCart = cart;
    game.challenge.loadTimer = 0;
    // A ball launched late, so it is still mid-flight at capture time.
    game.shotBallAt = 120;
    const block = makeBlock(world, 300, 420, 60);
    makeThruster(world, block.corners[2].x, block.corners[2].y);
    makeWheel(world, 150, CLIFF_Y - 18, 18);
    game.mode = 'play';
    return 150; // steps to run before the shot
  }
  if (shot === 'collapse') {
    // A tall tower of blocks and beams, then a blast at its base.
    let y = CLIFF_Y - 30;
    for (let i = 0; i < 4; i++) {
      makeBlock(world, 300, y, 60);
      if (i < 3) makeBeam(world, 300, y - 30, 360, y - 60);
      y -= 62;
    }
    makeBall(world, 420, 200, 14);
    game.mode = 'play';
    game.shotBlastAt = 55; // step at which the blast goes off
    game.shotBlast = { x: 300, y: CLIFF_Y - 10, r: 170, power: 30 };
    return 105; // capture mid-collapse
  }
  if (shot === 'toolbar') {
    makeStar(world, 1080, 445);
    makeBeam(world, 480, CLIFF_Y, 560, CLIFF_Y - 8);
    makeBeam(world, 560, CLIFF_Y - 8, 620, CLIFF_Y - 14);
    makeBlock(world, 280, CLIFF_Y - 30, 60);
    makeBall(world, 180, 420, 14);
    makeWheel(world, 900, CLIFF_Y - 18, 18);
    // A beam being dragged, so the toolbar and the ghost preview both show.
    game.tool = 'beam';
    game.drag = { tool: 'beam', x1: 620, y1: CLIFF_Y - 14, x2: 700, y2: CLIFF_Y - 30 };
    game.hover = { x: 700, y: CLIFF_Y - 30 };
    game.mode = 'build';
    return 0;
  }
  if (shot === 'result') {
    makeStar(world, 1080, 445);
    let prev = [500, CLIFF_Y];
    const joints = [[560, CLIFF_Y - 6], [620, CLIFF_Y - 10], [680, CLIFF_Y - 10], [740, CLIFF_Y - 6]];
    for (const [x, y] of joints) {
      makeBeam(world, prev[0], prev[1], x, y);
      prev = [x, y];
    }
    makeBeam(world, 740, CLIFF_Y - 6, 780, CLIFF_Y);
    makePin(world, 500, CLIFF_Y);
    makePin(world, 780, CLIFF_Y);
    makeBeam(world, 560, CLIFF_Y - 6, 620, CLIFF_Y - 52);
    makeBeam(world, 620, CLIFF_Y - 52, 680, CLIFF_Y - 10);
    const cart = makeCart(world, 980, CLIFF_Y - 32);
    game.challenge.loadTest = false;
    game.challenge.loadCart = cart;
    game.challenge.bridgeDone = true;
    game.score = 500;
    setBanner(game, 'BRIDGE HELD!', '+500 — the cart crossed on your bridge', 30);
    // Confetti late, so it is still bursting at capture time.
    game.shotConfettiAt = 55;
    game.mode = 'play';
    return 80;
  }
  return 0;
}
