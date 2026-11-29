// render.js — everything the player sees, drawn on one canvas. No images:
// the sky, hills, cliffs, parts and effects are all drawn from shapes, so
// the game ships no asset files at all. Beam colour shows stress: wood
// brown at rest, glowing red as a beam nears its breaking strain, so the
// player can see a structure about to fail before it does.

export const WORLD_W = 1280;
export const WORLD_H = 720;
export const GROUND_Y = 700;
export const CLIFF_Y = 560;
export const GAP_LEFT = 520;
export const GAP_RIGHT = 760;
export const TOWER_LINE_Y = 200;

function skyGradient(ctx) {
  const g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  g.addColorStop(0, '#7ec3ee');
  g.addColorStop(0.55, '#a8d8f5');
  g.addColorStop(1, '#e8f4fb');
  return g;
}

function drawSky(ctx, time) {
  ctx.fillStyle = skyGradient(ctx);
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // Sun.
  ctx.fillStyle = '#ffd94d';
  ctx.beginPath();
  ctx.arc(1120, 90, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 217, 77, 0.25)';
  ctx.beginPath();
  ctx.arc(1120, 90, 62, 0, Math.PI * 2);
  ctx.fill();
  // Slow clouds, drifting on sim time so screenshots stay deterministic.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  const clouds = [
    [140, 110, 1.0], [520, 70, 0.7], [860, 150, 0.85], [300, 210, 0.6],
  ];
  for (const [cx, cy, s] of clouds) {
    const x = ((cx + time * 6) % (WORLD_W + 240)) - 120;
    ctx.beginPath();
    ctx.ellipse(x, cy, 62 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 40 * s, cy + 6 * s, 44 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 42 * s, cy + 7 * s, 40 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#8fb98a';
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y);
  ctx.quadraticCurveTo(260, 520, 560, GROUND_Y);
  ctx.quadraticCurveTo(860, 500, 1280, GROUND_Y);
  ctx.closePath();
  ctx.fill();
}

function drawGround(ctx) {
  // Pit floor.
  ctx.fillStyle = '#6b5a44';
  ctx.fillRect(0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y);
  ctx.fillStyle = '#7d6b52';
  ctx.fillRect(GAP_LEFT, CLIFF_Y, GAP_RIGHT - GAP_LEFT, GROUND_Y - CLIFF_Y);
  // Cliffs.
  ctx.fillStyle = '#8a7a63';
  ctx.fillRect(0, CLIFF_Y, GAP_LEFT, GROUND_Y - CLIFF_Y);
  ctx.fillRect(GAP_RIGHT, CLIFF_Y, WORLD_W - GAP_RIGHT, GROUND_Y - CLIFF_Y);
  // Grass caps.
  ctx.fillStyle = '#5da24a';
  ctx.fillRect(0, CLIFF_Y - 6, GAP_LEFT, 10);
  ctx.fillRect(GAP_RIGHT, CLIFF_Y - 6, WORLD_W - GAP_RIGHT, 10);
  ctx.fillRect(0, GROUND_Y - 4, WORLD_W, 8);
  // Rock speckles, placed by a fixed pattern so the scene is stable.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
  for (let i = 0; i < 46; i++) {
    const x = (i * 173) % 1280;
    const y = CLIFF_Y + 18 + ((i * 97) % 110);
    ctx.fillRect(x, y, 7, 5);
  }
  // The star's perch on the right cliff.
  ctx.fillStyle = '#9c8a6d';
  ctx.fillRect(1040, 460, 80, 8);
  ctx.fillRect(1072, 468, 16, CLIFF_Y - 468);
}

function drawChallengeMarks(ctx, game) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = 'bold 15px system-ui, sans-serif';
  // Tower line.
  ctx.strokeStyle = 'rgba(229, 115, 115, 0.85)';
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(60, TOWER_LINE_Y);
  ctx.lineTo(1220, TOWER_LINE_Y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#c62828';
  ctx.fillText('TOWER LINE — build above this', 640, TOWER_LINE_Y - 10);
  // Gap label.
  ctx.fillStyle = 'rgba(60, 60, 60, 0.9)';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('BRIDGE GAP — span it, then press Load Test (L)', 640, 640);
  ctx.fillText('STAR PERCH — knock the star down', 1080, 445);
  // Load-test progress: a marker showing how far the cart got.
  if (game.challenge.loadTest) {
    ctx.fillStyle = '#1565c0';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText('LOAD TEST RUNNING — cart crossing…', 640, 96);
  }
  ctx.restore();
}

