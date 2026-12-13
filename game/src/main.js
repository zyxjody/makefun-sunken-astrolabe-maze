// The Sunken Astrolabe — game logic and wiring.
//
// Three procedurally charted chambers, three brass keys apiece, jelly sentries
// on patrol, and portcullises that rise and fall every fourteen steps as the
// astrolabe rings turn. Swim with WASD/arrows, click any tile to chart a
// course there, or use the touch pad. The map fills in as you explore.

import { makeRng } from "./rng.js";
import {
  generateChamber, findPath, distancesFrom, placePrizes, farthestCell,
  chooseGates, closedGateSet, cellKey, edgeKey,
} from "./maze.js";
import { drawBoard, drawMinimap, pixelToCell, boardLayout, PALETTES } from "./render.js";
import { SoundKit } from "./audio.js";

const CHAMBERS = [
  { width: 21, height: 15, braid: 0.13, gates: 5, shards: 6 },
  { width: 25, height: 17, braid: 0.12, gates: 7, shards: 8 },
  { width: 29, height: 19, braid: 0.11, gates: 9, shards: 10 },
];
const DIFFICULTIES = {
  calm: { sentries: 1, sentryMs: 620, lantern: 3 },
  standard: { sentries: 2, sentryMs: 500, lantern: 2 },
  tempest: { sentries: 3, sentryMs: 400, lantern: 2 },
};
const RING_PERIOD = 14; // steps between astrolabe shifts
const STEP_MS = 104;    // swim tween per tile

const $ = (id) => document.getElementById(id);
const board = $("board");
const minimap = $("minimap");
const bctx = board.getContext("2d");
const mctx = minimap.getContext("2d");
const sound = new SoundKit();
const params = new URLSearchParams(location.search);

const state = {
  mode: "title", // title | playing | paused | clear | victory
  difficulty: "standard",
  seed: params.get("seed") || String(Math.floor(Math.random() * 1e9)),
  chamberIndex: 0,
  chamber: null, gates: [], keys: [], shards: [], sentries: [],
  start: { x: 0, y: 0 }, exit: { x: 0, y: 0 },
  player: { x: 0, y: 0, px: 0, py: 0, facing: { x: 1, y: 0 } },
  explored: new Set(),
  keysHeld: 0, keysTotal: 3,
  steps: 0, score: 0, ringIn: RING_PERIOD,
  startedAt: null, penaltyMs: 0, pausedAt: null, frozenElapsed: null,
  parSeconds: 90,
  moveQueue: [], moving: null, destination: null,
  hintPath: null, hintUntil: 0, hintsUsed: 0,
  invulnerableUntil: 0, flashUntil: 0,
  particles: [], floaters: [],
  snapshot: { score: 0, steps: 0, timeMs: 0 },
  totals: { steps: 0, timeMs: 0, shards: 0, stings: 0 },
  staged: false,
  layout: null,
};

let toastTimer = null;
function toast(text, ms = 2600) {
  const el = $("toast");
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

function formatTime(ms) {
  const total = Math.max(0, ms) / 1000;
  const m = Math.floor(total / 60);
  const s = total - m * 60;
  return String(m).padStart(2, "0") + ":" + s.toFixed(1).padStart(4, "0");
}

function elapsedMs(now) {
  if (state.frozenElapsed !== null) return state.frozenElapsed;
  if (state.startedAt === null) return state.penaltyMs;
  const end = state.mode === "paused" && state.pausedAt ? state.pausedAt : now;
  return end - state.startedAt + state.penaltyMs;
}

function closedGates() { return closedGateSet(state.gates); }

function reveal(cx, cy) {
  const r = DIFFICULTIES[state.difficulty].lantern;
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (state.chamber.at(x, y) && Math.abs(x - cx) + Math.abs(y - cy) <= r + 1) {
        state.explored.add(cellKey(x, y));
      }
    }
  }
}

function chartedPercent() {
  return Math.round((state.explored.size / state.chamber.cells.length) * 100);
}

// Greedy key-tour length, used for par time and star ratings.
function routeLength() {
  let at = state.start, total = 0;
  const remaining = state.keys.map((k) => ({ x: k.x, y: k.y }));
  while (remaining.length) {
    const dist = distancesFrom(state.chamber, at.x, at.y, null);
    remaining.sort((a, b) => (dist.get(cellKey(a.x, a.y)) ?? 1e9) - (dist.get(cellKey(b.x, b.y)) ?? 1e9));
    const next = remaining.shift();
    total += dist.get(cellKey(next.x, next.y)) ?? 0;
    at = next;
  }
  const dist = distancesFrom(state.chamber, at.x, at.y, null);
  return total + (dist.get(cellKey(state.exit.x, state.exit.y)) ?? 0);
}

