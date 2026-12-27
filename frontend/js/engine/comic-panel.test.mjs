import assert from "node:assert/strict";
import test from "node:test";
import { isMockCandidate, pickReason, sourceLabel, spatialDockHtml } from "./comic-panel.js";
import { heritagePercent } from "./comic-space.js";
import { cleanAction } from "./script-flow.js";

const esc = (value) => String(value == null ? "" : value)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const fullView = {
  place: "平江路", source: "高德检索", camera: "机位", heading: 20, sun: { az: 250, alt: 8 },
  marks: [{ id: "m1", name: "思婆桥", bearing: 30, meters: 120, visibility: "unverified" }],
  landmarks: [{ id: "m1", name: "思婆桥", inFrame: true, visibility: "unverified" }],
  cameras: [{ key: "c1", name: "桥头" }], checks: ["站位"], styles: [{ id: "guoman", label: "国漫" }],
  platforms: [{ id: "generic", label: "通用", on: true }],
  shots: [{ id: "wide", label: "建立镜头", text: "远景", negative: "水印" }],
  risks: ["步行超过 25 分钟"],
  stats: [{ label: "剧后承接", value: 87, sub: "等级 A+" }],
  mix: [2, 2, 1, 0, 1, 0], mixLabels: ["咖啡", "餐饮", "公园", "写字楼", "住宅", "文化"], mixColors: ["a", "b", "c", "d", "e", "f"],
  capacityDims: [{ label: "餐饮", score: 22, max: 30, text: "7 家" }], capacityAdvice: ["夜游"], capacityScore: 87, capacity: "A+",
};

test("看点面板：三个页签，原有控件一个不少", () => {
  const html = spatialDockHtml(fullView, esc);
  assert.equal(html.match(/data-dock-tab=/g).length, 3);
  assert.equal(html.match(/data-dock-pane=/g).length, 3);
  assert.equal(html.match(/id="lockSpaceBtn"/g).length, 1);
  assert.equal(html.match(/data-space-sub=/g).length, 1);
  const controls = [
    'data-space-field="cameraChoice"', 'data-space-field="transition"', 'data-space-field="shotMode"',
    'data-space-field="screenSide"', 'data-space-field="material"', 'data-space-visible="m1"',
    'data-bible-field="style"', 'data-bible-field="styleText"', 'data-bible-field="character"',
    'data-bible-field="oppositeCharacter"', 'data-plat="generic"', 'data-space-copy="environment"',
    'data-space-copy="all"', 'data-space-copy="wide"', 'data-space-copy-neg="wide"', "data-space-expand=",
    'data-space-frame="1"',
  ];
  for (const control of controls) assert.ok(html.includes(control), control);
  const view = html.slice(html.indexOf('data-dock-pane="view"'), html.indexOf('data-dock-pane="prompt"'));
  assert.ok(!/<input|<select|<textarea/.test(view), "看点页不放表单");
});

test("看点面板：页签状态保留，没有风险时仍能找平替", () => {
  const html = spatialDockHtml({ ...fullView, tab: "prompt", risks: [] }, esc);
  assert.match(html, /data-dock-tab="prompt" aria-selected="true"/);
  assert.match(html, /data-dock-pane="view" hidden/);
  assert.equal(html.match(/data-space-sub=/g).length, 1);
});

test("看点面板：缺数据只写待核对，不编数字、不画太阳", () => {
  const html = spatialDockHtml({
    place: "某地", stats: ["剧后承接", "风貌纯度", "开阔度", "距上一场"].map((label) => ({ label, value: null })),
    mix: [], marks: [], landmarks: [],
  }, esc);
  assert.equal(html.match(/<b>待核对<\/b>/g).length, 4);
  assert.ok(html.includes("周边承接数据待核对"));
  assert.ok(html.includes("周边业态数据待核对"));
  assert.ok(!html.includes("cp-sunray"));
  assert.equal(heritagePercent([]), null);
  assert.equal(heritagePercent([2, 2, 1, 2, 2, 1]), 60);
});

test("模拟数据标成演示数据，不冒充高德检索", () => {
  const mock = { source: "amap-js", poiId: "MOCKSZ01" };
  const real = { source: "amap-js", poiId: "B020015XYZ" };
  assert.equal(isMockCandidate(mock, false), true);
  assert.equal(sourceLabel(mock, false, false), "演示数据");
  assert.equal(sourceLabel(real, true, false), "演示数据");
  assert.equal(sourceLabel(real, false, false), "高德检索");
  assert.equal(sourceLabel(real, false, true), "高德回放");
  assert.equal(sourceLabel({ source: "seed" }, true, false), "内置样例");
});

test("动作描述：去掉场标和景别前缀，只留完整句子", () => {
  const text = cleanAction([
    "【水巷石板岸 · 16:40 黄昏 · 侧逆光】",
    "建立镜头：阿禾沿着水巷走。",
    "人物正打：她停下，看向桥头。",
    "阿禾：“就是这里。”",
    "分镜提示：暖色。",
    "特写：" + "灯笼".repeat(80) + "。",
  ]);
  assert.equal(text, "阿禾沿着水巷走。她停下，看向桥头。");
});

test("推荐链路：剧本要什么、找到哪几处、哪个是推荐", () => {
  const html = spatialDockHtml({
    ...fullView,
    want: ["17:40 黄昏", "湖边步道"],
    found: [
      { idx: 0, name: "相门护城河步道", score: 92, best: true, on: false },
      { idx: 1, name: "金鸡湖畔", score: 57, risk: true, on: true },
    ],
    pick: "备选", reason: "场景类型吻合 · 构图开阔",
  }, esc);
  assert.ok(html.includes("找到 2 处"));
  assert.equal(html.match(/data-dock-cand=/g).length, 2);
  assert.ok(html.includes("★ <span>相门护城河步道"));
  assert.ok(html.includes("⚠ <span>金鸡湖畔"));
  assert.ok(html.includes("场景类型吻合 · 构图开阔"));
  assert.equal(pickReason(["命中场景类型", "6 个地图地标线索", "200m 内水岸/桥/广场齐全，构图开阔", "500m 风貌业态纯 78%", "承接 A"]),
    "场景类型吻合 · 构图开阔 · 风貌纯度 78%");
  assert.equal(pickReason(["命中场景类型", "附近有滨水线索", "构图开阔", "演示步行 3 分钟"]), "场景类型吻合 · 临水 · 步行 3 分钟");
  assert.equal(pickReason(["命中场景类型", "演示步行 132 分钟"]), "场景类型吻合");
  assert.equal(pickReason([]), "");
});
