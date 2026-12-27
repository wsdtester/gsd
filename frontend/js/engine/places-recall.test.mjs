import assert from "node:assert/strict";
import test from "node:test";

// 用最小的高德 JS API 替身验证召回分流：记录每次 PlaceSearch 的关键词，不碰网络。
const calls = [];
function poisFor(kw, center) {
  const base = center || [120.62, 31.31];
  const word = kw || "周边";
  return [0, 1, 2, 3].map((i) => ({
    id: "P-" + word + "-" + i,
    name: word + "·" + ["甲", "乙", "丙", "丁"][i],
    type: "风景名胜;公园广场;城市广场",
    typecode: "190302",
    location: (base[0] + 0.002 * i).toFixed(6) + "," + (base[1] + 0.001 * i).toFixed(6),
    address: "测试路 " + i + " 号",
    distance: 40 + i * 30,
  }));
}
function install() {
  calls.length = 0;
  globalThis.window = globalThis;
  class LngLat {
    constructor(lng, lat) { this.lng = lng; this.lat = lat; }
    getLng() { return this.lng; }
    getLat() { return this.lat; }
  }
  class PlaceSearch {
    constructor(opts) { this.opts = opts; }
    run(kind, kw, center, cb) {
      calls.push({ kind, kw, type: this.opts.type || "" });
      const ll = center && center.lng != null ? [center.lng, center.lat] : null;
      cb("complete", { poiList: { pois: poisFor(kw, ll), count: 4 } });
    }
    search(kw, cb) { this.run("text", kw, null, cb); }
    searchNearBy(kw, center, r, cb) { this.run("near", kw, center, cb); }
    searchInBounds(kw, poly, cb) { this.run("bounds", kw, null, cb); }
  }
  class Geocoder {
    getAddress(ll, cb) { cb("complete", { regeocode: { addressComponent: { district: "姑苏区", township: "平江路", businessAreas: [] } } }); }
  }
  globalThis.AMap = { LngLat, PlaceSearch, Geocoder, plugin: (_, cb) => cb() };
}

install();
const { recallOne, estimateCrowdHot, fitFromEvidence } = await import("./places.js");
const ctx = () => ({ city: "苏州", rings: [], areaCenter: "120.62,31.31", comic: false });

// 与苏州样板一致的“只写场景类型”场景（真人剧默认模式）
const genericSpec = {
  location: "河边的古桥", title: "河边的古桥", excerpt: "两人在河边的古桥上告别", indoorHint: false, slot: "dusk", storyTime: "17:30",
};
// 与上海样板一致的“写明地名”场景
const namedSpec = {
  location: "外白渡桥", title: "外白渡桥", excerpt: "林深在桥中段拦住苏晚", indoorHint: false, slot: "dusk", storyTime: "17:15",
};

test("真人剧：只写场景类型时走类型召回，不做地名直搜", async () => {
  install();
  const pack = await recallOne(genericSpec, ctx());
  assert.equal(pack.missing, undefined);
  assert.ok(pack.candidates.length >= 1 && pack.candidates.length <= 3);
  assert.equal(pack.intent.generic, true);
  assert.ok(pack.candidates.every((c) => c.recallMatch === "category"), "类型召回的候选标记为同类候选");
  assert.ok(pack.candidates.every((c) => c.recallMatch !== "name"), "不应把类型描述当作地名命中");
  // 候选契合度来自空间证据，不再是写死的统一值
  assert.ok(pack.candidates.every((c) => c.scores.fit >= 55 && c.scores.fit <= 98));
});

test("真人剧：写明地名时先按地名核验，且保留地名命中候选", async () => {
  install();
  const pack = await recallOne(namedSpec, ctx());
  assert.equal(pack.missing, undefined);
  assert.equal(pack.intent.generic, false);
  assert.equal(calls[0].kw, "外白渡桥", "第一次检索是地名核验");
  assert.equal(pack.candidates[0].recallMatch, "name");
});

test("漫剧：始终走意图召回（与以前一致），最多 4 个候选", async () => {
  install();
  const pack = await recallOne(genericSpec, { ...ctx(), comic: true });
  assert.equal(pack.missing, undefined);
  assert.ok(pack.candidates.length <= 4);
  assert.equal(pack.rainCandidate, 0);
});

test("避峰代理：户外公共空间按知名度 + 周边密度累计，冷门点不是热门", () => {
  const hot = estimateCrowdHot({ typecode: "110101", foodN: 20, transitN: 5, hotelN: 5, rating: 4.7, recallRank: 0 });
  const quiet = estimateCrowdHot({ typecode: "190302", foodN: 1, transitN: 0, hotelN: 0, rating: 0, recallRank: 2 });
  assert.equal(hot, true);
  assert.equal(quiet, false);
  assert.equal(estimateCrowdHot({ typecode: "050300", foodN: 30, transitN: 8, hotelN: 8, rating: 5, recallRank: 0 }), false, "室内业态不算户外热门");
  // 同一片区里配套更稀疏的同类点要能分出差别，避峰才有可替换的低密度候选
  const a = estimateCrowdHot({ typecode: "190302", foodN: 18, transitN: 4, hotelN: 0, rating: 0, recallRank: 0 });
  const b = estimateCrowdHot({ typecode: "190302", foodN: 3, transitN: 0, hotelN: 0, rating: 0, recallRank: 1 });
  assert.notEqual(a, b);
});

test("空间证据分折算契合度：单调且有上下限", () => {
  assert.equal(fitFromEvidence(NaN), 60);
  assert.ok(fitFromEvidence(10) < fitFromEvidence(60));
  assert.equal(fitFromEvidence(-500), 55);
  assert.equal(fitFromEvidence(500), 98);
});