function makeSentries(rng, count) {
  const sentries = [];
  const far = placePrizes(rng, state.chamber, state.start, count * 2, [state.exit, ...state.keys]);
  for (let i = 0; i < count; i++) {
    const a = far[i * 2] || state.exit;
    const b = far[i * 2 + 1] || state.start;
    const path = findPath(state.chamber, a.x, a.y, b.x, b.y, null) || [];
    sentries.push({
      x: a.x, y: a.y, px: a.x, py: a.y,
      home: a, far: b, path: [a, ...path], index: 0, direction: 1,
      nextMoveAt: performance.now() + 700 + i * 350,
    });
  }
  return sentries;
}

function setupChamber(index) {
  const cfg = CHAMBERS[index];
  const rng = makeRng(state.seed + ":chamber:" + index);
  state.chamberIndex = index;
  state.chamber = generateChamber(rng, cfg.width, cfg.height, cfg.braid);
  state.start = { x: 0, y: cfg.height - 1 };
  state.keys = placePrizes(rng, state.chamber, state.start, 3, [state.start])
    .map((p) => ({ ...p, taken: false }));
  state.exit = farthestCell(state.chamber, state.start, state.keys);
  state.shards = placePrizes(rng, state.chamber, state.start, cfg.shards, [state.start, state.exit, ...state.keys])
    .map((p) => ({ ...p, taken: false }));
  state.gates = chooseGates(rng, state.chamber, cfg.gates);
  state.sentries = makeSentries(rng, DIFFICULTIES[state.difficulty].sentries);
  state.player = { x: state.start.x, y: state.start.y, px: state.start.x, py: state.start.y, facing: { x: 1, y: 0 } };
  state.explored = new Set();
  reveal(state.start.x, state.start.y);
  state.keysHeld = 0;
  state.keysTotal = 3;
  state.steps = 0;
  state.ringIn = RING_PERIOD;
  state.startedAt = null;
  state.penaltyMs = 0;
  state.pausedAt = null;
  state.frozenElapsed = null;
  state.moveQueue = [];
  state.moving = null;
  state.destination = null;
  state.hintPath = null;
  state.hintsUsed = 0;
  state.particles = [];
  state.floaters = [];
  state.parSeconds = Math.round(routeLength() * 0.46 + 16);
  updateObjective();
}

function updateObjective() {
  const el = $("objective");
  if (state.keysHeld < state.keysTotal) {
    el.textContent = `${PALETTES[state.chamberIndex].name}: find ${state.keysTotal - state.keysHeld} more brass key${state.keysTotal - state.keysHeld === 1 ? "" : "s"}, then reach the glowing exit arch.`;
  } else {
    el.textContent = "The arch is unchained — swim for the EXIT!";
  }
}

function burst(x, y, color, count = 16) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    state.particles.push({
      x, y, vx: Math.cos(a) * 0.02, vy: Math.sin(a) * 0.02 - 0.008,
      size: 2 + Math.random() * 2.6, color, life: 1,
    });
  }
}

function floater(x, y, text, color = "#ffe9b8") {
  state.floaters.push({ x, y, text, color, life: 1 });
}

function shiftRings(now) {
  for (const gate of state.gates) gate.open = !gate.open;
  state.ringIn = RING_PERIOD;
  sound.gateShift();
  toast("The astrolabe rings turn — portcullises rise and fall!");
  for (const gate of state.gates) {
    burst((gate.ax + gate.bx) / 2, (gate.ay + gate.by) / 2, gate.open ? "#57d9a5" : "#ff7a5c", 7);
  }
  // Re-chart any queued course under the new gate positions.
  if (state.destination && state.mode === "playing") {
    const path = findPath(state.chamber, state.player.x, state.player.y,
      state.destination.x, state.destination.y, closedGates());
    state.moveQueue = path || [];
    if (!path) { state.destination = null; toast("That course is sealed for now — the rings will turn again."); }
  }
}

