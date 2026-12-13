// Canvas rendering for The Sunken Astrolabe. Everything is drawn with paths and
// gradients — no image assets — in three chamber palettes that sink from
// verdigris shallows to a violet deep. Unexplored stone stays dim (you can see
// the maze's bones), charted stone lights up, and a lantern glow follows the
// diver, so the board itself shows the map filling in.

import { cellKey } from "./maze.js";

export const PALETTES = [
  { name: "Verdigris Shallows", deep: "#06202b", floorA: "#1b6a7e", floorB: "#155668", wall: "#0d3a4a", wallTop: "#3d9db0", fog: "rgba(3,16,22,0.44)", accent: "#57d9c5" },
  { name: "Lapis Vault", deep: "#0a1a38", floorA: "#265584", floorB: "#1d4470", wall: "#122c52", wallTop: "#4d84c2", fog: "rgba(4,10,28,0.44)", accent: "#6fb7ff" },
  { name: "Violet Deep", deep: "#1c1033", floorA: "#4c3378", floorB: "#3d2766", wall: "#281847", wallTop: "#8460b8", fog: "rgba(12,5,26,0.44)", accent: "#c39bff" },
];

export function boardLayout(canvas, chamber) {
  const pad = 30;
  const cell = Math.min((canvas.width - pad * 2) / chamber.width, (canvas.height - pad * 2) / chamber.height);
  const w = cell * chamber.width, h = cell * chamber.height;
  return { ox: (canvas.width - w) / 2, oy: (canvas.height - h) / 2, cell, w, h };
}

export function cellCenter(layout, x, y) {
  return { px: layout.ox + (x + 0.5) * layout.cell, py: layout.oy + (y + 0.5) * layout.cell };
}

export function pixelToCell(layout, chamber, px, py) {
  const x = Math.floor((px - layout.ox) / layout.cell);
  const y = Math.floor((py - layout.oy) / layout.cell);
  return x < 0 || y < 0 || x >= chamber.width || y >= chamber.height ? null : { x, y };
}