function drawGrid(ctx, game) {
  if (game.mode !== 'build') return;
  ctx.fillStyle = 'rgba(30, 60, 90, 0.18)';
  const step = game.gridSnap ? 20 : 40;
  for (let x = 20; x < WORLD_W; x += step) {
    for (let y = 20; y < GROUND_Y; y += step) {
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
}

function beamColor(strain, breakStrain) {
  const t = Math.min(1, Math.abs(strain) / breakStrain);
  const r = Math.round(169 + (224 - 169) * t);
  const g = Math.round(116 - 116 * t * 0.7);
  const b = Math.round(63 - 63 * t * 0.8);
  return `rgb(${r},${g},${b})`;
}

function drawConstraints(ctx, world) {
  for (const c of world.constraints) {
    const { a, b } = c;
    if (c.type === 'rope') {
      ctx.strokeStyle = '#b89a6a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 + 6;
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
      ctx.stroke();
    } else if (c.type === 'spring') {
      ctx.strokeStyle = '#e8b93c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const coils = 7;
      ctx.moveTo(a.x, a.y);
      for (let i = 1; i < coils; i++) {
        const t = i / coils;
        const off = (i % 2 === 0 ? 1 : -1) * 7;
        ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
      }
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (c.type === 'beam') {
      ctx.strokeStyle = beamColor(c.strain, c.breakStrain);
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      // Wood grain.
      ctx.strokeStyle = 'rgba(90, 55, 20, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // Struts and axles are drawn as part of their blocks and carts.
  }
}

function drawBlocks(ctx, world) {
  // Group block-corner particles into quads by their shared struts.
  const seen = new Set();
  for (const c of world.constraints) {
    if (c.type !== 'strut') continue;
    if (seen.has(c)) continue;
    seen.add(c);
  }
  // Draw each block by finding its 4 corners through strut links.
  const corners = world.particles.filter((p) => p.kind === 'block');
  const drawn = new Set();
  for (const p of corners) {
    if (drawn.has(p)) continue;
    // Collect the quad: neighbours linked by struts.
    const quad = [p];
    const stack = [p];
    while (stack.length && quad.length < 4) {
      const cur = stack.pop();
      for (const c of world.constraints) {
        if (c.type !== 'strut') continue;
        const other = c.a === cur ? c.b : c.b === cur ? c.a : null;
        if (other && other.kind === 'block' && !quad.includes(other)) {
          quad.push(other);
          stack.push(other);
        }
      }
    }
    if (quad.length === 4) {
      for (const q of quad) drawn.add(q);
      // Order corners around their centre for a clean quad.
      const cx = quad.reduce((s, q) => s + q.x, 0) / 4;
      const cy = quad.reduce((s, q) => s + q.y, 0) / 4;
      const ordered = [...quad].sort(
        (u, v) => Math.atan2(u.y - cy, u.x - cx) - Math.atan2(v.y - cy, v.x - cx),
      );
      ctx.fillStyle = '#7d9bbd';
      ctx.strokeStyle = '#4a6a8c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ordered[0].x, ordered[0].y);
      for (let i = 1; i < 4; i++) ctx.lineTo(ordered[i].x, ordered[i].y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Rivets.
      ctx.fillStyle = '#3d5a78';
      for (const q of ordered) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Cross brace.
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ordered[0].x, ordered[0].y);
      ctx.lineTo(ordered[2].x, ordered[2].y);
      ctx.moveTo(ordered[1].x, ordered[1].y);
      ctx.lineTo(ordered[3].x, ordered[3].y);
      ctx.stroke();
    }
  }
}

function drawParticle(ctx, p, time) {
  if (p.kind === 'block') return; // drawn as quads above
  if (p.kind === 'joint') {
    ctx.fillStyle = '#5d4037';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d7ccc8';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (p.kind === 'wheel') {
    const angle = p.x / p.r;
    ctx.fillStyle = '#2e3138';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#14161a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#9aa0ab';
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const a = angle + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a) * (p.r - 3), p.y + Math.sin(a) * (p.r - 3));
      ctx.stroke();
    }
    ctx.fillStyle = '#c8ccd4';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (p.kind === 'weight') {
    ctx.fillStyle = '#4a4f57';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#22252a';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#c8ccd4';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('5t', p.x, p.y + 1);
    return;
  }
  if (p.kind === 'star') {
    ctx.fillStyle = '#f5c542';
    ctx.strokeStyle = '#b8860b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? p.r : p.r * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const x = p.x + Math.cos(a) * r;
      const y = p.y + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    return;
  }
  // Ball.
  ctx.fillStyle = p.color || '#e05252';
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(p.x - p.r * 0.3, p.y - p.r * 0.35, p.r * 0.25, 0, Math.PI * 2);
  ctx.fill();
}

function drawThrusters(ctx, world, playing) {
  if (!world.thrusters) return;
  for (const t of world.thrusters) {
    const p = t.particle;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(t.angle + Math.PI / 2);
    ctx.fillStyle = '#e65100';
    ctx.beginPath();
    ctx.moveTo(-9, 0);
    ctx.lineTo(9, 0);
    ctx.lineTo(6, 12);
    ctx.lineTo(-6, 12);
    ctx.closePath();
    ctx.fill();
    if (playing) {
      const flick = 14 + Math.sin(world.time * 31 + p.x) * 5;
      ctx.fillStyle = 'rgba(255, 167, 38, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-5, 12);
      ctx.lineTo(5, 12);
      ctx.lineTo(0, 12 + flick + 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawPins(ctx, world) {
  if (!world.pins) return;
  for (const p of world.pins) {
    ctx.strokeStyle = '#37474f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(p.x - 7, p.y - 7);
    ctx.lineTo(p.x + 7, p.y + 7);
    ctx.moveTo(p.x + 7, p.y - 7);
    ctx.lineTo(p.x - 7, p.y + 7);
    ctx.stroke();
  }
}

function drawEffects(ctx, game) {
  for (const fx of game.fx) {
    const life = fx.life / fx.maxLife;
    if (fx.kind === 'ring') {
      ctx.strokeStyle = `rgba(255, 120, 40, ${life})`;
      ctx.lineWidth = 4 * life + 1;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.size * (1 - life) + 8, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.globalAlpha = Math.max(0, life);
      ctx.fillStyle = fx.color;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, fx.size * (0.5 + life * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

function drawDragPreview(ctx, game) {
  const d = game.drag;
  if (!d) return;
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#1565c0';
  ctx.lineWidth = 3;
  if (d.tool === 'beam' || d.tool === 'spring' || d.tool === 'rope') {
    ctx.beginPath();
    ctx.moveTo(d.x1, d.y1);
    ctx.lineTo(d.x2, d.y2);
    ctx.stroke();
    ctx.fillStyle = '#1565c0';
    ctx.beginPath();
    ctx.arc(d.x1, d.y1, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(d.x2, d.y2, 5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeRect(d.x - 30, d.y - 30, 60, 60);
  }
  ctx.restore();
  if (game.hover) {
    ctx.fillStyle = 'rgba(21, 101, 192, 0.15)';
    ctx.beginPath();
    ctx.arc(game.hover.x, game.hover.y, 14, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBanner(ctx, game) {
  const b = game.banner;
  if (!b) return;
  ctx.save();
  ctx.textAlign = 'center';
  const w = 560;
  const x = (WORLD_W - w) / 2;
  const y = 150;
  ctx.fillStyle = 'rgba(20, 30, 45, 0.88)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, 104, 14);
  ctx.fill();
  ctx.strokeStyle = '#ffd94d';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffd94d';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText(b.text, WORLD_W / 2, y + 48);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText(b.sub || '', WORLD_W / 2, y + 84);
  ctx.restore();
}

export function draw(ctx, game) {
  const world = game.world;
  drawSky(ctx, world.time);
  drawGround(ctx);
  drawChallengeMarks(ctx, game);
  drawGrid(ctx, game);
  drawConstraints(ctx, world);
  drawBlocks(ctx, world);
  for (const p of world.particles) drawParticle(ctx, p, world.time);
  drawThrusters(ctx, world, game.mode === 'play');
  drawPins(ctx, world);
  drawEffects(ctx, game);
  drawDragPreview(ctx, game);
  drawBanner(ctx, game);
}
