/**
 * Runs inside the game page (see verify-levels.mjs). Plans a cheap route for a
 * level, draws it with the game's own drawing code and plays it out.
 */
export function installPlanner() {
  const CELL = 0.2;
  const HALF = 13.6;
  const N = Math.round((HALF * 2) / CELL) + 1;
  const SPACING = 0.52;
  const heightCache = {};
  const game = () => window.__dominoDraw;
  const xy = (i) => -HALF + i * CELL;
  const idx = (x, z) => Math.round((z + HALF) / CELL) * N + Math.round((x + HALF) / CELL);
  const pos = (c) => ({ x: xy(c % N), z: xy(Math.floor(c / N)) });

  /** Walkable grid: ground height, or NaN where a tile cannot stand. */
  function buildGrid({ trapMargin = 0.45, clear = 0.08 } = {}) {
    const g = game();
    const key = g.envId;
    if (!heightCache[key]) {
      const h = new Float32Array(N * N);
      for (let c = 0; c < N * N; c++) {
        const p = pos(c);
        h[c] = g.surfaceBelow({ x: p.x, y: 20, z: p.z })?.point.y ?? NaN;
      }
      heightCache[key] = h;
    }
    const base = heightCache[key];
    const h = base.slice();
    // Leave room for a tile's width beside ledges and ramp sides.
    for (let c = 0; c < N * N; c++) {
      for (let j = -2; j <= 2; j++) {
        for (let i = -2; i <= 2; i++) {
          if (i * i + j * j > 4) continue;
          const other = base[c + j * N + i];
          if (other - base[c] > 0.24) h[c] = NaN;
        }
      }
    }
    const cut = (x, z, r) => {
      for (let c = 0; c < N * N; c++) {
        const p = pos(c);
        if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) h[c] = NaN;
      }
    };
    const b = g.worldBuild;
    for (let c = 0; c < N * N; c++) {
      const p = pos(c);
      if (b.obstacles.some((o) => b.inObstacle(o, p.x, base[c], p.z, clear))) h[c] = NaN;
    }
    for (const t of b.traps) cut(t.x, t.z, t.radius + trapMargin);
    for (const s of [...b.goalButtons, ...b.switches]) cut(s.x, s.z, s.radius + 0.02);
    const f = g.level.layout.forbidden;
    if (f) cut(f.x, f.z, f.radius + 0.1);
    for (const t of g.fixtures) cut(t.startPos.x, t.startPos.z, 0.4);
    return h;
  }

  /** Fixture lines as chains of tiles that carry the wave for free. */
  function chains() {
    const out = [];
    for (const t of game().fixtures) {
      const node = { x: t.startPos.x, z: t.startPos.z, y: t.startPos.y - 0.45, fx: t.forward.x, fz: t.forward.z, starter: t.starter };
      const line = out[out.length - 1];
      const prev = line?.[line.length - 1];
      if (prev && Math.hypot(prev.x - node.x, prev.z - node.z) < 0.62) line.push(node);
      else out.push([node]);
    }
    return out;
  }

  const okStep = (a, b) => b - a <= 0.18 && b - a >= -0.5;

  function lineOfSight(h, a, b) {
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    const n = Math.max(1, Math.ceil(d / 0.1));
    let last = null;
    for (let i = 0; i <= n; i++) {
      const y = h[idx(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)];
      if (Number.isNaN(y) || y === undefined) return false;
      if (last !== null && !okStep(last, y)) return false;
      last = y;
    }
    return true;
  }

  function smooth(h, pts) {
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !lineOfSight(h, pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  /**
   * Cheapest way to carry the wave from any tile in `sources` to a target.
   * Fixture lines met on the way are ridden for free.
   */
  function route(h, sources, target, free) {
    const dist = new Float64Array(N * N).fill(Infinity);
    const from = new Int32Array(N * N).fill(-1);
    const entry = new Map(); // cell -> source tile it left from
    const heap = [];
    const push = (d, c) => {
      heap.push([d, c]);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p][0] <= heap[i][0]) break;
        [heap[p], heap[i]] = [heap[i], heap[p]];
        i = p;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          let m = i;
          for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]];
          i = m;
        }
      }
      return top;
    };
    const leave = (tile, base) => {
      const span = Math.ceil(0.7 / CELL);
      const ci = Math.round((tile.x + HALF) / CELL);
      const cj = Math.round((tile.z + HALF) / CELL);
      for (let j = cj - span; j <= cj + span; j++) {
        for (let i = ci - span; i <= ci + span; i++) {
          if (i < 0 || j < 0 || i >= N || j >= N) continue;
          const c = j * N + i;
          const p = pos(c);
          const dx = p.x - tile.x;
          const dz = p.z - tile.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.42 || d > 0.66 || Number.isNaN(h[c]) || !okStep(tile.y, h[c])) continue;
          if ((dx * tile.fx + dz * tile.fz) / d < 0.45) continue;
          if (base + d < dist[c]) {
            dist[c] = base + d;
            from[c] = -1;
            entry.set(c, tile);
            push(base + d, c);
          }
        }
      }
    };
    for (const s of sources) leave(s, 0);
    const done = (c) => {
      const p = pos(c);
      const d = Math.hypot(p.x - target.x, p.z - target.z);
      return target.kind === "orb" ? d < 0.4 && Math.abs(h[c] - target.y) < 0.6 : d < target.radius + 0.28;
    };
    // A stone line may already run right up to the target.
    for (const s of sources) {
      const dx = target.x - s.x;
      const dz = target.z - s.z;
      const d = Math.hypot(dx, dz);
      const there = target.kind === "orb" ? d < 0.5 && Math.abs(s.y - target.y) < 0.6 : d < target.radius + 0.35 && (dx * s.fx + dz * s.fz) / d > 0.6;
      if (there) return { cost: 0, strokes: [], lines: [], at: s.at };
    }
    let end = -1;
    const ridden = new Set();
    while (heap.length) {
      const [d, c] = pop();
      if (d > dist[c]) continue;
      if (done(c)) {
        end = c;
        break;
      }
      const p = pos(c);
      for (const line of free) {
        for (let k = 0; k < line.length; k++) {
          const t = line[k];
          const dx = t.x - p.x;
          const dz = t.z - p.z;
          const gap = Math.hypot(dx, dz);
          if (gap < 0.38 || gap > 0.66 || !okStep(h[c], t.y)) continue;
          const dot = (dx * t.fx + dz * t.fz) / gap;
          if (Math.abs(dot) < 0.4) continue;
          const dir = dot > 0 ? 1 : -1;
          for (let m = k; m >= 0 && m < line.length; m += dir) {
            const id = `${free.indexOf(line)}:${m}:${dir}`;
            if (ridden.has(id)) break;
            ridden.add(id);
            leave({ ...line[m], fx: line[m].fx * dir, fz: line[m].fz * dir, via: { cell: c, tile: t, line, dir, k } }, d + gap - 0.5);
          }
        }
      }
      const ci = c % N;
      const cj = Math.floor(c / N);
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          if (!i && !j) continue;
          const ni = ci + i;
          const nj = cj + j;
          if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
          const nc = nj * N + ni;
          if (Number.isNaN(h[nc]) || !okStep(h[c], h[nc])) continue;
          const nd = d + CELL * Math.hypot(i, j);
          if (nd < dist[nc] - 1e-9) {
            dist[nc] = nd;
            from[nc] = c;
            entry.delete(nc);
            push(nd, nc);
          }
        }
      }
    }
    if (end < 0) return null;
    // Walk back, splitting into one stroke per run between fixture lines.
    const strokes = [];
    const lines = [];
    let tail = target.kind === "orb" ? [] : [{ x: target.x, z: target.z }];
    let c = end;
    let startAt = 0;
    for (;;) {
      const cells = [];
      while (from[c] >= 0) {
        cells.push(pos(c));
        c = from[c];
      }
      cells.push(pos(c));
      cells.reverse();
      const start = entry.get(c);
      strokes.unshift([{ x: start.x, z: start.z }, ...smooth(h, cells), ...tail]);
      if (!start.via) {
        startAt = start.at ?? 0;
        break;
      }
      lines.unshift(start.via);
      tail = [{ x: start.via.tile.x, z: start.via.tile.z }];
      c = start.via.cell;
    }
    return { cost: dist[end], strokes, lines, at: startAt };
  }

  /** Tiles a stroke will hold, with the way the wave runs through them. */
  function tilesOf(stroke) {
    const out = [];
    let want = SPACING;
    let walked = 0;
    for (let i = 1; i < stroke.length; i++) {
      const a = stroke[i - 1];
      const b = stroke[i];
      const seg = Math.hypot(b.x - a.x, b.z - a.z);
      if (!seg) continue;
      while (walked + seg >= want) {
        const t = (want - walked) / seg;
        const x = a.x + (b.x - a.x) * t;
        const z = a.z + (b.z - a.z) * t;
        out.push({ x, z, fx: (b.x - a.x) / seg, fz: (b.z - a.z) / seg });
        want += SPACING;
      }
      walked += seg;
    }
    return out;
  }

  function terminals(withOrbs) {
    const g = game();
    const b = g.worldBuild;
    const pads = b.goalButtons.map((p) => ({ kind: "pad", x: p.x, z: p.z, radius: p.radius, y: p.y }));
    const orbs = withOrbs ? b.scoreOrbs.map((o) => ({ kind: "orb", x: o.mesh.position.x, z: o.mesh.position.z, y: o.mesh.position.y - 0.46 })) : [];
    return { pads, orbs };
  }

  /** Try every order of visiting buttons and orbs; keep the cheapest tree. */
  function plan({ orbs = false, ...gridOptions } = {}) {
    const g = game();
    const h = buildGrid(gridOptions);
    const all = chains();
    const starterLine = all.find((line) => line.some((t) => t.starter));
    const free = all.filter((line) => line !== starterLine);
    const oneStroke = g.level.maxStrokes === 1;
    const inOrder = g.level.ordered;
    const { pads, orbs: orbSpots } = terminals(orbs);
    let best = null;
    starterLine.forEach((t, i) => (t.at = i));
    // `at` counts tiles since the starter, a stand-in for when the wave
    // arrives, so numbered pads can be planned in the right sequence.
    const visit = (left, sources, strokes, cost, freeLeft, padAt = -9) => {
      if (best && cost >= best.cost) return;
      if (!left.length) {
        best = { cost, strokes };
        return;
      }
      for (const target of left) {
        const rest = left.filter((t) => t !== target);
        if (oneStroke && target.kind === "pad" && rest.length) continue;
        if (inOrder && target.kind === "pad" && rest.some((t) => t.kind === "pad" && pads.indexOf(t) < pads.indexOf(target))) continue;
        const usable = inOrder && target.kind === "pad" ? sources.filter((s) => (s.at ?? 0) >= padAt - 2) : sources;
        const leg = route(h, usable, target, freeLeft);
        if (!leg) continue;
        let at = leg.at ?? 0;
        const fresh = [];
        const ridden = [];
        leg.strokes.forEach((stroke, i) => {
          for (const t of tilesOf(stroke)) {
            const y = h[idx(t.x, t.z)];
            if (!Number.isNaN(y)) fresh.push({ ...t, y, at: ++at });
          }
          const via = leg.lines[i];
          if (!via) return;
          const tiles = via.dir > 0 ? via.line.slice(via.k) : via.line.slice(0, via.k + 1).reverse();
          for (const t of tiles) ridden.push({ ...t, fx: t.fx * via.dir, fz: t.fz * via.dir, at: ++at });
        });
        const nextSources = oneStroke ? fresh.slice(-1) : [...sources, ...fresh, ...ridden];
        const used = new Set(leg.lines.map((l) => l.line));
        const next = oneStroke && strokes.length && leg.strokes.length ? [[...strokes[0], ...leg.strokes[0].slice(1)]] : [...strokes, ...leg.strokes];
        const landed = target.kind === "pad" ? at : padAt;
        visit(rest, nextSources.length ? nextSources : sources, next, cost + leg.cost, freeLeft.filter((l) => !used.has(l)), landed);
      }
    };
    visit([...pads, ...orbSpots], starterLine, [], 0, free);
    return best ? { cost: best.cost, strokes: best.strokes.map((s) => s.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)])) } : null;
  }

  /** Draw strokes, tip the starter and simulate until everything settles. */
  function play(strokes, { seconds = 40, stock = null } = {}) {
    const g = game();
    const id = g.puzzleId;
    g.loadEnvironment(g.envId, id);
    g.paused = true;
    const budget = g.maxDraw;
    if (stock) g.maxDraw = stock;
    const gaps = [];
    for (const [i, points] of strokes.entries()) {
      const stroke = g.drawLine(points);
      if (!stroke) gaps.push(`${i}:refused`);
      else if (g.hasGap(stroke)) gaps.push(`${i}:gap`);
    }
    const drawn = g.drawnCount();
    // A drawn line must never fall over by itself.
    for (let i = 0; i < 45; i++) g.stepOnce();
    const early = g.allTiles().filter((t) => !g.isStanding(t)).length;
    g.tipFirst();
    let steps = 0;
    while (g.run && steps < seconds * 60) {
      g.stepOnce();
      steps++;
      if (g.puzzleSolved && steps > 120 && !g.allTiles().some((t) => t.body.velocity.lengthSquared() > 0.05)) break;
    }
    // Judged here rather than by the game, which also enforces the budget.
    const shot = g.collectSnapshot();
    const mark = (t) => (g.isStanding(t) ? "|" : t.live ? "_" : "x");
    return {
      id,
      drawn,
      budget,
      early,
      solved: shot.buttonPressed && !shot.trapTriggered && !shot.orderBroken && !shot.syncBroken,
      orbs: g.collectedCount(),
      traps: g.worldBuild.traps.filter((t) => t.triggered).length,
      seconds: +(steps / 60).toFixed(1),
      gaps,
      map: [g.fixtures, ...g.strokes.map((s) => s.tiles)].map((tiles) => tiles.map(mark).join("")).join(" "),
    };
  }

  /** The shortcut that must not work: tip a stray tile next to the button. */
  function cheat() {
    const g = game();
    g.loadEnvironment(g.envId, g.puzzleId);
    g.paused = true;
    const b = g.worldBuild.goalButtons[0];
    for (let a = 0; a < 16; a++) {
      const dx = Math.cos((a * Math.PI) / 8);
      const dz = Math.sin((a * Math.PI) / 8);
      const r = b.radius + 0.1;
      g.drawLine([[b.x + dx * (r + 0.52), b.z + dz * (r + 0.52)], [b.x + dx * r, b.z + dz * r], [b.x, b.z]]);
      const stroke = g.strokes[g.strokes.length - 1];
      if (stroke?.tiles.length === 2 && !stroke.anchor && !stroke.joined) {
        g.startCascade(stroke, 0);
        for (let i = 0; i < 180; i++) g.stepOnce();
        if (g.isStanding(stroke.tiles[1])) return { tried: false };
        return { tried: true, pressed: b.pressed };
      }
      if (stroke) g.undo();
    }
    return { tried: false };
  }

  function load(areaId, id) {
    const g = game();
    g.paused = true;
    g.loadEnvironment(areaId, id);
    g.paused = true;
  }

  // Nothing needs to be seen, and software rendering is most of the cost.
  game().renderer.setAnimationLoop(null);

  window.__planner = { load, plan, play, cheat };
}