function speckle(x, y, i) { // stable per-tile decoration, no stored state
  let h = (x * 374761393 + y * 668265263 + i * 974634211) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  return ((h * 1274126177) >>> 0) / 4294967296;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackdrop(ctx, canvas, palette, now) {
  const grad = ctx.createRadialGradient(canvas.width * 0.5, canvas.height * 0.38, 80, canvas.width * 0.5, canvas.height * 0.5, canvas.width * 0.75);
  grad.addColorStop(0, palette.floorB);
  grad.addColorStop(1, palette.deep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Faint astrolabe rings turning behind the stone.
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  for (let ring = 0; ring < 3; ring++) {
    ctx.save();
    ctx.rotate(now * 0.00002 * (ring % 2 ? -1 : 1) + ring);
    ctx.strokeStyle = `rgba(227,179,78,${0.10 - ring * 0.025})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 240 + ring * 95, 0, Math.PI * 2);
    ctx.stroke();
    for (let tick = 0; tick < 24; tick++) {
      const a = (tick / 24) * Math.PI * 2;
      const r0 = 240 + ring * 95;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * (r0 + (tick % 6 === 0 ? 14 : 7)), Math.sin(a) * (r0 + (tick % 6 === 0 ? 14 : 7)));
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  // Rising bubbles.
  ctx.fillStyle = "rgba(190,240,235,0.35)";
  for (let i = 0; i < 26; i++) {
    const bx = speckle(i, 7, 1) * canvas.width;
    const speed = 12 + speckle(i, 7, 2) * 22;
    const by = canvas.height - ((now * 0.001 * speed + speckle(i, 7, 3) * canvas.height) % (canvas.height + 30));
    ctx.beginPath();
    ctx.arc(bx + Math.sin(now * 0.001 + i) * 4, by, 1.4 + speckle(i, 7, 4) * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFloor(ctx, state, layout, palette) {
  const { chamber, explored } = state;
  const { ox, oy, cell } = layout;
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = palette.deep;
  roundRect(ctx, ox - 10, oy - 10, layout.w + 20, layout.h + 20, 16);
  ctx.fill();
  ctx.restore();
  for (const c of chamber.cells) {
    const seen = explored.has(cellKey(c.x, c.y));
    const x = ox + c.x * cell, y = oy + c.y * cell;
    ctx.fillStyle = (c.x + c.y) % 2 ? palette.floorA : palette.floorB;
    ctx.fillRect(x, y, cell + 0.5, cell + 0.5);
    if (seen) {
      ctx.fillStyle = "rgba(255,244,200,0.16)";
      ctx.fillRect(x, y, cell, cell);
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(x + speckle(c.x, c.y, i) * (cell - 3), y + speckle(c.x, c.y, i + 9) * (cell - 3), 2, 2);
      }
      if (speckle(c.x, c.y, 31) > 0.86) { // a sprig of sea-grass in charted stone
        ctx.strokeStyle = "rgba(87,217,165,0.75)";
        ctx.lineWidth = 1.6;
        for (let b = -1; b <= 1; b++) {
          ctx.beginPath();
          ctx.moveTo(x + cell / 2 + b * 3, y + cell - 4);
          ctx.quadraticCurveTo(x + cell / 2 + b * 5, y + cell * 0.62, x + cell / 2 + b * 7, y + cell * 0.45);
          ctx.stroke();
        }
      }
    }
  }
}

function drawWalls(ctx, state, layout, palette) {
  const { chamber, explored } = state;
  const { ox, oy, cell } = layout;
  const thick = Math.max(4.5, cell * 0.17);
  const segments = [];
  for (const c of chamber.cells) {
    const x = ox + c.x * cell, y = oy + c.y * cell;
    const seen = explored.has(cellKey(c.x, c.y));
    if (c.walls.n) segments.push([x, y, x + cell, y, seen]);
    if (c.walls.w) segments.push([x, y, x, y + cell, seen]);
    if (c.x === chamber.width - 1 && c.walls.e) segments.push([x + cell, y, x + cell, y + cell, seen]);
    if (c.y === chamber.height - 1 && c.walls.s) segments.push([x, y + cell, x + cell, y + cell, seen]);
  }
  ctx.lineCap = "round";
  for (const pass of [0, 1]) { // shadow pass, then lit cap
    for (const [x1, y1, x2, y2, seen] of segments) {
      ctx.strokeStyle = pass === 0 ? "rgba(0,0,0,0.5)" : seen ? palette.wallTop : palette.wall;
      ctx.lineWidth = pass === 0 ? thick + 2.5 : thick;
      ctx.beginPath();
      ctx.moveTo(x1, y1 + (pass === 0 ? 2.5 : 0));
      ctx.lineTo(x2, y2 + (pass === 0 ? 2.5 : 0));
      ctx.stroke();
    }
  }
  // Brass rivets where charted walls meet.
  ctx.fillStyle = "rgba(244,212,136,0.9)";
  for (const c of chamber.cells) {
    if (!explored.has(cellKey(c.x, c.y))) continue;
    if (speckle(c.x, c.y, 47) > 0.55) continue;
    ctx.beginPath();
    ctx.arc(ox + c.x * cell, oy + c.y * cell, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGate(ctx, gate, layout, now) {
  const a = cellCenter(layout, gate.ax, gate.ay);
  const b = cellCenter(layout, gate.bx, gate.by);
  const mx = (a.px + b.px) / 2, my = (a.py + b.py) / 2;
  const vertical = gate.ax !== gate.bx; // gate spans a vertical edge
  const len = layout.cell * 0.94;
  ctx.save();
  ctx.translate(mx, my);
  if (!vertical) ctx.rotate(Math.PI / 2);
  const lift = gate.open ? layout.cell * 0.34 : 0;
  ctx.fillStyle = gate.open ? "rgba(87,217,165,0.20)" : "rgba(255,122,92,0.18)";
  ctx.fillRect(-4.5, -len / 2, 9, len);
  ctx.strokeStyle = "#e3b34e";
  ctx.lineWidth = 2.6;
  for (let i = -2; i <= 2; i++) {
    const y = (i / 2) * (len / 2 - 3);
    ctx.beginPath();
    ctx.moveTo(-lift - 3, y);
    ctx.lineTo(-lift + 3, y);
    ctx.stroke();
  }
  ctx.strokeStyle = gate.open ? "#57d9a5" : "#ff7a5c";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-lift, -len / 2);
  ctx.lineTo(-lift, len / 2);
  ctx.stroke();
  // Ring medallion at the centre, pulsing as the shift approaches.
  const pulse = 1 + Math.sin(now * 0.006) * 0.12;
  ctx.fillStyle = "#f4d488";
  ctx.beginPath();
  ctx.arc(0, 0, 4.6 * pulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7a5410";
  ctx.beginPath();
  ctx.arc(0, 0, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawKey(ctx, px, py, cell, now, i) {
  const bob = Math.sin(now * 0.004 + i * 1.7) * cell * 0.06;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.rotate(-0.6);
  ctx.shadowColor = "rgba(244,212,136,0.95)";
  ctx.shadowBlur = 16;
  ctx.strokeStyle = "#f4c95c";
  ctx.lineWidth = Math.max(2.6, cell * 0.1);
  ctx.beginPath();
  ctx.arc(-cell * 0.14, 0, cell * 0.15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(cell * 0.3, 0);
  ctx.moveTo(cell * 0.2, 0);
  ctx.lineTo(cell * 0.2, cell * 0.13);
  ctx.moveTo(cell * 0.3, 0);
  ctx.lineTo(cell * 0.3, cell * 0.16);
  ctx.stroke();
  ctx.restore();
}

function drawShard(ctx, px, py, cell, now, i) {
  const bob = Math.sin(now * 0.005 + i * 2.3) * cell * 0.05;
  const r = cell * 0.17;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.shadowColor = "rgba(111,231,255,0.95)";
  ctx.shadowBlur = 14;
  const grad = ctx.createLinearGradient(0, -r, 0, r);
  grad.addColorStop(0, "#d8fbff");
  grad.addColorStop(1, "#2fb9d8");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.72, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.72, 0);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawExit(ctx, state, layout, now) {
  const { px, py } = cellCenter(layout, state.exit.x, state.exit.y);
  const cell = layout.cell;
  const unlocked = state.keysHeld >= state.keysTotal;
  ctx.save();
  ctx.translate(px, py);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, cell * 1.5);
  glow.addColorStop(0, unlocked ? "rgba(255,224,138,0.85)" : "rgba(255,180,92,0.45)");
  glow.addColorStop(1, "rgba(255,224,138,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, cell * 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Stone arch with a swirling doorway.
  ctx.strokeStyle = "#e3b34e";
  ctx.lineWidth = Math.max(3, cell * 0.11);
  ctx.beginPath();
  ctx.arc(0, cell * 0.08, cell * 0.34, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-cell * 0.34, cell * 0.08);
  ctx.lineTo(-cell * 0.34, cell * 0.42);
  ctx.moveTo(cell * 0.34, cell * 0.08);
  ctx.lineTo(cell * 0.34, cell * 0.42);
  ctx.stroke();
  const swirl = ctx.createRadialGradient(0, 0, 1, 0, 0, cell * 0.3);
  swirl.addColorStop(0, unlocked ? "#fff6d8" : "#8a6a35");
  swirl.addColorStop(1, unlocked ? "#f0a83e" : "#4c3a1c");
  ctx.fillStyle = swirl;
  ctx.beginPath();
  ctx.ellipse(0, cell * 0.1, cell * 0.26, cell * 0.32, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,246,216,0.8)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, cell * 0.1, cell * (0.13 + 0.03 * Math.sin(now * 0.005)), now * 0.003, now * 0.003 + 4.2);
  ctx.stroke();
  if (!unlocked) { // three chain links for three missing keys
    ctx.strokeStyle = "#c8d6d2";
    ctx.lineWidth = 2.4;
    for (let i = 0; i < state.keysTotal - state.keysHeld; i++) {
      const y = -cell * 0.12 + i * cell * 0.17;
      ctx.beginPath();
      ctx.moveTo(-cell * 0.3, y);
      ctx.lineTo(cell * 0.3, y + cell * 0.08);
      ctx.stroke();
    }
  }
  ctx.fillStyle = "#ffe9b8";
  ctx.font = `700 ${Math.max(9, cell * 0.3)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = "center";
  ctx.fillText("EXIT", 0, -cell * 0.42);
  ctx.restore();
}

function drawSentry(ctx, px, py, cell, now, i) {
  ctx.save();
  ctx.translate(px, py + Math.sin(now * 0.005 + i * 2) * cell * 0.05);
  ctx.shadowColor = "rgba(255,92,168,0.8)";
  ctx.shadowBlur = 15;
  const dome = ctx.createLinearGradient(0, -cell * 0.3, 0, cell * 0.2);
  dome.addColorStop(0, "#ffb3d9");
  dome.addColorStop(1, "#e84e9e");
  ctx.fillStyle = dome;
  ctx.beginPath();
  ctx.arc(0, 0, cell * 0.3, Math.PI, 0);
  ctx.quadraticCurveTo(cell * 0.3, cell * 0.16, cell * 0.16, cell * 0.12);
  ctx.quadraticCurveTo(0, cell * 0.2, -cell * 0.16, cell * 0.12);
  ctx.quadraticCurveTo(-cell * 0.3, cell * 0.16, -cell * 0.3, 0);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255,150,205,0.9)";
  ctx.lineWidth = 2.2;
  for (let t = -2; t <= 2; t++) {
    ctx.beginPath();
    ctx.moveTo(t * cell * 0.11, cell * 0.14);
    ctx.quadraticCurveTo(
      t * cell * 0.11 + Math.sin(now * 0.008 + t + i) * cell * 0.08, cell * 0.3,
      t * cell * 0.11 + Math.cos(now * 0.007 + t) * cell * 0.06, cell * 0.44);
    ctx.stroke();
  }
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(-cell * 0.11, -cell * 0.08, cell * 0.075, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cell * 0.11, -cell * 0.08, cell * 0.075, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#33102a";
  ctx.beginPath(); ctx.arc(-cell * 0.11, -cell * 0.06, cell * 0.038, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(cell * 0.11, -cell * 0.06, cell * 0.038, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawDiver(ctx, px, py, cell, now, facing, invulnerable) {
  ctx.save();
  ctx.translate(px, py + Math.sin(now * 0.006) * cell * 0.04);
  if (invulnerable && Math.floor(now / 110) % 2 === 0) ctx.globalAlpha = 0.45;
  // Lantern glow.
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, cell * 1.7);
  glow.addColorStop(0, "rgba(255,226,150,0.5)");
  glow.addColorStop(1, "rgba(255,226,150,0)");
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, cell * 1.7, 0, Math.PI * 2); ctx.fill();
  // Flippers.
  ctx.fillStyle = "#ffd166";
  const kick = Math.sin(now * 0.014) * cell * 0.07;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * cell * 0.13, cell * 0.34);
    ctx.rotate(side * 0.5 + kick * side * 0.04);
    ctx.beginPath();
    ctx.ellipse(0, cell * 0.12, cell * 0.09, cell * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // Coral suit body.
  ctx.fillStyle = "#ff7a5c";
  roundRect(ctx, -cell * 0.19, -cell * 0.02, cell * 0.38, cell * 0.42, cell * 0.16);
  ctx.fill();
  ctx.fillStyle = "#e85a3e";
  roundRect(ctx, -cell * 0.19, cell * 0.22, cell * 0.38, cell * 0.1, cell * 0.05);
  ctx.fill();
  // Arms reaching toward the facing direction.
  ctx.strokeStyle = "#ff7a5c";
  ctx.lineWidth = cell * 0.11;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * cell * 0.18, cell * 0.08);
    ctx.lineTo(side * cell * 0.3 + facing.x * cell * 0.1, cell * 0.26 + facing.y * cell * 0.06);
    ctx.stroke();
  }
  // Brass helmet with a glass porthole.
  ctx.shadowColor = "rgba(244,212,136,0.9)";
  ctx.shadowBlur = 12;
  const brass = ctx.createRadialGradient(-cell * 0.1, -cell * 0.3, 2, 0, -cell * 0.16, cell * 0.34);
  brass.addColorStop(0, "#ffe9ae");
  brass.addColorStop(0.6, "#e3b34e");
  brass.addColorStop(1, "#9a6d1e");
  ctx.fillStyle = brass;
  ctx.beginPath();
  ctx.arc(0, -cell * 0.16, cell * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#bfeef5";
  ctx.beginPath();
  ctx.arc(facing.x * cell * 0.05, -cell * 0.16 + facing.y * cell * 0.04, cell * 0.19, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#173f4d";
  ctx.beginPath();
  ctx.arc(facing.x * cell * 0.08 - cell * 0.06, -cell * 0.18 + facing.y * cell * 0.05, cell * 0.035, 0, Math.PI * 2);
  ctx.arc(facing.x * cell * 0.08 + cell * 0.06, -cell * 0.18 + facing.y * cell * 0.05, cell * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#173f4d";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(facing.x * cell * 0.08, -cell * 0.12 + facing.y * cell * 0.05, cell * 0.07, 0.25, Math.PI - 0.25);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath();
  ctx.ellipse(-cell * 0.12, -cell * 0.3, cell * 0.07, cell * 0.04, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawBoard(ctx, canvas, state, now) {
  const palette = PALETTES[state.chamberIndex % PALETTES.length];
  const layout = boardLayout(canvas, state.chamber);
  drawBackdrop(ctx, canvas, palette, now);
  drawFloor(ctx, state, layout, palette);
  // Start dock.
  const start = cellCenter(layout, state.start.x, state.start.y);
  ctx.strokeStyle = "rgba(244,212,136,0.75)";
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(start.px, start.py, layout.cell * 0.36, now * 0.001, now * 0.001 + Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  drawExit(ctx, state, layout, now);
  state.shards.forEach((s, i) => {
    if (s.taken) return;
    const p = cellCenter(layout, s.x, s.y);
    drawShard(ctx, p.px, p.py, layout.cell, now, i);
  });
  state.keys.forEach((k, i) => {
    if (k.taken) return;
    const p = cellCenter(layout, k.x, k.y);
    drawKey(ctx, p.px, p.py, layout.cell, now, i);
  });
  drawWalls(ctx, state, layout, palette);
  for (const gate of state.gates) drawGate(ctx, gate, layout, now);
  // Hint trail.
  if (state.hintPath && now < state.hintUntil) {
    ctx.strokeStyle = "rgba(255,224,138,0.95)";
    ctx.lineWidth = 3.4;
    ctx.setLineDash([2, 9]);
    ctx.lineCap = "round";
    ctx.beginPath();
    const from = cellCenter(layout, state.player.x, state.player.y);
    ctx.moveTo(from.px, from.py);
    for (const step of state.hintPath) {
      const p = cellCenter(layout, step.x, step.y);
      ctx.lineTo(p.px, p.py);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  state.sentries.forEach((s, i) => {
    const px = layout.ox + (s.px + 0.5) * layout.cell;
    const py = layout.oy + (s.py + 0.5) * layout.cell;
    drawSentry(ctx, px, py, layout.cell, now, i);
  });
  const playerPx = layout.ox + (state.player.px + 0.5) * layout.cell;
  const playerPy = layout.oy + (state.player.py + 0.5) * layout.cell;
  drawDiver(ctx, playerPx, playerPy, layout.cell, now, state.player.facing, now < state.invulnerableUntil);
  // Fog of the uncharted, with a lantern hole around the diver.
  ctx.save();
  ctx.beginPath();
  ctx.rect(layout.ox - 10, layout.oy - 10, layout.w + 20, layout.h + 20);
  const hole = ctx.createRadialGradient(playerPx, playerPy, layout.cell * 0.6, playerPx, playerPy, layout.cell * 3.4);
  hole.addColorStop(0, "rgba(0,0,0,0)");
  hole.addColorStop(1, palette.fog);
  ctx.fillStyle = hole;
  ctx.fill();
  ctx.restore();
  // Particles and floating labels.
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(layout.ox + (p.x + 0.5) * layout.cell, layout.oy + (p.y + 0.5) * layout.cell, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = `700 17px "Trebuchet MS", sans-serif`;
  ctx.textAlign = "center";
  for (const f of state.floaters) {
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, layout.ox + (f.x + 0.5) * layout.cell, layout.oy + (f.y + 0.5) * layout.cell - (1 - f.life) * 34);
  }
  ctx.globalAlpha = 1;
  if (state.flashUntil > now) {
    ctx.fillStyle = `rgba(255,92,140,${0.22 * (state.flashUntil - now) / 350})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  return layout;
}

export function drawMinimap(ctx, canvas, state, now) {
  const palette = PALETTES[state.chamberIndex % PALETTES.length];
  const { chamber, explored } = state;
  ctx.fillStyle = "#04161f";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cell = Math.min(canvas.width / chamber.width, canvas.height / chamber.height);
  const ox = (canvas.width - cell * chamber.width) / 2;
  const oy = (canvas.height - cell * chamber.height) / 2;
  for (const c of chamber.cells) {
    if (!explored.has(cellKey(c.x, c.y))) continue;
    ctx.fillStyle = (c.x + c.y) % 2 ? palette.wallTop : palette.floorA;
    ctx.fillRect(ox + c.x * cell, oy + c.y * cell, cell - 0.5, cell - 0.5);
  }
  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const k of state.keys) if (!k.taken && explored.has(cellKey(k.x, k.y))) dot(k.x, k.y, "#f4c95c", 3);
  // The exit beacon always shows: a way out worth finding.
  const pulse = 3 + Math.sin(now * 0.008) * 1.2;
  ctx.strokeStyle = "#ffe08a";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(ox + (state.exit.x + 0.5) * cell, oy + (state.exit.y + 0.5) * cell, pulse + 2.5, 0, Math.PI * 2);
  ctx.stroke();
  dot(state.exit.x, state.exit.y, "#ffe08a", 2.6);
  dot(state.player.x, state.player.y, "#ff7a5c", 3.6);
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(ox + (state.player.x + 0.5) * cell, oy + (state.player.y + 0.5) * cell, 3.6, 0, Math.PI * 2);
  ctx.stroke();
}
