import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";
import { assemble, buildStoryBaseline, enumerateOrders, scorePlan, solveJointPlan, solveOrders, parseOpens } from "./schedule.js";
import { matrixJobs, jobsFromBlocks } from "./roads.js";

// 直接读取上海样板数据，保证测试跟着产品数据走
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(new URL("../workspace-data.js", import.meta.url), "utf8"), sandbox);
const SCENES = sandbox.window.LENSPIN_WORKSPACE.scenes;

function distKm(a, b) {
  const rad = Math.PI / 180;
  const dx = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * rad) * 111.32;
  const dy = (b[1] - a[1]) * 110.57;
  return Math.hypot(dx, dy);
}

function makeEnv(extra) {
  return {
    sun: { duskStart: 16.4, duskEnd: 17.6 },
    peakStart: 10,
    peakEnd: 17,
    isRain: false,
    candidateScore: (c) => Math.round(((c.scores && c.scores.fit) || 0) * 0.25 + ((c.scores && c.scores.route) || 0) * 0.25 +
      ((c.scores && c.scores.rep) || 0) * 0.25 + ((c.scores && c.scores.logistics) || 0) * 0.25),
    indoorLegMinutes: () => null,
    planLeg(from, to, notBefore, desiredArrive) {
      const km = distKm(from, to) * 1.35;
      const mins = Math.max(4, Math.round(km / 0.4));
      const leave = Math.max(notBefore, desiredArrive - mins / 60);
      return { km, mins, leave, arrive: leave + mins / 60, periods: { dawn: mins, mid: mins, peak: mins }, key: "mid" };
    },
    ...extra,
  };
}

function poolOf(scenes) {
  return scenes.map((scene) => ({
    scene, cand: scene.candidates[scene.selectedCandidate || 0], slot: scene.slot, dur: scene.dur,
  }));
}

const ids = (plan) => plan.blocks.map((b) => b.scene.id);

test("桶内顺序可枚举：同桶 2 场有 2 种排法，剧情序排第一", () => {
  const env = makeEnv();
  const orders = enumerateOrders(poolOf(SCENES), env);
  assert.equal(orders.length, 2 * 2, "白天桶 2 场 × 黄昏桶 2 场");
  assert.deepEqual(orders[0].wide.map((it) => it.scene.id), ["teahouse", "bookstore"]);
  assert.deepEqual(orders[0].dusk.map((it) => it.scene.id), ["waibaidu", "reunion"]);
});

test("上海样板：先拍早开门的旧书店，再等晚开门的茶馆", () => {
  const env = makeEnv();
  const pool = poolOf(SCENES);
  const storyOrder = assemble(pool, env, null);
  const best = solveOrders(pool, env);
  const order = ids(best.plan);
  assert.ok(order.indexOf("bookstore") < order.indexOf("teahouse"), "书店 09:30 开门应排在 11:00 才开门的茶馆之前: " + order);
  const book = best.plan.blocks.find((b) => b.scene.id === "bookstore");
  const tea = best.plan.blocks.find((b) => b.scene.id === "teahouse");
  assert.ok(book.start >= 9.5 - 1e-6 && tea.start >= 11 - 1e-6);
  assert.ok(best.plan.blocks.every((b) => b.windowHit), "所有场次都落在光影窗和营业时间内");
  assert.ok(best.score > scorePlan(storyOrder, env), "重排后的方案比硬按剧情序更优");
});

test("上海样板：热门黄昏点让给非热门点，避免晚霞窗被挤掉", () => {
  const env = makeEnv();
  const best = solveOrders(poolOf(SCENES), env);
  const order = ids(best.plan);
  assert.ok(order.indexOf("reunion") < order.indexOf("waibaidu"), "6 号黄昏点应先于需避峰到 17:00 的外白渡桥: " + order);
  const hot = best.plan.blocks.find((b) => b.scene.id === "waibaidu");
  assert.ok(hot.start >= 17 - 1e-6, "热门点不落在 10:00–17:00 避峰时段内");
  assert.equal(best.plan.peakHits, best.plan.peakTotal);
});

test("改避峰时段后重新求解：避峰结束提前，热门点不再被迫拖到 17:00", () => {
  const early = solveOrders(poolOf(SCENES), makeEnv({ peakEnd: 15 }));
  const hot = early.plan.blocks.find((b) => b.scene.id === "waibaidu");
  assert.ok(hot.start < 17, "避峰 10–15 点时热门黄昏点可以在日落窗开头开拍: " + hot.start);
  assert.ok(early.plan.blocks.every((b) => b.windowHit));
});

