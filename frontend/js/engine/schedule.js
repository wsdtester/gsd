/* 排期求解：候选组合已定后，在「时间段桶」内枚举拍摄顺序，并按光影窗 / 营业时间 / 避峰 / 转场打分取最优。
 * 纯函数，不依赖 DOM；路网与评分口径由调用方通过 env 注入，便于在 Node 下单测。
 *
 * env = {
 *   sun: { duskStart, duskEnd },
 *   peakStart, peakEnd,   // 片区避峰时段；候选点带 cand.peakWindow（逐小时客流算出的高峰）时改用它
 *   planLeg(fromLl, toLl, notBefore, desiredArrive) -> { km, mins, arrive, periods, key },
 *   candidateScore(cand) -> number,
 *   isRain: boolean,
 *   indoorLegMinutes(scene, cand) -> number | null,
 * }
 * pool 项：{ scene, cand, slot, dur }
 */

export const SLOT_ORDER = ["dawn", "wide", "dusk", "night"];
export const SLOT_WINDOW = { dawn: [5.75, 8.2], wide: [8.0, 17.2], dusk: [16.7, 18.8], night: [18.4, 22.2] };
export const MAX_FULL_PERMUTE = 4;
export const MAX_ORDER_COMBOS = 120;
export const MAX_JOINT_COMBOS = 1000;
// 开拍越晚，后面越容易被营业时间 / 日落窗挤掉：同分时优先让早开门、能早拍的场次先拍。
const LATE_START_PENALTY_PER_HOUR = 4;

export function fmtHour(h) {
  const clamped = Math.max(0, Math.min(24, Number(h) || 0));
  let hh = Math.floor(clamped + 1e-6);
  let mm = Math.round((clamped - hh) * 60);
  if (mm === 60) { hh += 1; mm = 0; }
  if (hh >= 24) return "24:00";
  return String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
}

export function computeDuskWindow(computeSunAt, lnglat, shootDate) {
  const ll = lnglat && lnglat.length === 2 ? lnglat : [121.49, 31.24];
  function fallThrough(target, fallback) {
    let prevH = 12;
    let prevA = computeSunAt(12, ll, shootDate).alt;
    for (let h = 12.1; h <= 20.5; h += 0.1) {
      const a = computeSunAt(h, ll, shootDate).alt;
      if (prevA >= target && a <= target) {
        const t = prevA === a ? 0 : (prevA - target) / (prevA - a);
        return prevH + t * (h - prevH);
      }
      prevH = h;
      prevA = a;
    }
    return fallback;
  }
  return {
    duskStart: fallThrough(25, 15.9),
    duskEnd: fallThrough(5, 17.35),
  };
}

export function parseOpens(str) {
  if (!str) return [[0, 24]];
  const spans = [];
  String(str).split(/,|，/).forEach(function (part) {
    const m = part.trim().match(/(\d{1,2}):(\d{2})\s*[-–~]\s*(\d{1,2}):(\d{2})/);
    if (m) spans.push([+m[1] + +m[2] / 60, +m[3] + +m[4] / 60]);
  });
  return spans.length ? spans : [[0, 24]];
}

export function fitStart(opens, earliest, dur) {
  for (let i = 0; i < opens.length; i++) {
    const s = Math.max(earliest, opens[i][0]);
    if (s + dur <= opens[i][1] + 0.02) return { start: s, hit: true };
  }
  return { start: earliest, hit: false };
}

function byScriptNo(a, b) {
  return (a.scene.scriptNo || 0) - (b.scene.scriptNo || 0);
}

export function groupBySlot(pool) {
  const groups = { dawn: [], wide: [], dusk: [], night: [] };
  (pool || []).forEach(function (it) {
    (groups[it.slot] || groups.wide).push(it);
  });
  SLOT_ORDER.forEach(function (slot) { groups[slot].sort(byScriptNo); });
  return groups;
}

function permutations(list) {
  if (list.length <= 1) return [list.slice()];
  const out = [];
  list.forEach(function (item, i) {
    const rest = list.slice(0, i).concat(list.slice(i + 1));
    permutations(rest).forEach(function (tail) { out.push([item].concat(tail)); });
  });
  return out;
}

function peakOf(cand, env) {
  const own = cand && cand.peakWindow;
  return own ? { start: own.start, end: own.end, own: true } : { start: env.peakStart, end: env.peakEnd, own: false };
}

// 热门黄昏点最早几点开拍。用点位自己的高峰时，如果等到高峰结束就赶不上光线，就不等（改由扣分换点）。
function duskFloor(it, env) {
  if (it.slot !== "dusk" || !it.cand.crowdHot) return 0;
  const peak = peakOf(it.cand, env);
  if (peak.own && peak.end + it.dur > env.sun.duskEnd + 0.08) return 0;
  return peak.end;
}

