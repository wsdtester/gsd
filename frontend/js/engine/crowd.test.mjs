import assert from "node:assert/strict";
import test from "node:test";
import { peakWindow } from "./crowd.js";
import { assemble, scorePlan, solveJointPlan } from "./schedule.js";

function hoursWith(values) {
  const hours = new Array(24).fill(100);
  Object.entries(values).forEach(([h, n]) => { hours[h] = n; });
  return hours;
}

const env = (extra) => ({
  sun: { duskStart: 16.4, duskEnd: 17.6 },
  peakStart: 10,
  peakEnd: 17,
  isRain: false,
  candidateScore: (c) => c.score,
  indoorLegMinutes: () => null,
  planLeg: (from, to, notBefore) => ({ km: 1, mins: 6, arrive: notBefore + 0.1, periods: null, key: "mid" }),
  ...extra,
});

const cand = (extra) => ({ name: "点", lnglat: [121.49, 31.24], openHours: "00:00–24:00", score: 80, crowdHot: true, ...extra });
const block = (slot, c, extra) => assemble([{ scene: { id: "s", slot }, cand: c, slot, dur: 0.45 }], env(extra), null);

test("高峰时段包住最大值，只延伸到不低于峰值 75% 的相邻小时", () => {
  assert.deepEqual(peakWindow(hoursWith({ 11: 800, 12: 1000, 13: 750, 14: 700, 19: 900 })), { start: 11, end: 14 });
  assert.deepEqual(peakWindow(hoursWith({ 23: 900 })), { start: 23, end: 24 });
});

test("缺失的小时不算高峰；没有任何人数时返回 null", () => {
  const hours = new Array(24).fill(null);
  assert.equal(peakWindow(hours), null);
  assert.equal(peakWindow(new Array(24).fill(0)), null);
  assert.equal(peakWindow(undefined), null);
  hours[9] = 500;
  assert.deepEqual(peakWindow(hours), { start: 9, end: 10 });
});

test("每个点按自己的高峰判断是否避开", () => {
  const morning = cand({ openHours: "08:00–18:00", peakWindow: { start: 8, end: 10 } });
  assert.equal(block("wide", morning).blocks[0].peakHit, false, "8 点开拍撞上自己的早高峰");
  const evening = cand({ openHours: "08:00–18:00", peakWindow: { start: 18, end: 20 } });
  assert.equal(block("wide", evening).blocks[0].peakHit, true, "同一时刻对晚高峰的点不算撞上");
});

test("黄昏场：高峰结束后还有光就等一等", () => {
  const plan = block("dusk", cand({ peakWindow: { start: 15, end: 17 } }));
  assert.equal(plan.blocks[0].start, 17);
  assert.equal(plan.blocks[0].windowHit, true);
  assert.equal(plan.blocks[0].peakHit, true);
});

test("黄昏场：等到高峰结束会错过光线时不等，改为扣分", () => {
  const busy = cand({ peakWindow: { start: 16, end: 19 } });
  const plan = block("dusk", busy);
  assert.equal(plan.blocks[0].start, 16.4);
  assert.equal(plan.blocks[0].windowHit, true);
  assert.equal(plan.blocks[0].peakHit, false);
  const quiet = block("dusk", cand({ crowdHot: false }));
  assert.ok(scorePlan(quiet, env()) - scorePlan(plan, env()) >= 100);
});

test("求解器会换到人少的候选点", () => {
  const busy = cand({ name: "热门", score: 85, peakWindow: { start: 16, end: 19 } });
  const calm = cand({ name: "清静", score: 80, crowdHot: false });
  const solved = solveJointPlan([{ id: "s", slot: "dusk", dur: 0.45, candidates: [busy, calm] }], env());
  assert.equal(solved.picks[0].candidate.name, "清静");
});

test("没有客流数据时仍用片区避峰时段", () => {
  const plan = block("dusk", cand({}), { sun: { duskStart: 16.4, duskEnd: 18 } });
  assert.equal(plan.blocks[0].start, 17);
  const same = block("dusk", cand({ peakWindow: null }), { sun: { duskStart: 16.4, duskEnd: 18 } });
  const key = (p) => p.blocks.map((b) => [b.start, b.windowHit, b.peakHit]);
  assert.deepEqual(key(plan), key(same));
});
