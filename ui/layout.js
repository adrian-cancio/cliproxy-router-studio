'use strict';
/* Geometry of the graph: which boxes exist, where they go and how edges run between
   them. Every edge gets its own exit and entry point, so no two ever merge. */

const HUES = 6;

/* `between`, `toModel` and `toProvider` are the least a gap can be; it widens to give
   every vertical stretch in it a channel of its own, `channel` apart. */
const SPACE = {
  wide: {
    width: { router: 196, model: 166, provider: 140 }, between: 100, toModel: 84, toProvider: 36,
    stub: 14, tail: 30, channel: 8, out: 22, in: 18, tight: 14, gapY: 18, lane: 34,
  },
  narrow: {
    width: { router: 142, model: 132, provider: 124 }, between: 50, toModel: 44, toProvider: 24,
    stub: 8, tail: 22, channel: 5, out: 19, in: 17, tight: 13, gapY: 14, lane: 26,
  },
};
const DUMMY = 12;
const HEAD = 36;

/** Router ids: the ones nothing else lists first, then one way into any pure loop. */
function rootsOf(model) {
  const routers = [...model.nodes.values()].filter(n => n.kind === 'router').map(n => n.id);
  const below = new Map(routers.map(id => [id, []]));
  const incoming = new Set();
  for (const e of model.edges) {
    if (e.kind !== 'member' || !below.has(e.to) || !below.has(e.from)) continue;
    below.get(e.from).push(e.to);
    if (e.from !== e.to) incoming.add(e.to);
  }
  const seen = new Set();
  const visit = id => {
    if (seen.has(id)) return;
    seen.add(id);
    below.get(id).forEach(visit);
  };
  const roots = routers.filter(id => !incoming.has(id));
  roots.forEach(visit);
  for (const id of routers) {
    if (!seen.has(id)) { roots.push(id); visit(id); }
  }
  return roots;
}

/** One lane holding everything, or one per top router with all that it reaches.
    Routers in `also` get a lane of their own after those. */
function lanesOf(model, grouped, also = []) {
  if (!grouped) return [{ root: null, nodes: [...model.nodes.keys()], edges: model.edges }];
  const from = new Map();
  for (const e of model.edges) from.set(e.from, [...(from.get(e.from) || []), e]);
  return [...new Set([...rootsOf(model), ...[...also].filter(id => model.nodes.has(id))])].map(root => {
    const seen = new Set();
    const visit = id => {
      if (seen.has(id) || !model.nodes.has(id)) return;
      seen.add(id);
      (from.get(id) || []).forEach(e => visit(e.to));
    };
    visit(root);
    return { root, nodes: [...seen], edges: model.edges.filter(e => seen.has(e.from) && seen.has(e.to)) };
  });
}

/** Put ordered boxes as close as possible to their wanted centres without overlap. */
function place(column, gap) {
  const blocks = [];
  let offset = 0;
  for (const v of column) {
    let block = { sum: v.want - v.h / 2 - offset, n: 1, items: [[v, offset]] };
    offset += v.h + gap;
    while (blocks.length && blocks.at(-1).sum / blocks.at(-1).n >= block.sum / block.n) {
      const prev = blocks.pop();
      block = { sum: prev.sum + block.sum, n: prev.n + block.n, items: [...prev.items, ...block.items] };
    }
    blocks.push(block);
  }
  for (const b of blocks) for (const [v, off] of b.items) v.y = b.sum / b.n + off;
}

const centre = v => v.y + v.h / 2;

/** Swap neighbours while that removes crossings with the columns on either side. */
function untangle(columns) {
  const cost = (v, w, side) => v[side].reduce((n, a) => n + w[side].filter(b => a.i > b.i).length, 0);
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (const column of columns) {
      for (let i = 0; i + 1 < column.length; i++) {
        const [v, w] = [column[i], column[i + 1]];
        const now = cost(v, w, 'in') + cost(v, w, 'out');
        const then = cost(w, v, 'in') + cost(w, v, 'out');
        if (then >= now) continue;
        column[i] = w;
        column[i + 1] = v;
        w.i = i;
        v.i = i + 1;
        changed = true;
      }
    }
    if (!changed) break;
  }
}

