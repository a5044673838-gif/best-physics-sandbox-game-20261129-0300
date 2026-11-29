// main.js — wires the game together: the canvas, the toolbar, keyboard
// shortcuts, the fixed-step loop, and the scripted screenshot scenes. The
// simulation always advances in 1/60 s steps, so a scene plays the same way
// on every machine and every run.

import { World } from './physics.js';
import { draw, WORLD_W, WORLD_H, CLIFF_Y } from './render.js';
import {
  TOOLS, pointerDown, pointerMove, pointerUp, startLoadTest,
  updateChallenges, updateEffects, buildStarterScene, buildShotScene,
  setBanner, spawnDebris, spawnRing, spawnConfetti,
} from './tools.js';
import { makeBall } from './parts.js';
import { mulberry32 } from './rng.js';
import { sfx, unlockAudio, setMuted, isMuted } from './audio.js';

const STEP = 1 / 60;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const scoreEl = document.getElementById('score');
const modeEl = document.getElementById('mode');
const toolEl = document.getElementById('tool-name');
const toolbarEl = document.getElementById('toolbar');
const countsEl = document.getElementById('counts');

window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message)));

const game = {
  world: new World(WORLD_W, WORLD_H),
  mode: 'build',
  tool: 'beam',
  gridSnap: true,
  drag: null,
  hover: null,
  grabbed: null,
  score: 0,
  fx: [],
  fxRnd: mulberry32(7),
  banner: null,
  star: null,
  windOn: false,
  challenge: { loadTest: false, loadCart: null, loadTimer: 0, towerHold: 0, towerDone: false, starDone: false, bridgeDone: false },
  shotSteps: 0,
  shotBlastAt: -1,
  shotBlast: null,
  shotBallAt: -1,
  shotConfettiAt: -1,
  lastGain: null,
};
window.__game = game;

function buildStatics(world) {
  // Two cliffs with a gap between them, a pit floor below, and the star's perch.
  world.addStatic(0, CLIFF_Y, 520, CLIFF_Y, 'cliff');
  world.addStatic(520, CLIFF_Y, 520, 700, 'cliff');
  world.addStatic(760, CLIFF_Y, 760, 700, 'cliff');
  world.addStatic(760, CLIFF_Y, 1280, CLIFF_Y, 'cliff');
  world.addStatic(0, 700, 1280, 700, 'floor');
  world.addStatic(1040, 460, 1120, 460, 'perch');
}

// Beams snap with a crack and a puff of sawdust; the game stays fair when
// it gets chaotic by never letting one break cascade silently.
game.world.onBreak = (c, x, y) => {
  spawnDebris(game, x, y, 10, ['#a9743f', '#8d5a2b', '#d7a05a']);
  sfx.breakBeam();
};
let lastImpactSound = 0;
game.world.onImpact = (p, speed) => {
  if (game.world.time - lastImpactSound > 0.12 && speed > 18) {
    lastImpactSound = game.world.time;
    sfx.bounce();
  }
};

function resetLevel() {
  const world = game.world;
  world.clearDynamic();
  world.thrusters = [];
  world.pins = [];
  world.carts = [];
  world.statics = [];
  buildStatics(world);
  game.fx = [];
  game.banner = null;
  game.score = 0;
  game.challenge = { loadTest: false, loadCart: null, loadTimer: 0, towerHold: 0, towerDone: false, starDone: false, bridgeDone: false };
  game.star = null;
  game.grabbed = null;
  game.drag = null;
  buildStarterScene(game);
  game.star = { particle: world.particles.find((p) => p.kind === 'star') };
}

function applyThrusters(dt) {
  const world = game.world;
  if (!world.thrusters) return;
  for (const t of world.thrusters) {
    const p = t.particle;
    if (p.fixed) continue;
    const imp = t.power * dt * dt * p.invMass;
    p.px -= Math.cos(t.angle) * imp;
    p.py -= Math.sin(t.angle) * imp;
  }
}

function tick(dt) {
  if (game.mode === 'play') {
    applyThrusters(dt);
    game.world.step(dt);
    updateChallenges(game, dt);
    updateEffects(game, dt);
  }
  if (game.banner && game.world.time > game.banner.until) game.banner = null;
}

function render() {
  ctx.setTransform(canvas.width / WORLD_W, 0, 0, canvas.height / WORLD_H, 0, 0);
  draw(ctx, game);
}

function refreshHud() {
  const tool = TOOLS.find((t) => t.id === game.tool);
  scoreEl.textContent = `Score ${game.score}`;
  modeEl.textContent = game.mode === 'play' ? '▶ Playing' : '❚❚ Build';
  toolEl.textContent = tool ? `${tool.label} — ${tool.hint}` : '';
  countsEl.textContent = `${game.world.particles.length} parts · ${game.world.constraints.length} joints`;
  statusEl.textContent = `Beamworks sandbox. ${game.mode === 'play' ? 'Simulation running.' : 'Build mode.'} Score ${game.score}.`;
  for (const btn of toolbarEl.querySelectorAll('[data-tool]')) {
    btn.classList.toggle('active', btn.dataset.tool === game.tool);
  }
  document.getElementById('btn-play').textContent = game.mode === 'play' ? '❚❚ Pause (Space)' : '▶ Play (Space)';
  document.getElementById('btn-wind').textContent = game.windOn ? 'Wind: on (W)' : 'Wind: off (W)';
  document.getElementById('btn-sound').textContent = isMuted() ? 'Sound: off (M)' : 'Sound: on (M)';
  document.getElementById('btn-grid').textContent = game.gridSnap ? 'Grid snap: on (G)' : 'Grid snap: off (G)';
}