// 桶内较大时的启发式：按「最早可开拍时刻」升序，晚开门的放后面，热门黄昏点让到避峰结束后。
export function heuristicOrder(list, env) {
  function key(it) {
    const opens = parseOpens(it.cand.openHours || it.scene.openHours);
    return Math.max(opens[0][0], duskFloor(it, env));
  }
  return list.slice().sort(function (a, b) {
    return key(a) - key(b) || byScriptNo(a, b);
  });
}

function slotOrderings(list, env) {
  if (list.length <= 1) return [list.slice()];
  if (list.length <= MAX_FULL_PERMUTE) return permutations(list);
  return [heuristicOrder(list, env)];
}

/* 全部可枚举的桶内顺序组合；第一项恒为剧情序，平分时保留剧情序。 */
export function enumerateOrders(pool, env) {
  const groups = groupBySlot(pool);
  const options = {};
  SLOT_ORDER.forEach(function (slot) { options[slot] = slotOrderings(groups[slot], env); });
  function total() {
    return SLOT_ORDER.reduce(function (n, slot) { return n * options[slot].length; }, 1);
  }
  while (total() > MAX_ORDER_COMBOS) {
    let widest = null;
    SLOT_ORDER.forEach(function (slot) {
      if (options[slot].length > 1 && (!widest || options[slot].length > options[widest].length)) widest = slot;
    });
    if (!widest) break;
    options[widest] = [heuristicOrder(groups[widest], env)];
  }
  let combos = [{}];
  SLOT_ORDER.forEach(function (slot) {
    const next = [];
    combos.forEach(function (base) {
      options[slot].forEach(function (seq) {
        const o = Object.assign({}, base);
        o[slot] = seq;
        next.push(o);
      });
    });
    combos = next;
  });
  return combos;
}

/* 按给定的桶内顺序依次排入。order 缺省时用剧情序。 */
export function assemble(pool, env, order) {
  const sun = env.sun;
  const groups = groupBySlot(pool);
  const seqOf = function (slot) { return (order && order[slot]) || groups[slot]; };
  const blocks = [];
  let cursor = 6;
  let prev = null;
  function take(it, earliest) {
    // 热门点的黄昏强光影窗：拖到避峰结束再开拍，并卡在高度角 ≥5° 之前
    earliest = Math.max(earliest, duskFloor(it, env));
    let travel = null;
    if (prev) travel = env.planLeg(prev.cand.lnglat, it.cand.lnglat, cursor, Math.max(earliest, cursor));
    const opens = parseOpens(it.cand.openHours || it.scene.openHours);
    const arrive = travel ? Math.max(earliest, travel.arrive) : earliest;
    const fit = fitStart(opens, arrive, it.dur);
    if (travel && fit.hit && fit.start - travel.mins / 60 > cursor + 0.3) {
      travel = env.planLeg(prev.cand.lnglat, it.cand.lnglat, cursor, fit.start);
    }
    const start = fit.start;
    const end = start + it.dur;
    const peak = peakOf(it.cand, env);
    let lightOk = true;
    if (it.slot === "dusk") lightOk = start >= sun.duskStart - 0.08 && end <= sun.duskEnd + 0.08;
    else if (it.slot === "dawn") lightOk = end <= 8.5;
    const ready = prev ? cursor + (travel ? travel.mins : 0) / 60 : start;
    blocks.push({
      scene: it.scene,
      cand: it.cand,
      slot: it.slot,
      start: start,
      end: end,
      wait: Math.max(0, start - ready),
      km: travel ? travel.km : 0,
      transitMin: travel ? travel.mins : 0,
      traffic: travel ? travel.periods : null,
      trafficKey: travel ? travel.key : "",
      windowHit: fit.hit && lightOk,
      hot: !!it.cand.crowdHot,
      peakHit: !it.cand.crowdHot || start < peak.start || start >= peak.end,
    });
    cursor = end;
    prev = it;
  }
  seqOf("dawn").forEach(function (it) { take(it, 6); });
  seqOf("wide").forEach(function (it) { take(it, cursor); });
  seqOf("dusk").forEach(function (it) { take(it, Math.max(sun.duskStart, cursor)); });
  seqOf("night").forEach(function (it) { take(it, Math.max(18.5, cursor)); });
  blocks.forEach(function (b, i) { b.shootNo = i + 1; });

  let km = 0;
  let transit = 0;
  let windowHits = 0;
  let peakHits = 0;
  let peakTotal = 0;
  let days = blocks.length ? 1 : 0;
  let prevEnd = -1;
  blocks.forEach(function (b) {
    if (prevEnd >= 0 && b.start + 0.05 < prevEnd) days += 1;
    prevEnd = b.end;
    km += b.km;
    transit += b.transitMin;
    if (b.windowHit) windowHits += 1;
    if (b.hot) {
      peakTotal += 1;
      if (b.peakHit) peakHits += 1;
    }
  });
  return {
    blocks: blocks,
    km: km,
    transit: transit,
    days: days,
    windowHits: windowHits,
    windowTotal: blocks.length,
    peakHits: peakHits,
    peakTotal: peakTotal,
  };
}