/** Columns by nesting depth inside one lane, y from 0. */
function laneColumns(model, lane, key, heights, space) {
  const nodes = lane.nodes.map(id => model.nodes.get(id));
  const routers = nodes.filter(n => n.kind === 'router');
  const isRouter = new Set(routers.map(n => n.id));
  const below = new Map(routers.map(n => [n.id, []]));
  for (const e of lane.edges) if (e.kind === 'member' && isRouter.has(e.to)) below.get(e.from).push(e);

  // An edge into the current path closes a loop and runs backwards.
  const state = new Map();
  const order = [];
  const back = new Set();
  const visit = id => {
    state.set(id, 1);
    for (const e of below.get(id)) {
      if (state.get(e.to) === 1) back.add(e.id);
      else if (!state.has(e.to)) visit(e.to);
    }
    state.set(id, 2);
    order.unshift(id);
  };
  const incoming = new Set(lane.edges.filter(e => e.from !== e.to).map(e => e.to));
  const first = lane.root ? [{ id: lane.root }] : routers.filter(r => !incoming.has(r.id));
  [...first, ...routers].forEach(r => state.has(r.id) || visit(r.id));
  const depth = new Map(routers.map(r => [r.id, 0]));
  for (const id of order) {
    for (const e of below.get(id)) if (!back.has(e.id)) depth.set(e.to, Math.max(depth.get(e.to), depth.get(id) + 1));
  }

  const ins = new Map();
  const outs = new Map();
  for (const e of lane.edges) {
    outs.set(e.from, [...(outs.get(e.from) || []), e]);
    ins.set(e.to, (ins.get(e.to) || 0) + 1);
  }
  const boxes = new Map();
  for (const n of nodes) {
    const out = outs.get(n.id)?.length || 0;
    const into = ins.get(n.id) || 0;
    const inGap = into > 8 ? space.tight : space.in;
    boxes.set(n.id, {
      key: key(n.id), id: n.id, kind: n.kind, outGap: space.out, inGap,
      h: Math.max(heights.get(n.id), out * space.out + 10, into * inGap + 10),
    });
  }
  return { boxes, depth, back, outs, deepest: Math.max(0, ...depth.values()), first };
}

/**
 * @param model    {nodes: Map, edges: []}
 * @param lanes    from lanesOf
 * @param heights  node id -> the height its text needs
 * @param labels   edge -> the width of the label it starts with, 0 for none
 * @param room     spacing that replaces the defaults, for taller labels
 */