function sting(now) {
  state.totals.stings++;
  state.penaltyMs += 8000;
  state.flashUntil = now + 350;
  state.invulnerableUntil = now + 2600;
  sound.sting();
  floater(state.player.x, state.player.y, "+8s sting!", "#ff9ec4");
  toast("A sentry stings you back to the dock — +8 seconds.");
  state.player.x = state.start.x;
  state.player.y = state.start.y;
  state.player.px = state.start.x;
  state.player.py = state.start.y;
  state.moveQueue = [];
  state.moving = null;
  state.destination = null;
  reveal(state.start.x, state.start.y);
}

function checkSentryCatch(now) {
  if (state.mode !== "playing" || state.staged || now < state.invulnerableUntil) return;
  for (const s of state.sentries) {
    if (s.x === state.player.x && s.y === state.player.y) { sting(now); return; }
  }
}

function onArrive(now) {
  const { x, y } = state.player;
  state.steps++;
  reveal(x, y);
  sound.step();
  for (const shard of state.shards) {
    if (!shard.taken && shard.x === x && shard.y === y) {
      shard.taken = true;
      state.totals.shards++;
      state.score += 100;
      sound.shard();
      burst(x, y, "#6fe7ff", 12);
      floater(x, y, "+100 shard", "#aeefff");
    }
  }
  for (const key of state.keys) {
    if (!key.taken && key.x === x && key.y === y) {
      key.taken = true;
      state.keysHeld++;
      state.score += 250;
      sound.key();
      burst(x, y, "#f4c95c", 20);
      floater(x, y, `Key ${state.keysHeld} of ${state.keysTotal}!`, "#ffe9b8");
      if (state.keysHeld === state.keysTotal) {
        sound.unlock();
        toast("All three keys — the exit arch swings open!");
      } else {
        toast(`Brass key ${state.keysHeld} of ${state.keysTotal} in hand.`);
      }
      updateObjective();
    }
  }
  if (x === state.exit.x && y === state.exit.y) {
    if (state.keysHeld >= state.keysTotal) { clearChamber(now); return; }
    toast(`The arch is chained — ${state.keysTotal - state.keysHeld} key${state.keysTotal - state.keysHeld === 1 ? "" : "s"} still missing.`);
    sound.bump();
  }
  state.ringIn--;
  if (state.ringIn <= 0) shiftRings(now);
  checkSentryCatch(now);
}

function beginStep(next, now) {
  state.moving = {
    fromX: state.player.x, fromY: state.player.y,
    toX: next.x, toY: next.y, startedAt: now,
  };
  state.player.facing = { x: Math.sign(next.x - state.player.x), y: Math.sign(next.y - state.player.y) };
  if (state.startedAt === null && !state.staged) state.startedAt = now;
}

function tryStep(dx, dy) {
  if (state.mode !== "playing" || state.moving) return false;
  const nx = state.player.x + dx, ny = state.player.y + dy;
  const cell = state.chamber.at(state.player.x, state.player.y);
  const wall = dx === 1 ? "e" : dx === -1 ? "w" : dy === 1 ? "s" : "n";
  state.player.facing = { x: dx, y: dy };
  if (!state.chamber.at(nx, ny) || cell.walls[wall] ||
      closedGates().has(edgeKey(state.player.x, state.player.y, nx, ny))) {
    sound.bump();
    return false;
  }
  state.moveQueue = [];
  state.destination = null;
  beginStep({ x: nx, y: ny }, performance.now());
  return true;
}

function chartCourseTo(gx, gy) {
  if (state.mode !== "playing") return;
  const path = findPath(state.chamber, state.player.x, state.player.y, gx, gy, closedGates());
  if (!path) { toast("No open course there — wait for the rings to turn."); sound.bump(); return; }
  if (!path.length) return;
  state.destination = { x: gx, y: gy };
  state.moveQueue = path;
  sound.tone(659.3, { type: "triangle", seconds: 0.14, gain: 0.07 });
}

function useHint() {
  if (state.mode !== "playing") return;
  const targets = state.keys.filter((k) => !k.taken);
  const goal = targets.length
    ? targets.sort((a, b) =>
        (distancesFrom(state.chamber, state.player.x, state.player.y, closedGates()).get(cellKey(a.x, a.y)) ?? 1e9) -
        (distancesFrom(state.chamber, state.player.x, state.player.y, closedGates()).get(cellKey(b.x, b.y)) ?? 1e9))[0]
    : state.exit;
  const path = findPath(state.chamber, state.player.x, state.player.y, goal.x, goal.y, closedGates());
  if (!path) { toast("The chart shows no open course just now."); return; }
  state.hintPath = path;
  state.hintUntil = performance.now() + 3200;
  state.hintsUsed++;
  state.penaltyMs += 4000;
  floater(state.player.x, state.player.y, "+4s hint", "#ffe9b8");
  sound.tone(880, { type: "triangle", seconds: 0.25, gain: 0.1 });
  toast(targets.length ? "A golden thread to the nearest key (+4s)." : "A golden thread to the exit (+4s).");
}