export function scorePlan(plan, env) {
  const sun = env.sun;
  let score = 0;
  plan.blocks.forEach(function (b) {
    score += env.candidateScore(b.cand) * 10;
    if (b.transitMin > 12) score -= (b.transitMin - 12) * 1.4;
    score -= b.km * 1.5;
    score -= b.start * LATE_START_PENALTY_PER_HOUR;
    if (!b.windowHit) score -= 460;
    const peak = peakOf(b.cand, env);
    if (b.hot && b.start >= peak.start && b.start < peak.end) score -= b.slot === "wide" || peak.own ? 170 : 8;
    if (env.isRain && b.scene.slot !== "night" && !b.cand.indoor) score -= 520;
    if (env.isRain && b.cand.indoor) {
      const mins = env.indoorLegMinutes ? env.indoorLegMinutes(b.scene, b.cand) : null;
      if (mins != null && mins > 15) score -= (mins - 15) * 26;
    }
    if (b.slot === "dusk" && b.end > sun.duskEnd + 0.08) score -= 80;
  });
  score -= Math.max(0, plan.days - 1) * 900;
  return score;
}

/* 在候选已定的前提下，枚举桶内顺序取最优。返回 { plan, order, score, tried, shotOrder }。 */
export function solveOrders(pool, env) {
  const all = enumerateOrders(pool, env);
  let best = null;
  all.forEach(function (order) {
    const plan = assemble(pool, env, order);
    const score = scorePlan(plan, env);
    if (!best || score > best.score) best = { plan: plan, order: order, score: score };
  });
  best.tried = all.length;
  best.shotOrder = best.plan.blocks.map(function (b) { return b.scene.id; });
  return best;
}

function defaultSlotOf(scene, cand, isRain) {
  if (isRain && cand && cand.indoor && scene.slot !== "night") return "wide";
  return scene.slot || "wide";
}

function intersectWindows(opens, win) {
  const out = [];
  opens.forEach(function (seg) {
    const a = Math.max(seg[0], win[0]);
    const b = Math.min(seg[1], win[1]);
    if (b - a > 0.2) out.push([a, b]);
  });
  return out;
}

function placeOnDay(fromLl, toLl, cursor, opens, dur, winStart, env) {
  let travel = null;
  let arrive = winStart;
  if (fromLl) {
    travel = env.planLeg(fromLl, toLl, cursor, Math.max(winStart, cursor));
    arrive = Math.max(winStart, travel.arrive);
  }
  const fit = fitStart(opens, arrive, dur);
  if (!fit.hit) return null;
  if (fromLl && fit.start - travel.mins / 60 > cursor + 0.3) {
    travel = env.planLeg(fromLl, toLl, cursor, fit.start);
  }
  return { start: fit.start, end: fit.start + dur, travel: travel, hit: true };
}