function layout(model, lanes, heights, labels, narrow, room = {}) {
  const space = { ...(narrow ? SPACE.narrow : SPACE.wide), ...room };
  const grouped = lanes.length > 1 || !!lanes[0]?.root;
  const parts = lanes.map((lane, i) => laneColumns(model, lane, id => (grouped ? `${i}/${id}` : id), heights, space));
  const deepest = Math.max(0, ...parts.map(p => p.deepest));
  const ranks = deepest + 3;
  const columns = Array.from({ length: ranks }, () => []);
  const boxes = new Map();
  const links = [];
  const bands = [];
  const backs = parts.reduce((n, p) => n + p.back.size, 0);
  let top = HEAD;

  parts.forEach((part, at) => {
    const lane = lanes[at];
    const rankOf = v => (v.kind === 'router' ? part.depth.get(v.id) : v.kind === 'model' ? deepest + 1 : deepest + 2);
    const own = Array.from({ length: ranks }, () => []);
    const put = v => {
      v.in = [];
      v.out = [];
      v.lane = at;
      own[v.rank].push(v);
    };
    // Insert in the order a reader meets them, so related boxes start close together.
    const added = new Set();
    const insert = id => {
      const v = part.boxes.get(id);
      if (!v || added.has(id)) return;
      added.add(id);
      v.rank = rankOf(v);
      put(v);
      (part.outs.get(id) || []).forEach(e => insert(e.to));
    };
    [...part.first.map(r => r.id), ...lane.nodes].forEach(insert);

    const mine = [];
    for (const e of lane.edges) {
      const a = part.boxes.get(e.from);
      const b = part.boxes.get(e.to);
      const link = { key: `${a.key}>${b.key}:${e.id}`, edge: e, from: a, to: b, chain: [], back: part.back.has(e.id) || b.rank <= a.rank };
      mine.push(link);
      if (link.back) continue;
      let prev = a;
      for (let rank = a.rank + 1; rank < b.rank; rank++) {
        const dummy = { dummy: true, rank, h: DUMMY, key: `${link.key}@${rank}` };
        put(dummy);
        link.chain.push(dummy);
        prev.out.push(dummy);
        dummy.in.push(prev);
        prev = dummy;
      }
      prev.out.push(b);
      b.in.push(prev);
    }

    const index = () => own.forEach(c => c.forEach((v, i) => { v.i = i; }));
    index();
    for (let pass = 0; pass < 4; pass++) {
      for (const side of ['in', 'out']) {
        const sweep = side === 'in' ? own.slice(1) : own.slice(0, -1).reverse();
        for (const column of sweep) {
          for (const v of column) v.bary = v[side].length ? v[side].reduce((s, u) => s + u.i, 0) / v[side].length : v.i;
          column.sort((a, b) => a.bary - b.bary || a.i - b.i);
          index();
        }
      }
    }
    untangle(own);
    for (const column of own) column.sort((a, b) => a.i - b.i);
    for (const column of own) {
      let y = 0;
      for (const v of column) { v.y = y; y += v.h + space.gapY; }
    }
    for (let pass = 0; pass < 6; pass++) {
      const forward = pass % 2 === 0;
      for (const column of forward ? own.slice(1) : own.slice(0, -1).reverse()) {
        for (const v of column) {
          const near = forward ? v.in : v.out;
          v.want = near.length ? near.reduce((s, u) => s + centre(u), 0) / near.length : centre(v);
        }
        place(column, space.gapY);
      }
    }

    const all = own.flat();
    const shift = top - Math.min(...all.map(v => v.y));
    for (const v of all) v.y += shift;
    const bottom = Math.max(...all.map(v => v.y + v.h));
    const loops = mine.filter(l => l.back);
    loops.forEach((l, i) => { l.low = bottom + 16 + i * 10; });
    const end = bottom + (loops.length ? 14 + loops.length * 10 : 0);
    bands.push({ root: lane.root, y: top - space.lane / 3, h: end - top + (space.lane * 2) / 3 });
    top = end + space.lane;
    own.forEach((c, rank) => columns[rank].push(...c));
    for (const v of part.boxes.values()) boxes.set(v.key, v);
    links.push(...mine);
  });

  const kindAt = rank => (rank <= deepest ? 'router' : rank === deepest + 1 ? 'model' : 'provider');
  const colW = columns.map((_, rank) => space.width[kindAt(rank)]);

  /* Ports: ordered by where the other end is, so neighbouring edges do not cross. */
  const exits = new Map();
  const entries = new Map();
  for (const l of links) {
    exits.set(l.from, [...(exits.get(l.from) || []), l]);
    entries.set(l.to, [...(entries.get(l.to) || []), l]);
  }
  const ends = (map, other, gap, set) => {
    for (const [v, list] of map) {
      list.sort((a, b) => (a.back - b.back) || centre(other(a)) - centre(other(b)));
      list.forEach((l, i) => set(l, centre(v) + (i - (list.length - 1) / 2) * gap(v), list.length));
    }
  };
  ends(exits, l => l.chain[0] || l.to, v => v.outGap, (l, y) => { l.sy = y; });
  ends(entries, l => l.chain.at(-1) || l.from, v => v.inGap, (l, y, n) => { l.ey = y; l.shared = n > 1; });

  /* No two level runs may lie on top of each other. Two can only meet if they use the
     same gap. A card's ways in, or out, move together; the larger groups are placed
     first, since the small ones find room more easily. */
  const used = new Map();
  const take = (gap, y, l) => used.set(gap, [...(used.get(gap) || []), { y, l }]);
  const free = (gap, y, l) => !(used.get(gap) || []).some(u => u.l !== l && Math.abs(u.y - y) < 3);
  const nudge = (fits, reach) => {
    for (let d = 0; d <= reach; d += 0.5) {
      if (fits(d)) return d;
      if (d && fits(-d)) return -d;
    }
    return null;
  };
  const groups = [
    ...[...entries].map(([v, list]) => ({ list, end: 'ey', gap: v.rank - 1 })),
    ...[...exits].map(([v, list]) => ({ list, end: 'sy', gap: v.rank })),
  ].sort((a, b) => b.list.length - a.list.length);
  for (const { list, end, gap } of groups) {
    const by = nudge(d => list.every(l => free(gap, l[end] + d, l)), 11) ?? 0;
    for (const l of list) {
      l[end] += by;
      take(gap, l[end], l);
    }
  }
  // A node passed through may take any free height that does not cross a card.
  const inCard = (rank, y) => columns[rank].some(c => !c.dummy && y > c.y - 3 && y < c.y + c.h + 3);
  for (const l of links) {
    for (const v of l.chain) {
      const y = centre(v);
      // Anywhere below the headings will do: a detour reads better than two lines in one.
      const fits = d => y + d > HEAD && !inCard(v.rank, y + d) && free(v.rank - 1, y + d, l) && free(v.rank, y + d, l);
      v.level = y + (nudge(fits, 4000) ?? 0);
      take(v.rank - 1, v.level, l);
      take(v.rank, v.level, l);
    }
  }

  /* A connection is a series of hops, each a vertical stretch in one gap (-1 is the
     margin left of the first column). Nodes it passes through keep it level. */
  const hops = new Map();
  const hop = (gap, l, from, to) => {
    const h = { l, from, to };
    hops.set(gap, [...(hops.get(gap) || []), h]);
    return h;
  };
  for (const l of links) {
    if (l.back) {
      l.hops = [hop(l.from.rank, l, l.sy, l.low), hop(l.to.rank - 1, l, l.low, l.ey)];
      continue;
    }
    let y = l.sy;
    l.hops = l.chain.map(v => {
      const h = hop(v.rank - 1, l, y, v.level);
      y = h.to;
      return h;
    });
    l.hops.push(hop(l.to.rank - 1, l, y, l.ey));
  }

  /* Channels. Among stretches that overlap, going down the lower start turns first and
     going up the higher one does, which keeps them from crossing each other. */
  const channels = new Map();
  for (const [gap, list] of hops) {
    const turning = list.filter(h => Math.abs(h.to - h.from) >= 1);
    const down = turning.filter(h => h.to > h.from).sort((a, b) => b.from - a.from);
    const up = turning.filter(h => h.to < h.from).sort((a, b) => a.from - b.from);
    const placed = [];
    for (const h of [...down, ...up]) {
      const [top, bottom] = [Math.min(h.from, h.to) - 6, Math.max(h.from, h.to) + 6];
      const taken = placed.filter(p => p.top < bottom && top < p.bottom);
      h.channel = taken.reduce((n, p) => Math.max(n, p.channel + 1), 0);
      placed.push({ top, bottom, channel: h.channel });
    }
    channels.set(gap, placed.reduce((n, p) => Math.max(n, p.channel + 1), 0));
  }

  // Room before the first turn for the labels that start in that gap.
  const stubs = new Map();
  for (const l of links) {
    const wide = labels(l.edge, lanes[l.from.lane].root);
    if (wide) stubs.set(l.from.rank, Math.max(stubs.get(l.from.rank) || 0, wide + 10));
  }
  const stubAt = gap => stubs.get(gap) || space.stub;
  const tailAt = gap => (gap >= deepest + 1 ? 8 : space.tail);
  const needed = gap => (channels.get(gap) ? stubAt(gap) + (channels.get(gap) - 1) * space.channel + tailAt(gap) : stubs.get(gap) ? stubAt(gap) + 24 : 0);
  const least = rank => (rank < deepest ? space.between : rank === deepest ? space.toModel : space.toProvider);

  const margin = backs ? Math.max(narrow ? 40 : 60, needed(-1)) : narrow ? 8 : 16;
  const colX = [];
  colW.reduce((x, w, rank) => { colX.push(x); return x + w + Math.max(least(rank), needed(rank)); }, margin);
  for (const column of columns) {
    for (const v of column) {
      v.x = colX[v.rank];
      v.w = colW[v.rank];
    }
  }

  const left = gap => (gap < 0 ? 0 : colX[gap] + colW[gap]);
  const turnAt = (gap, h) => {
    const room = (gap < 0 ? margin : (colX[gap + 1] ?? left(gap) + least(gap)) - left(gap)) - stubAt(gap) - tailAt(gap);
    const n = channels.get(gap) || 1;
    // Centred in whatever the gap has to spare.
    return left(gap) + stubAt(gap) + Math.max(0, room - (n - 1) * space.channel) / 2 + h.channel * space.channel;
  };
  for (const [gap, list] of hops) for (const h of list) if (h.channel !== undefined) h.x = turnAt(gap, h);
  for (const l of links) {
    l.start = [l.from.x + l.from.w, l.sy];
    l.end = [l.to.x, l.ey];
    l.d = route(l);
  }

  const bottom = Math.max(HEAD, ...bands.map(b => b.y + b.h));
  return {
    boxes, links, columns, bands, grouped, space, narrow,
    width: colX.at(-1) + colW.at(-1) + (backs ? 16 : narrow ? 8 : 16),
    height: bottom + 16,
    heads: [
      { x: colX[0], rank: 'routers' },
      deepest > 0 && { x: colX[1], rank: 'nested' },
      { x: colX[deepest + 1], rank: 'models' },
      { x: colX[deepest + 2], rank: 'servedBy' },
    ].filter(Boolean),
  };
}

/** Level runs joined by vertical stretches, with rounded corners. */
function route(l) {
  const points = [l.start];
  for (const h of l.hops) if (h.x !== undefined) points.push([h.x, h.from], [h.x, h.to]);
  points.push(l.end);
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i + 1 < points.length; i++) {
    const [px, py] = points[i - 1];
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    const before = Math.hypot(x - px, y - py);
    const after = Math.hypot(nx - x, ny - y);
    const r = Math.min(7, before / 2, after / 2);
    if (r < 0.5) { d += ` L${x} ${y}`; continue; }
    d += ` L${x - ((x - px) / before) * r} ${y - ((y - py) / before) * r} Q${x} ${y} ${x + ((nx - x) / after) * r} ${y + ((ny - y) / after) * r}`;
  }
  return `${d} L${l.end[0]} ${l.end[1]}`;
}