test("同时间段场次较多时限制枚举量并给出确定顺序", () => {
  const many = [];
  for (let i = 0; i < 6; i++) {
    many.push({
      scene: { id: "s" + i, scriptNo: i + 1 },
      cand: { lnglat: [121.47 + i * 0.002, 31.23], openHours: i === 0 ? "13:00–20:00" : "08:00–20:00", crowdHot: false, scores: {} },
      slot: "wide",
      dur: 0.5,
    });
  }
  const env = makeEnv();
  const orders = enumerateOrders(many, env);
  assert.equal(orders.length, 1, "超过 4 场的桶走启发式，不做全排列");
  assert.equal(orders[0].wide[orders[0].wide.length - 1].scene.id, "s0", "最晚开门的排最后");
});

test("路网预取覆盖排序会用到的桶内与桶间场次对", () => {
  const jobs = matrixJobs(SCENES, false);
  const has = (fromId, toId) => {
    const a = SCENES.find((s) => s.id === fromId);
    const b = SCENES.find((s) => s.id === toId);
    return a.candidates.every((from) => b.candidates.every((to) =>
      jobs.some((j) => j.fromLl === from.lnglat && j.toLl === to.lnglat)));
  };
  assert.ok(has("teahouse", "bookstore") && has("bookstore", "teahouse"), "白天桶内双向都要有");
  assert.ok(has("waibaidu", "reunion") && has("reunion", "waibaidu"), "黄昏桶内双向都要有");
  assert.ok(has("bookstore", "reunion") && has("teahouse", "waibaidu"), "相邻桶间所有场次对都要有");
  const best = solveOrders(poolOf(SCENES), makeEnv());
  const needed = jobsFromBlocks(best.plan.blocks);
  assert.ok(needed.every((n) => jobs.some((j) => j.fromLl === n.fromLl && j.toLl === n.toLl)), "最终方案用到的每一段路都在预取范围内");
});

test("营业时间解析：分段营业、全天默认", () => {
  assert.deepEqual(parseOpens("11:00–14:00, 17:00–21:00"), [[11, 14], [17, 21]]);
  assert.deepEqual(parseOpens(""), [[0, 24]]);
});

test("联合选点 solveJointPlan 与剧情序基线 buildStoryBaseline 共享口径", () => {
  const env = makeEnv();
  const joint = solveJointPlan(SCENES, env);
  const base = buildStoryBaseline(SCENES, env);
  assert.ok(joint.combosTried > 1, "穷举了多组候选组合: " + joint.combosTried);
  assert.ok(joint.ordersTried >= joint.combosTried, "每组候选都枚举了桶内顺序");
  assert.equal(joint.plan.days, 1, "6 幕乱序剧本联合求解应压进 1 天");
  assert.ok(base.days > joint.plan.days, "剧情序硬拍应跨多天: base=" + base.days);
  assert.ok(joint.plan.blocks.every((b) => b.windowHit), "联合求解所有场次命中时间窗");
});

test("真实路网与估算路网在相同耗时下打分一致，不因非 live 偷偷加晚高峰扣分", () => {
  const pool = poolOf(SCENES);
  const liveEnv = makeEnv({
    planLeg(from, to, notBefore, desiredArrive) {
      const km = distKm(from, to) * 1.35;
      const mins = Math.max(4, Math.round(km / 0.4));
      const leave = Math.max(notBefore, desiredArrive - mins / 60);
      return { km, mins, leave, arrive: leave + mins / 60, periods: { mid: mins, live: true, mode: "drive" }, key: "live" };
    },
  });
  const estEnv = makeEnv({
    planLeg(from, to, notBefore, desiredArrive) {
      const km = distKm(from, to) * 1.35;
      const mins = Math.max(4, Math.round(km / 0.4));
      const leave = Math.max(notBefore, desiredArrive - mins / 60);
      return { km, mins, leave, arrive: leave + mins / 60, periods: { mid: mins, live: false, mode: "estimate" }, key: "peak" };
    },
  });
  assert.equal(solveOrders(pool, liveEnv).score, solveOrders(pool, estEnv).score);
});