function starsFor(elapsed) {
  const par = state.parSeconds * 1000;
  if (elapsed <= par * 0.8) return 3;
  if (elapsed <= par * 1.25) return 2;
  return 1;
}

function showOverlay({ eyebrow, title, body, extra = "", button, showDifficulty = false }) {
  $("ov-eyebrow").textContent = eyebrow;
  $("ov-title").textContent = title;
  $("ov-body").textContent = body;
  $("ov-extra").innerHTML = extra;
  $("btn-start").textContent = button;
  $("difficulty").style.display = showDifficulty ? "grid" : "none";
  $("overlay").classList.remove("hidden");
}

function hideOverlay() { $("overlay").classList.add("hidden"); }

function resultGrid(rows) {
  return `<div class="result-grid">${rows.map(([label, value]) =>
    `<div><span>${label}</span><strong>${value}</strong></div>`).join("")}</div>`;
}

function clearChamber(now) {
  const elapsed = elapsedMs(now);
  const bonus = Math.max(0, Math.round((state.parSeconds * 1000 - elapsed) / 100));
  state.score += 500 + bonus;
  state.totals.steps += state.steps;
  state.totals.timeMs += elapsed;
  sound.fanfare();
  burst(state.exit.x, state.exit.y, "#ffe08a", 42);
  const stars = starsFor(elapsed);
  const starText = "★".repeat(stars) + "☆".repeat(3 - stars);
  if (state.chamberIndex >= CHAMBERS.length - 1) {
    state.mode = "victory";
    const best = saveBest(state.totals.timeMs);
    showOverlay({
      eyebrow: "ALL THREE CHAMBERS CHARTED",
      title: "You surface with the astrolabe!",
      body: best
        ? "A new best crossing for this device. The rings settle, the sentries drift off, and the chart is yours."
        : "The rings settle, the sentries drift off, and the chart is yours.",
      extra: `<div class="stars">${starText}</div>` + resultGrid([
        ["TOTAL TIME", formatTime(state.totals.timeMs)],
        ["STEPS", state.totals.steps],
        ["SHARDS", state.totals.shards],
        ["SCORE", state.score],
      ]),
      button: "Dive again",
      showDifficulty: true,
    });
  } else {
    state.mode = "clear";
    showOverlay({
      eyebrow: PALETTES[state.chamberIndex].name.toUpperCase() + " CLEARED",
      title: "Through the arch!",
      body: `Chamber bonus +${500 + bonus}. Below you, the ${PALETTES[state.chamberIndex + 1].name} waits — larger, darker, and its rings turn just the same.`,
      extra: `<div class="stars">${starText}</div>` + resultGrid([
        ["TIME", formatTime(elapsed)],
        ["PAR", formatTime(state.parSeconds * 1000)],
        ["STEPS", state.steps],
        ["CHARTED", chartedPercent() + "%"],
      ]),
      button: "Descend to chamber " + (state.chamberIndex + 2),
    });
  }
}

function saveBest(timeMs) {
  try {
    const key = "sunken-astrolabe-best-" + state.difficulty;
    const prev = Number(localStorage.getItem(key) || 0);
    if (!prev || timeMs < prev) { localStorage.setItem(key, String(Math.round(timeMs))); return true; }
  } catch { /* storage unavailable: the run still counts */ }
  return false;
}

function startRun() {
  state.score = 0;
  state.totals = { steps: 0, timeMs: 0, shards: 0, stings: 0 };
  state.snapshot = { score: 0, steps: 0, timeMs: 0 };
  if (!params.get("seed")) state.seed = String(Math.floor(Math.random() * 1e9));
  setupChamber(0);
  state.mode = "playing";
  hideOverlay();
  sound.resume();
  sound.startPad();
  toast("Chamber 1 — the Verdigris Shallows. Find three brass keys!");
}

