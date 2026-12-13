// Chamber generation and pathfinding for The Sunken Astrolabe.
//
// A chamber is a grid of cells with walls on four sides. A recursive-backtracker
// carves a spanning tree (so every cell is reachable), then a few extra walls are
// braided open to make loops. Some of those braided openings become astrolabe
// portcullises: gates that rise and fall as the rings turn. Because a gate only
// ever sits on a loop opening, closing every gate can never seal the player in —
// the spanning tree underneath always stays open. That one invariant is what
// makes the shifting-ring mechanic fair.

export const DIRS = [
  { dx: 0, dy: -1, wall: "n", opposite: "s", name: "north" },
  { dx: 1, dy: 0, wall: "e", opposite: "w", name: "east" },
  { dx: 0, dy: 1, wall: "s", opposite: "n", name: "south" },
  { dx: -1, dy: 0, wall: "w", opposite: "e", name: "west" },
];

export function cellKey(x, y) { return x + "," + y; }
export function edgeKey(ax, ay, bx, by) {
  return ax < bx || (ax === bx && ay < by)
    ? ax + "," + ay + "|" + bx + "," + by
    : bx + "," + by + "|" + ax + "," + ay;
}

export function generateChamber(rng, width, height, braidRate) {
  const cells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? null : cells[y * width + x]);

  // Recursive backtracker, iterative so big chambers cannot overflow the stack.
  const stack = [at(0, height - 1)];
  stack[0].visited = true;
  while (stack.length) {
    const cell = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, next: at(cell.x + d.dx, cell.y + d.dy) }))
      .filter((o) => o.next && !o.next.visited);
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = rng.pick(options);
    cell.walls[d.wall] = false;
    next.walls[d.opposite] = false;
    next.visited = true;
    stack.push(next);
  }

  // Braid: knock through extra walls to create loops, remembering each opening.
  const loopEdges = [];
  for (const cell of cells) {
    for (const d of [DIRS[1], DIRS[2]]) { // east and south only: each edge once
      const next = at(cell.x + d.dx, cell.y + d.dy);
      if (next && cell.walls[d.wall] && rng.chance(braidRate)) {
        cell.walls[d.wall] = false;
        next.walls[d.opposite] = false;
        loopEdges.push({ ax: cell.x, ay: cell.y, bx: next.x, by: next.y });
      }
    }
  }
  for (const cell of cells) delete cell.visited;
  return { width, height, cells, loopEdges, at };
}

export function openNeighbours(chamber, x, y, closedGates) {
  const cell = chamber.at(x, y);
  const out = [];
  for (const d of DIRS) {
    if (cell.walls[d.wall]) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (!chamber.at(nx, ny)) continue;
    if (closedGates && closedGates.has(edgeKey(x, y, nx, ny))) continue;
    out.push({ x: nx, y: ny, dir: d });
  }
  return out;
}

// Breadth-first distances from a cell, honouring closed portcullises.
export function distancesFrom(chamber, sx, sy, closedGates) {
  const dist = new Map([[cellKey(sx, sy), 0]]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const d0 = dist.get(cellKey(cur.x, cur.y));
    for (const n of openNeighbours(chamber, cur.x, cur.y, closedGates)) {
      const k = cellKey(n.x, n.y);
      if (!dist.has(k)) { dist.set(k, d0 + 1); queue.push(n); }
    }
  }
  return dist;
}

// Shortest path as a list of cells (excluding the start, including the goal),
// or null when the goal cannot be reached with the gates as they stand.
export function findPath(chamber, sx, sy, gx, gy, closedGates) {
  if (sx === gx && sy === gy) return [];
  const prev = new Map([[cellKey(sx, sy), null]]);
  const queue = [{ x: sx, y: sy }];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of openNeighbours(chamber, cur.x, cur.y, closedGates)) {
      const k = cellKey(n.x, n.y);
      if (prev.has(k)) continue;
      prev.set(k, cur);
      if (n.x === gx && n.y === gy) {
        const path = [];
        let node = { x: gx, y: gy };
        while (node && !(node.x === sx && node.y === sy)) {
          path.unshift(node);
          node = prev.get(cellKey(node.x, node.y));
        }
        return path;
      }
      queue.push(n);
    }
  }
  return null;
}

export function deadEnds(chamber) {
  return chamber.cells.filter((c) => DIRS.filter((d) => !c.walls[d.wall]).length === 1);
}

// Choose spread-out prize cells: far from the start and far from each other,
// preferring dead ends so a key feels earned at the end of a corridor.
export function placePrizes(rng, chamber, start, count, avoid) {
  const dist = distancesFrom(chamber, start.x, start.y, null);
  const dead = new Set(deadEnds(chamber).map((c) => cellKey(c.x, c.y)));
  const taken = new Set(avoid.map((p) => cellKey(p.x, p.y)));
  const candidates = chamber.cells
    .filter((c) => !taken.has(cellKey(c.x, c.y)) && dist.get(cellKey(c.x, c.y)) > 6)
    .map((c) => ({
      x: c.x, y: c.y,
      score: dist.get(cellKey(c.x, c.y)) + (dead.has(cellKey(c.x, c.y)) ? 9 : 0) + rng.next() * 6,
    }))
    .sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const cand of candidates) {
    if (chosen.length >= count) break;
    if (chosen.every((c) => Math.abs(c.x - cand.x) + Math.abs(c.y - cand.y) >= 7)) {
      chosen.push({ x: cand.x, y: cand.y });
    }
  }
  for (const cand of candidates) { // top up if the spread rule was too strict
    if (chosen.length >= count) break;
    if (!chosen.some((c) => c.x === cand.x && c.y === cand.y)) chosen.push({ x: cand.x, y: cand.y });
  }
  return chosen;
}

export function farthestCell(chamber, start, avoid) {
  const dist = distancesFrom(chamber, start.x, start.y, null);
  const taken = new Set(avoid.map((p) => cellKey(p.x, p.y)));
  let best = start, bestD = -1;
  for (const c of chamber.cells) {
    if (taken.has(cellKey(c.x, c.y))) continue;
    const d = dist.get(cellKey(c.x, c.y)) ?? 0;
    if (d > bestD) { bestD = d; best = { x: c.x, y: c.y }; }
  }
  return best;
}

// Pick which loop openings become portcullises. Half start raised, half lowered,
// so every ring-shift visibly swaps the maze's shortcuts.
export function chooseGates(rng, chamber, count) {
  const edges = rng.shuffle(chamber.loopEdges).slice(0, count);
  return edges.map((e, i) => ({ ...e, open: i % 2 === 0 }));
}

export function closedGateSet(gates) {
  return new Set(gates.filter((g) => !g.open).map((g) => edgeKey(g.ax, g.ay, g.bx, g.by)));
}
