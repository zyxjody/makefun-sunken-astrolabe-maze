// Logic tests for The Sunken Astrolabe: run with `node tests/logic.test.mjs`.
// The load-bearing invariant: with every portcullis closed, the whole chamber
// is still reachable (gates only sit on loop openings), for many seeds/sizes.
import { makeRng } from "../game/src/rng.js";
import {
  generateChamber, distancesFrom, findPath, placePrizes, farthestCell,
  chooseGates, closedGateSet, cellKey,
} from "../game/src/maze.js";

let passed = 0, failed = 0;
function check(name, condition) {
  if (condition) { passed++; }
  else { failed++; console.error("FAIL:", name); }
}

const SIZES = [
  { width: 21, height: 15, braid: 0.13, gates: 5 },
  { width: 25, height: 17, braid: 0.12, gates: 7 },
  { width: 29, height: 19, braid: 0.11, gates: 9 },
];

for (let seed = 1; seed <= 120; seed++) {
  for (const [index, cfg] of SIZES.entries()) {
    const rng = makeRng(seed + ":chamber:" + index);
    const chamber = generateChamber(rng, cfg.width, cfg.height, cfg.braid);
    const start = { x: 0, y: cfg.height - 1 };
    const keys = placePrizes(rng, chamber, start, 3, [start]);
    const exit = farthestCell(chamber, start, keys);
    const gates = chooseGates(rng, chamber, cfg.gates);
    const allClosed = new Set(gates.map((g) => [g.ax, g.ay, g.bx, g.by].join(",")));
    const closedSet = closedGateSet(gates.map((g) => ({ ...g, open: false })));

    check(`seed ${seed} chamber ${index}: 3 keys placed`, keys.length === 3);
    check(`seed ${seed} chamber ${index}: keys distinct from exit`,
      keys.every((k) => !(k.x === exit.x && k.y === exit.y)));
    const distClosed = distancesFrom(chamber, start.x, start.y, closedSet);
    check(`seed ${seed} chamber ${index}: every cell reachable with all gates closed`,
      distClosed.size === chamber.cells.length);
    check(`seed ${seed} chamber ${index}: exit reachable with all gates closed`,
      findPath(chamber, start.x, start.y, exit.x, exit.y, closedSet) !== null);
    for (const key of keys) {
      check(`seed ${seed} chamber ${index}: key reachable with all gates closed`,
        findPath(chamber, start.x, start.y, key.x, key.y, closedSet) !== null);
    }
    check(`seed ${seed} chamber ${index}: gates sit on loop edges`,
      gates.every((g) => chamber.loopEdges.some((e) =>
        (e.ax === g.ax && e.ay === g.ay && e.bx === g.bx && e.by === g.by))));
    check(`seed ${seed} chamber ${index}: some gates start open, some closed`,
      gates.some((g) => g.open) && gates.some((g) => !g.open));
    void allClosed;
    void cellKey;
  }
}

// Determinism: same seed, same chamber walls.
const a = generateChamber(makeRng("7:chamber:0"), 21, 15, 0.13);
const b = generateChamber(makeRng("7:chamber:0"), 21, 15, 0.13);
check("same seed generates identical walls",
  JSON.stringify(a.cells.map((c) => c.walls)) === JSON.stringify(b.cells.map((c) => c.walls)));

console.log(`logic tests: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