/* 多候选联合选点 + 桶内顺序枚举。MCP 与 CLI 直接调用；Web 工作台复用其中的 solveOrders / scorePlan，选点递归在 workspace.js 内。 */
export function solveJointPlan(scenes, env, opts) {
  const options = opts || {};
  const maxCombos = options.maxCombos || MAX_JOINT_COMBOS;
  const slotOf = options.slotOf || function (sc, c) { return defaultSlotOf(sc, c, !!env.isRain); };
  const valid = [];
  (scenes || []).forEach(function (sc) {
    const cands = (sc && sc.candidates) || [];
    let indices = cands
      .map(function (_, idx) { return idx; })
      .filter(function (idx) { return cands[idx] && cands[idx].lnglat && !cands[idx].comicOnly; });
    if (!indices.length) return;
    if (sc.pinnedIndex != null && cands[sc.pinnedIndex] && cands[sc.pinnedIndex].lnglat && !cands[sc.pinnedIndex].comicOnly) {
      indices = [sc.pinnedIndex];
    } else {
      indices.sort(function (a, b) { return env.candidateScore(cands[b]) - env.candidateScore(cands[a]); });
    }
    valid.push({ scene: sc, indices: indices });
  });
  if (!valid.length) {
    return {
      plan: assemble([], env, null),
      picks: [],
      score: 0,
      combosTried: 0,
      ordersTried: 0,
      shotOrder: [],
    };
  }
  const totalCombos = function () {
    return valid.reduce(function (n, item) { return n * item.indices.length; }, 1);
  };
  while (totalCombos() > maxCombos) {
    let widest = null;
    valid.forEach(function (item) {
      if (item.indices.length > 1 && (!widest || item.indices.length > widest.indices.length)) widest = item;
    });
    if (!widest) break;
    widest.indices = widest.indices.slice(0, widest.indices.length - 1);
  }

  let bestScore = -1e15;
  let bestPlan = null;
  let bestPicks = null;
  let combosTried = 0;
  let ordersTried = 0;
  const chosen = new Array(valid.length);

  function rec(i) {
    if (i === valid.length) {
      combosTried += 1;
      const pool = valid.map(function (item, idx) {
        const cand = item.scene.candidates[chosen[idx]];
        return {
          scene: item.scene,
          cand: cand,
          slot: slotOf(item.scene, cand),
          dur: item.scene.dur || 1,
        };
      });
      const solved = solveOrders(pool, env);
      ordersTried += solved.tried;
      if (solved.score > bestScore) {
        bestScore = solved.score;
        bestPlan = solved.plan;
        bestPicks = chosen.slice();
      }
      return;
    }
    const list = valid[i].indices;
    for (let k = 0; k < list.length; k++) {
      chosen[i] = list[k];
      rec(i + 1);
    }
  }
  rec(0);

  return {
    plan: bestPlan,
    picks: valid.map(function (item, idx) {
      return { scene: item.scene, candidateIndex: bestPicks[idx], candidate: item.scene.candidates[bestPicks[idx]] };
    }),
    score: bestScore,
    combosTried: combosTried,
    ordersTried: ordersTried,
    shotOrder: bestPlan ? bestPlan.blocks.map(function (b) { return b.scene.id; }) : [],
  };
}

/* 基线对照：按剧情出场顺序 + 每幕单幕贪心选点。 */
export function buildStoryBaseline(scenes, env, opts) {
  const options = opts || {};
  const sun = env.sun;
  const wins = {
    dawn: SLOT_WINDOW.dawn,
    wide: SLOT_WINDOW.wide,
    dusk: [sun.duskStart, sun.duskEnd],
    night: SLOT_WINDOW.night,
  };
  const pickGreedy = options.greedyCandidate || function (sc) {
    const cands = ((sc && sc.candidates) || []).filter(function (c) { return c && c.lnglat && !c.comicOnly; });
    if (!cands.length) return null;
    return cands.slice().sort(function (a, b) {
      const fa = (a.scores && Number.isFinite(a.scores.fit)) ? a.scores.fit : env.candidateScore(a);
      const fb = (b.scores && Number.isFinite(b.scores.fit)) ? b.scores.fit : env.candidateScore(b);
      return fb - fa;
    })[0];
  };
  let day = 0;
  let cursor = 5.5;
  let prev = null;
  let km = 0;
  let transit = 0;
  const points = [];
  (scenes || []).forEach(function (sc) {
    const cand = pickGreedy(sc);
    if (!cand || !cand.lnglat) return;
    const win = wins[sc.slot] || wins.wide;
    const opens = intersectWindows(parseOpens(cand.openHours || sc.openHours), win);
    const spans = opens.length ? opens : [win];
    let placed = placeOnDay(prev && prev.lnglat, cand.lnglat, cursor, spans, sc.dur || 1, win[0], env);
    if (!placed) {
      day += 1;
      cursor = 5.5;
      placed = placeOnDay(prev && prev.lnglat, cand.lnglat, cursor, spans, sc.dur || 1, win[0], env);
    }
    if (!placed) placed = { start: win[0], end: win[0] + (sc.dur || 1), travel: null };
    if (!points.length) day = 1;
    if (placed.travel) {
      km += placed.travel.km;
      transit += placed.travel.mins;
    }
    points.push({ scene: sc, cand: cand, day: day, start: placed.start, end: placed.end });
    cursor = placed.end;
    prev = cand;
  });
  return {
    km: +km.toFixed(1),
    transit: transit,
    days: points.length ? day : 0,
    points: points,
    storyOrder: points.map(function (p) { return p.scene.scriptNo || p.scene.id; }).join("→"),
  };
}