function nextChamber() {
  state.snapshot = { score: state.score, steps: state.totals.steps, timeMs: state.totals.timeMs };
  setupChamber(state.chamberIndex + 1);
  state.mode = "playing";
  hideOverlay();
  toast(`Chamber ${state.chamberIndex + 1} — the ${PALETTES[state.chamberIndex].name}.`);
}

function restartChamber() {
  if (state.mode === "title") return;
  state.score = state.snapshot.score;
  state.totals.steps = state.snapshot.steps;
  state.totals.timeMs = state.snapshot.timeMs;
  setupChamber(state.chamberIndex);
  state.mode = "playing";
  hideOverlay();
  toast("Back to the dock — the chamber re-charts itself.");
}

function togglePause() {
  if (state.mode === "playing") {
    state.mode = "paused";
    state.pausedAt = performance.now();
    showOverlay({
      eyebrow: "HOLDING POSITION",
      title: "Paused",
      body: "The water stills. WASD or arrows to swim, click a tile to chart a course, H for a hint thread (+4s), R to restart the chamber.",
      button: "Keep swimming",
    });
  } else if (state.mode === "paused") {
    if (state.startedAt !== null && state.pausedAt) {
      state.startedAt += performance.now() - state.pausedAt;
    }
    state.pausedAt = null;
    state.mode = "playing";
    hideOverlay();
  }
}

function updateSentries(now) {
  if (state.mode !== "playing" || state.staged) return;
  const interval = DIFFICULTIES[state.difficulty].sentryMs;
  for (const s of state.sentries) {
    // Smooth glide toward the current cell.
    s.px += (s.x - s.px) * 0.16;
    s.py += (s.y - s.py) * 0.16;
    if (now < s.nextMoveAt || s.path.length < 2) continue;
    s.nextMoveAt = now + interval;
    let nextIndex = s.index + s.direction;
    if (nextIndex >= s.path.length || nextIndex < 0) {
      // Re-chart the patrol under today's gates, then turn around.
      const target = s.direction > 0 ? s.home : s.far;
      const path = findPath(state.chamber, s.x, s.y, target.x, target.y, closedGates());
      if (path && path.length) {
        s.path = [{ x: s.x, y: s.y }, ...path];
        s.index = 0;
        s.direction = 1;
        nextIndex = 1;
      } else {
        s.direction *= -1;
        nextIndex = s.index + s.direction;
      }
    }
    if (nextIndex >= 0 && nextIndex < s.path.length) {
      const next = s.path[nextIndex];
      if (!closedGates().has(edgeKey(s.x, s.y, next.x, next.y))) {
        s.index = nextIndex;
        s.x = next.x;
        s.y = next.y;
      } else {
        s.nextMoveAt = now + 300; // wait at the fallen portcullis
      }
    }
  }
  checkSentryCatch(now);
}

const keysDown = new Set();
function updatePlayer(now) {
  if (state.mode !== "playing") return;
  if (state.moving) {
    const t = Math.min(1, (now - state.moving.startedAt) / STEP_MS);
    state.player.px = state.moving.fromX + (state.moving.toX - state.moving.fromX) * t;
    state.player.py = state.moving.fromY + (state.moving.toY - state.moving.fromY) * t;
    if (t >= 1) {
      state.player.x = state.moving.toX;
      state.player.y = state.moving.toY;
      state.player.px = state.player.x;
      state.player.py = state.player.y;
      state.moving = null;
      onArrive(now);
    }
    return;
  }
  if (state.moveQueue.length) {
    const next = state.moveQueue.shift();
    if (Math.abs(next.x - state.player.x) + Math.abs(next.y - state.player.y) === 1 &&
        !closedGates().has(edgeKey(state.player.x, state.player.y, next.x, next.y))) {
      beginStep(next, now);
    } else if (state.destination) {
      chartCourseTo(state.destination.x, state.destination.y);
    }
    return;
  }
  const held = [...keysDown].pop();
  if (held) {
    const [dx, dy] = held.split(",").map(Number);
    tryStep(dx, dy);
  }
}