function setTool(id) {
  if (!TOOLS.some((t) => t.id === id)) return;
  game.tool = id;
  game.drag = null;
  game.grabbed = null;
  sfx.click();
  refreshHud();
}

function setMode(mode) {
  game.mode = mode;
  game.grabbed = null;
  game.drag = null;
  refreshHud();
}

function buildToolbar() {
  for (const tool of TOOLS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.tool = tool.id;
    btn.title = `${tool.label} — ${tool.hint}`;
    btn.innerHTML = `<b>${tool.label}</b><span>${tool.key}</span>`;
    btn.addEventListener('click', () => setTool(tool.id));
    toolbarEl.appendChild(btn);
  }
  const actions = [
    ['btn-play', () => setMode(game.mode === 'play' ? 'build' : 'play')],
    ['btn-test', () => startLoadTest(game)],
    ['btn-wind', () => { game.windOn = !game.windOn; game.world.wind = game.windOn ? 320 : 0; refreshHud(); }],
    ['btn-clear', () => { resetLevel(); refreshHud(); }],
    ['btn-grid', () => { game.gridSnap = !game.gridSnap; refreshHud(); }],
    ['btn-sound', () => { setMuted(!isMuted()); refreshHud(); }],
  ];
  for (const [id, fn] of actions) {
    document.getElementById(id).addEventListener('click', () => { fn(); refreshHud(); });
  }
}

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * WORLD_W,
    y: ((e.clientY - rect.top) / rect.height) * WORLD_H,
  };
}

canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  canvas.setPointerCapture(e.pointerId);
  const p = canvasPoint(e);
  pointerDown(game, p.x, p.y);
  refreshHud();
});
canvas.addEventListener('pointermove', (e) => {
  const p = canvasPoint(e);
  pointerMove(game, p.x, p.y);
});
canvas.addEventListener('pointerup', () => {
  pointerUp(game);
  refreshHud();
});
canvas.addEventListener('pointerleave', () => { game.hover = null; });

window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); setMode(game.mode === 'play' ? 'build' : 'play'); return; }
  const tool = TOOLS.find((t) => t.key === k);
  if (tool) { setTool(tool.id); return; }
  if (k === 'l') { startLoadTest(game); refreshHud(); }
  else if (k === 'g') { game.gridSnap = !game.gridSnap; refreshHud(); }
  else if (k === 'w') { game.windOn = !game.windOn; game.world.wind = game.windOn ? 320 : 0; refreshHud(); }
  else if (k === 'c') { resetLevel(); refreshHud(); }
  else if (k === 'm') { setMuted(!isMuted()); refreshHud(); }
  else if (k === 'h') { document.getElementById('help').classList.toggle('open'); }
});

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.max(2, Math.round(w * dpr));
  canvas.height = Math.max(2, Math.round(h * dpr));
}
window.addEventListener('resize', resize);

// ---- start ---------------------------------------------------------------

buildToolbar();
buildStatics(game.world);

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot) {
  // Scripted scene: run a fixed number of steps, render once, and report
  // ready so a screenshot tool can capture the exact same frame every time.
  const steps = buildShotScene(game, shot);
  if (game.star === null) {
    const sp = game.world.particles.find((p) => p.kind === 'star');
    if (sp) game.star = { particle: sp };
  }
  if (shot === 'cover' && game.challenge.loadCart) game.challenge.loadCart.drive = 45;
  resize();
  for (let i = 0; i < steps; i++) {
    if (game.shotBlastAt === i && game.shotBlast) {
      const b = game.shotBlast;
      game.world.explode(b.x, b.y, b.r, b.power);
      spawnRing(game, b.x, b.y);
      spawnDebris(game, b.x, b.y, 30, ['#ff7828', '#ffd94d', '#5d4037']);
    }
    if (game.shotBallAt === i) {
      // A ball launched late, caught mid-flight at capture time.
      const b = makeBall(game.world, 950, 380, 14);
      b.particle.px = 948;
      b.particle.py = 389;
    }
    if (game.shotConfettiAt === i) {
      spawnConfetti(game, 980, CLIFF_Y - 90);
      spawnConfetti(game, 640, CLIFF_Y - 120);
    }
    tick(STEP);
  }
  render();
  refreshHud();
  window.__shotReady = true;
} else {
  buildStarterScene(game);
  game.star = { particle: game.world.particles.find((p) => p.kind === 'star') };
  resize();
  refreshHud();
  setBanner(game, 'BEAMWORKS SANDBOX', 'Build a bridge across the gap — then press L for the load test', 6);
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= STEP) {
      tick(STEP);
      acc -= STEP;
    }
    render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(refreshHud, 500);
}
