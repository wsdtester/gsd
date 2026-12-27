/* 排程可能用到的场次对，候选点两两求路：
 * - 时间段桶间：清晨 → 白天 → 黄昏 → 夜晚，相邻非空桶的场次两两互通（桶内顺序可变，边界场次不固定）；
 * - 桶内：不超过 4 场时任意有序对都要，超过 4 场只取剧情序相邻（与求解器的启发式排序对应）。 */

const SLOT_ORDER = ["dawn", "wide", "dusk", "night"];

function slotOf(scene, isRain) {
  if (isRain && scene.slot !== "night") {
    const idx = scene.rainCandidate || 0;
    const cand = scene.candidates && scene.candidates[idx];
    if (cand && cand.indoor) return "wide";
  }
  return scene.slot || "wide";
}

function sequence(scenes, isRain) {
  const groups = { dawn: [], wide: [], dusk: [], night: [] };
  (scenes || []).forEach(function (scene) {
    if (!scene || scene.status === "不可用" || scene.pendingLocation) return;
    const slot = slotOf(scene, isRain);
    (groups[slot] || groups.wide).push(scene);
  });
  const seq = [];
  SLOT_ORDER.forEach(function (slot) {
    groups[slot].sort(function (a, b) { return (a.scriptNo || 0) - (b.scriptNo || 0); });
    groups[slot].forEach(function (scene) { seq.push(scene); });
  });
  return seq;
}

function pushPairs(jobs, seen, fromScene, toScene) {
  (fromScene.candidates || []).forEach(function (from) {
    (toScene.candidates || []).forEach(function (to) {
      if (!from.lnglat || !to.lnglat) return;
      const key = from.lnglat[0].toFixed(5) + "," + from.lnglat[1].toFixed(5) + ">" + to.lnglat[0].toFixed(5) + "," + to.lnglat[1].toFixed(5);
      if (seen[key]) return;
      seen[key] = true;
      jobs.push({
        fromLl: from.lnglat,
        toLl: to.lnglat,
        from: { lng: from.lnglat[0], lat: from.lnglat[1], poiId: from.poiId || "" },
        to: { lng: to.lnglat[0], lat: to.lnglat[1], poiId: to.poiId || "" },
      });
    });
  });
}

const MAX_FULL_PAIRS = 4;
const MAX_BOUNDARY_PAIRS = 16;

function groupsOf(scenes, isRain) {
  const groups = { dawn: [], wide: [], dusk: [], night: [] };
  sequence(scenes, isRain).forEach(function (scene) {
    groups[slotOf(scene, isRain)].push(scene);
  });
  return groups;
}

export function matrixJobs(scenes, isRain) {
  const groups = groupsOf(scenes, isRain);
  const jobs = [];
  const seen = {};
  const live = SLOT_ORDER.filter(function (slot) { return groups[slot].length; });
  live.forEach(function (slot, k) {
    const list = groups[slot];
    if (list.length <= MAX_FULL_PAIRS) {
      list.forEach(function (a) {
        list.forEach(function (b) { if (a !== b) pushPairs(jobs, seen, a, b); });
      });
    } else {
      for (let i = 1; i < list.length; i++) pushPairs(jobs, seen, list[i - 1], list[i]);
    }
    const next = live[k + 1];
    if (!next) return;
    const to = groups[next];
    if (list.length * to.length <= MAX_BOUNDARY_PAIRS) {
      list.forEach(function (a) {
        to.forEach(function (b) { pushPairs(jobs, seen, a, b); });
      });
    } else {
      pushPairs(jobs, seen, list[list.length - 1], to[0]);
    }
  });
  return jobs;
}

export function jobsFromBlocks(blocks) {
  const jobs = [];
  const seen = {};
  for (let i = 1; i < (blocks || []).length; i++) {
    pushPairs(jobs, seen, blocks[i - 1].scene, blocks[i].scene);
  }
  return jobs;
}