function updateFx() {
  for (const p of state.particles) {
    p.x += p.vx; p.y += p.vy; p.vy -= 0.0006; p.life -= 0.022;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  for (const f of state.floaters) f.life -= 0.014;
  state.floaters = state.floaters.filter((f) => f.life > 0);
}

const hudCache = {};
function setHud(id, value) {
  if (hudCache[id] !== value) { hudCache[id] = value; $(id).textContent = value; }
}

function updateHud(now) {
  setHud("stat-time", formatTime(elapsedMs(now)));
  setHud("stat-par", "par " + formatTime(state.parSeconds * 1000));
  setHud("stat-steps", String(state.steps));
  setHud("stat-score", String(state.score));
  setHud("stat-keys", "◆ ".repeat(state.keysHeld).trim() + (state.keysHeld ? " " : "") +
    "◇ ".repeat(state.keysTotal - state.keysHeld).trim());
  setHud("stat-chamber", `${state.chamberIndex + 1} / ${CHAMBERS.length}`);
  setHud("stat-map", chartedPercent() + "% charted");
  setHud("stat-ring", state.ringIn + (state.ringIn === 1 ? " step" : " steps"));
  $("ring-fill").style.width = (state.ringIn / RING_PERIOD * 100) + "%";
}

function frame(now) {
  updatePlayer(now);
  updateSentries(now);
  updateFx();
  state.layout = drawBoard(bctx, board, state, now);
  drawMinimap(mctx, minimap, state, now);
  updateHud(now);
  requestAnimationFrame(frame);
}

// ---- Input ---------------------------------------------------------------
const KEY_DIRS = {
  ArrowUp: "0,-1", KeyW: "0,-1",
  ArrowDown: "0,1", KeyS: "0,1",
  ArrowLeft: "-1,0", KeyA: "-1,0",
  ArrowRight: "1,0", KeyD: "1,0",
};
window.addEventListener("keydown", (event) => {
  if (KEY_DIRS[event.code]) {
    event.preventDefault();
    keysDown.add(KEY_DIRS[event.code]);
    if (state.mode === "playing" && !state.moving) {
      const [dx, dy] = KEY_DIRS[event.code].split(",").map(Number);
      tryStep(dx, dy);
    }
  } else if (event.code === "KeyH") useHint();
  else if (event.code === "KeyP" || event.code === "Escape") togglePause();
  else if (event.code === "KeyR") restartChamber();
  else if (event.code === "KeyM") toggleSound();
  else if (event.code === "Enter" || event.code === "Space") {
    if (state.mode !== "playing") $("btn-start").click();
  }
});
window.addEventListener("keyup", (event) => {
  if (KEY_DIRS[event.code]) keysDown.delete(KEY_DIRS[event.code]);
});

board.addEventListener("pointerdown", (event) => {
  const rect = board.getBoundingClientRect();
  const px = (event.clientX - rect.left) * (board.width / rect.width);
  const py = (event.clientY - rect.top) * (board.height / rect.height);
  const layout = state.layout || boardLayout(board, state.chamber);
  const cell = pixelToCell(layout, state.chamber, px, py);
  if (cell) chartCourseTo(cell.x, cell.y);
});

document.querySelectorAll(".dpad button").forEach((btn) => {
  btn.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    const [dx, dy] = btn.dataset.dir.split(",").map(Number);
    tryStep(dx, dy);
  });
});

function toggleSound() {
  const on = sound.toggle();
  $("btn-sound").innerHTML = (on ? "Sound on" : "Sound off") + " <kbd>M</kbd>";
  if (on && state.mode === "playing") sound.startPad();
}

$("btn-hint").addEventListener("click", useHint);
$("btn-pause").addEventListener("click", togglePause);
$("btn-restart").addEventListener("click", restartChamber);
$("btn-sound").addEventListener("click", toggleSound);
$("btn-start").addEventListener("click", () => {
  sound.resume();
  if (state.mode === "clear") nextChamber();
  else if (state.mode === "paused") togglePause();
  else startRun();
});
document.querySelectorAll("#difficulty button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#difficulty button").forEach((b) => b.classList.remove("chosen"));
    btn.classList.add("chosen");
    state.difficulty = btn.dataset.diff;
    setupChamber(state.chamberIndex);
  });
});

// ---- Screenshot staging ----------------------------------------------------
// ?shot=cover|title|deep|victory renders a deterministic, real game state so
// screenshots/ are honest captures of the game's own code mid-run.
function travelAlong(path, revealRadius = true) {
  for (const step of path) {
    state.player.x = step.x;
    state.player.y = step.y;
    if (revealRadius) reveal(step.x, step.y);
  }
  state.player.px = state.player.x;
  state.player.py = state.player.y;
}

function stageShot(name) {
  state.staged = true;
  if (name === "title") {
    setupChamber(0);
    for (const c of state.chamber.cells) state.explored.add(cellKey(c.x, c.y));
    state.mode = "title";
    return;
  }
  if (name === "victory") {
    setupChamber(2);
    for (const c of state.chamber.cells) state.explored.add(cellKey(c.x, c.y));
    state.keys.forEach((k) => { k.taken = true; });
    state.keysHeld = 3;
    state.shards.forEach((s, i) => { s.taken = i < 7; });
    state.player.x = state.exit.x; state.player.y = state.exit.y;
    state.player.px = state.exit.x; state.player.py = state.exit.y;
    state.steps = 118;
    state.score = 3420;
    state.frozenElapsed = 96400;
    state.totals = { steps: 331, timeMs: 272800, shards: 19, stings: 1 };
    state.mode = "victory";
    $("objective").textContent = "The arch is unchained — you made it out with the astrolabe!";
    showOverlay({
      eyebrow: "ALL THREE CHAMBERS CHARTED",
      title: "You surface with the astrolabe!",
      body: "A new best crossing for this device. The rings settle, the sentries drift off, and the chart is yours.",
      extra: `<div class="stars">★★★</div>` + resultGrid([
        ["TOTAL TIME", formatTime(state.totals.timeMs)],
        ["STEPS", state.totals.steps],
        ["SHARDS", state.totals.shards],
        ["SCORE", state.score],
      ]),
      button: "Dive again",
      showDifficulty: true,
    });
    return;
  }
  const deep = name === "deep";
  setupChamber(deep ? 1 : 0);
  state.mode = "playing";
  hideOverlay();
  // Swim the real solution: collect keys in tour order, stop mid-course.
  const order = [];
  let at = state.start;
  const remaining = state.keys.slice();
  while (remaining.length) {
    const dist = distancesFrom(state.chamber, at.x, at.y, null);
    remaining.sort((a, b) => (dist.get(cellKey(a.x, a.y)) ?? 1e9) - (dist.get(cellKey(b.x, b.y)) ?? 1e9));
    const next = remaining.shift();
    order.push(next);
    at = next;
  }
  const keysToTake = deep ? 2 : 1;
  let travelled = 0;
  at = state.start;
  for (let i = 0; i < keysToTake; i++) {
    const path = findPath(state.chamber, at.x, at.y, order[i].x, order[i].y, null) || [];
    travelAlong(path);
    travelled += path.length;
    order[i].taken = true;
    state.keysHeld++;
    at = order[i];
  }
  const onward = findPath(state.chamber, at.x, at.y, order[keysToTake].x, order[keysToTake].y, null) || [];
  const partial = onward.slice(0, Math.max(4, Math.floor(onward.length * 0.45)));
  travelAlong(partial);
  travelled += partial.length;
  state.steps = travelled + (deep ? 9 : 6);
  state.shards.forEach((s, i) => { s.taken = i < (deep ? 4 : 2); });
  state.score = deep ? 1480 : 620;
  state.frozenElapsed = deep ? 74300 : 38400;
  state.ringIn = deep ? 5 : 9;
  state.hintPath = onward.slice(partial.length);
  state.hintUntil = performance.now() + 60000;
  // Park a sentry in view of the diver, on a real corridor cell.
  const dist = distancesFrom(state.chamber, state.player.x, state.player.y, null);
  const near = state.chamber.cells
    .filter((c) => { const d = dist.get(cellKey(c.x, c.y)); return d >= 4 && d <= 6; })
    .sort((a, b) => (dist.get(cellKey(a.x, a.y)) ?? 0) - (dist.get(cellKey(b.x, b.y)) ?? 0))[0];
  if (near && state.sentries[0]) {
    Object.assign(state.sentries[0], { x: near.x, y: near.y, px: near.x, py: near.y });
  }
  if (state.sentries[1]) {
    const farCell = state.chamber.cells[state.chamber.cells.length - 3];
    Object.assign(state.sentries[1], { x: farCell.x, y: farCell.y, px: farCell.x, py: farCell.y });
  }
  updateObjective();
}

// ---- Boot ------------------------------------------------------------------
setupChamber(0);
const shot = params.get("shot");
if (shot) stageShot(shot);
requestAnimationFrame(frame);

// A small handle for automated play-testing; harmless in normal play.
window.__astrolabe = { state, startRun, tryStep, chartCourseTo, useHint, setupChamber, stageShot };
