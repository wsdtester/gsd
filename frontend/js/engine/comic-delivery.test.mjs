import assert from "node:assert/strict";
import test from "node:test";
import { compileThreeShotPack, compileVisualPrompt } from "./comic-studio.js";
import {
  applyMasterEdit, assessFit, bindCompiledPrompts, createMaster, currentFinalId, isSchedulableScene, matchMaster, projectKeyOf,
} from "./scene-master.js";
import { memoryStore } from "./master-store.js";
import { legacyStoryboardRemains, threeShotBundle, THREE_SHOT_USAGE } from "./three-shot-pack.js";
import { decideCard, personalMapStop, publishPlan, spatialCheckin, walkingNavUri } from "./checkin-card.js";
import { pendingSceneFromSpec } from "./places.js";
import { loadSnapshot, saveSnapshot } from "./record.js";
import { ruleScenes } from "./parse-script.js";
import {
  capacityScore, COMIC_STYLES, comicSearchIntent, compileSpacePrompts, continuityEvidence, formatNegativePrompt, formatShotPrompt, inferShotMode, isVisualPoi,
  lightContinuityCheck, lightMirrorNote, regionTone, resolveStyle, slotSunMismatch, spatialCandidateEvidence, styleCosine, TRADE_LABELS,
} from "./comic-space.js";
import { buildPromoCopy, buildTourPayload, pickOverviewQr, renderOfflineTourHtml } from "./tour-kit.js";
import { photosOf } from "./places.js";
import { mustKeep, parseDirectorJson } from "./director-llm.js";
import { selectLocationsAmap } from "../../../mcp/amap-live.mjs";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const quanzhou = {
  id: "hua-xiang",
  scriptNo: 1,
  name: "泉州花巷",
  matchKey: "花巷",
  beat: "阿宁在钟楼下把信递给阿姨",
  storyTime: "17:15",
  landmarks: [{ name: "钟楼", bearing: 10, meters: 110 }],
  candidates: [{ id: "hua", name: "泉州花巷", poiId: "QZ1", lnglat: [118.589, 24.913], indoor: false }],
};

function locked(master) {
  return applyMasterEdit(master, {
    type: "lock-candidate",
    candidateId: "hua",
    cameraKey: "巷口:20",
    place: { name: "泉州花巷", lng: 118.2, lat: 24.9, poiId: "QZ1" },
  }).master;
}

function packOf(master) {
  return compileThreeShotPack({
    city: "泉州",
    place: master.place.name,
    scriptAction: master.scriptAction,
    costume: master.costume,
    blocking: master.blocking,
    landmarks: master.landmarks,
    lightNote: master.lightNote,
    lightConfirmed: master.lightConfirmed,
    timeNote: master.timeNote,
    referenceKind: master.reference && master.reference.kind,
  });
}

test("三镜保留泉州花巷，不用海派风貌，反打不靠旋转地图", function () {
  let master = locked(createMaster(quanzhou, "p"));
  master = applyMasterEdit(master, { type: "set-costume", costume: "青衫" }).master;
  master = applyMasterEdit(master, { type: "set-blocking", characters: "阿宁在左，阿姨在右", props: "一封信", screenSide: "右" }).master;
  master = applyMasterEdit(master, { type: "set-landmark-visibility", id: "lm-0", visibility: "confirmed" }).master;
  const pack = packOf(master);
  ["establishing", "facing", "reverse"].forEach(function (id) {
    assert.match(pack[id], /泉州/);
    assert.match(pack[id], /泉州花巷/);
    assert.match(pack[id], /青衫/);
    assert.doesNotMatch(pack[id], /海派|胶片颗粒|1990/);
  });
  assert.match(pack.establishing, /远景建立镜头/);
  assert.match(pack.establishing, /必须看见：钟楼/);
  assert.match(pack.facing, /中景人物正打/);
  assert.match(pack.facing, /视线朝画面右/);
  assert.match(pack.reverse, /中景人物反打/);
  assert.match(pack.reverse, /视线朝画面左/);
  assert.match(pack.reverse, /不是把地图旋转 180 度/);
  assert.match(pack.reverse, /不要为了凑地标把钟楼画进反打/);
});

test("没确认的地标和光线不会写成已经看见或同款", function () {
  const master = locked(createMaster(quanzhou, "p"));
  const pack = packOf(master);
  assert.match(pack.establishing, /不能当成已经看见：钟楼/);
  assert.match(pack.establishing, /不要写成同款光线|光线尚未确认/);
  assert.doesNotMatch(pack.establishing, /必须看见：钟楼/);
});

test("改一镜只让这一镜失效，改服装要整组重审", function () {
  let master = locked(createMaster(quanzhou, "p"));
  bindCompiledPrompts(master, packOf(master));
  ["establishing", "facing", "reverse"].forEach(function (id) {
    master = applyMasterEdit(master, { type: "import-shot", shotId: id, imageId: "img-" + id }).master;
    master = applyMasterEdit(master, { type: "approve-shot", shotId: id }).master;
    assert.equal(currentFinalId(master, id), "img-" + id);
  });
  const facingVersion = master.shots.facing.promptVersion;
  master = applyMasterEdit(master, { type: "set-shot-prompt", shotId: "facing", text: "只改正打" }).master;
  assert.equal(currentFinalId(master, "establishing"), "img-establishing");
  assert.equal(currentFinalId(master, "facing"), "");
  assert.notEqual(master.shots.facing.promptVersion, facingVersion);
  const rejected = applyMasterEdit(master, { type: "approve-shot", shotId: "facing" });
  assert.match(rejected.error, /不属于这一镜当前 Prompt/);
  master = applyMasterEdit(master, { type: "import-shot", shotId: "facing", imageId: "img-facing-2" }).master;
  master = applyMasterEdit(master, { type: "approve-shot", shotId: "facing" }).master;
  assert.equal(currentFinalId(master, "facing"), "img-facing-2");
  master = applyMasterEdit(master, { type: "set-costume", costume: "青衫" }).master;
  bindCompiledPrompts(master, packOf(master));
  assert.equal(currentFinalId(master, "establishing"), "");
  assert.equal(currentFinalId(master, "reverse"), "");
  const kept = applyMasterEdit(master, { type: "approve-shot", shotId: "facing" });
  assert.equal(kept.error, "");
  assert.equal(currentFinalId(kept.master, "facing"), "img-facing-2");
  const stale = applyMasterEdit(master, { type: "approve-shot", shotId: "establishing" });
  assert.match(stale.error, /不属于这一镜当前 Prompt/);
});

test("换点后地图截图退出当前底图，旧图仍可回看", function () {
  let master = locked(createMaster(quanzhou, "p"));
  master = applyMasterEdit(master, {
    type: "set-reference",
    image: { id: "map-1", kind: "map", poiId: "QZ1", cameraKey: "巷口:20" },
  }).master;
  assert.equal(master.reference.countsAsVisibility, false);
  master = applyMasterEdit(master, {
    type: "lock-candidate",
    candidateId: "other",
    cameraKey: "桥头:90",
    place: { name: "西街", lng: 118.1, lat: 24.9, poiId: "QZ2" },
  }).master;
  assert.equal(master.reference, null);
  assert.equal(master.stalePlates[0].id, "map-1");
  assert.match(master.stalePlates[0].reason, /回看/);
});

test("适配判断不看业态分数，没证据就待确认", function () {
  const requirement = { text: "建立镜头里能认出钟楼", checks: {} };
  const rich = { id: "a", name: "商场", indoor: false, mix: [90, 80, 70] };
  const plain = { id: "b", name: "商场", indoor: false, mix: [0, 0, 0] };
  assert.equal(assessFit(requirement, rich), assessFit(requirement, plain));
  assert.equal(assessFit(requirement, rich, [{ name: "钟楼", visibility: "unknown" }]), "unknown");
  assert.equal(assessFit(requirement, rich, [{ name: "钟楼", visibility: "confirmed" }]), "match");
  assert.equal(assessFit({ text: "必须是外景", checks: {} }, { id: "c", name: "茶馆", indoor: true }), "miss");
  assert.equal(assessFit({ text: "需要泉州花巷的巷口", checks: {} }, { id: "hua", name: "泉州花巷", indoor: false }), "match");
});

test("未命中场次留在画布，不进入真人排期", function () {
  const scene = pendingSceneFromSpec({ location: "花巷", title: "递信", slot: "dusk", storyTime: "17:15" }, 2);
  assert.equal(scene.pendingLocation, true);
  assert.equal(scene.candidates.length, 0);
  assert.equal(scene.scriptNo, 3);
  assert.equal(isSchedulableScene(scene), false);
  assert.equal(isSchedulableScene({ status: "可拍", candidates: [{ lnglat: [1, 2] }] }), true);
});

test("刷新只恢复同一项目、同一场次，图片与文字分开", async function () {
  const store = memoryStore();
  const key = projectKeyOf({ scriptText: "泉州花巷剧本" });
  const other = projectKeyOf({ scriptText: "另一部剧本" });
  let master = createMaster(quanzhou, key);
  master = applyMasterEdit(master, { type: "set-reference", image: { id: "photo-1", kind: "photo", confirmed: false } }).master;
  master.reference.dataUrl = "data:image/png;base64,aaaa";
  await store.putMeta(master);
  await store.putBlob("photo-1", "data:image/png;base64,aaaa");
  const saved = await store.getMeta(key, quanzhou.id);
  assert.equal(saved.reference.dataUrl, undefined);
  assert.equal(await store.getBlob("photo-1"), "data:image/png;base64,aaaa");
  const records = await store.listMeta();
  assert.equal(matchMaster(records, { id: "new-id", scriptNo: 1, matchKey: "花巷" }, key).sceneId, quanzhou.id);
  assert.equal(matchMaster(records, quanzhou, other), null);
});

test("打卡图卡指向确认机位，未确认光线不称同款，不公开和没图都不出卡", function () {
  let master = locked(createMaster(quanzhou, "p"));
  bindCompiledPrompts(master, packOf(master));
  master = applyMasterEdit(master, { type: "import-shot", shotId: "establishing", imageId: "final-1" }).master;
  master = applyMasterEdit(master, { type: "approve-shot", shotId: "establishing" }).master;
  assert.equal(decideCard(master, "establishing").publish, false);
  master = applyMasterEdit(master, { type: "set-publish", mode: "replica" }).master;
  master = applyMasterEdit(master, { type: "set-stand", stand: { publicAccess: "yes", matchesFrame: "yes" } }).master;
  assert.equal(decideCard(master, "establishing").publish, false);
  master = applyMasterEdit(master, {
    type: "confirm-stand",
    stand: { name: "巷口东侧", lng: 118.100001, lat: 24.900001, heading: 20, poiId: "CAM1", publicAccess: "yes", matchesFrame: "yes" },
  }).master;
  const card = decideCard(master, "establishing");
  assert.equal(card.publish, true);
  assert.equal(card.headline, "可复刻机位");
  assert.match(card.lightLine, /不作为同款光线/);
  assert.match(card.nav, /118\.100001,24\.900001/);
  assert.doesNotMatch(card.nav, /118\.200000/);
  assert.match(card.nav, /mode=walk/);
  assert.equal(walkingNavUri(118.1, 24.9, "巷口").includes("mode=walk"), true);
  master = applyMasterEdit(master, { type: "set-light", lightNote: "黄昏逆光", lightConfirmed: true }).master;
  bindCompiledPrompts(master, packOf(master));
  master = applyMasterEdit(master, { type: "import-shot", shotId: "establishing", imageId: "final-2" }).master;
  master = applyMasterEdit(master, { type: "approve-shot", shotId: "establishing" }).master;
  master = applyMasterEdit(master, {
    type: "confirm-stand",
    stand: { name: "巷口东侧", lng: 118.100001, lat: 24.900001, heading: 20, poiId: "CAM1", publicAccess: "yes", matchesFrame: "yes" },
  }).master;
  assert.equal(decideCard(master, "establishing").headline, "可复刻同款");
  master = applyMasterEdit(master, { type: "set-publish", mode: "private" }).master;
  assert.equal(decideCard(master, "establishing").publish, false);
  master = applyMasterEdit(master, { type: "set-publish", mode: "prototype" }).master;
  const proto = decideCard(master, "establishing");
  assert.equal(proto.publish, true);
  assert.match(proto.disclaimer, /不是画面里的同款机位/);
  assert.match(proto.nav, /118\.200000,24\.900000/);
});

test("没有机位编号时图卡仍可下载，专属地图不收录，服务失败不影响出卡", function () {
  let master = locked(createMaster(quanzhou, "p"));
  bindCompiledPrompts(master, packOf(master));
  master = applyMasterEdit(master, { type: "set-publish", mode: "replica" }).master;
  master = applyMasterEdit(master, { type: "import-shot", shotId: "facing", imageId: "final-3" }).master;
  master = applyMasterEdit(master, { type: "approve-shot", shotId: "facing" }).master;
  master = applyMasterEdit(master, {
    type: "confirm-stand",
    stand: { name: "巷口", lng: 118.11, lat: 24.91, heading: 30, poiId: "", publicAccess: "yes", matchesFrame: "yes" },
  }).master;
  assert.equal(decideCard(master, "facing").publish, true);
  assert.equal(personalMapStop(master, quanzhou), null);
  const plan = publishPlan([personalMapStop(master, quanzhou)], [{ name: "选景点", verified: true }]);
  assert.equal(plan.source, "schedule");
  assert.match(plan.note, /单点导航不是专属地图/);
  assert.equal(decideCard(master, "facing").nav.includes("maps_schema_personal_map"), false);
});

test("三镜包不替换旧分镜 JSON，也不伪装成生图平台工作流", function () {
  const old = {
    schema: "lenspin.storyboard.v1",
    shots: [{ prompt: "旧提示词", positive: "p", negative: "n", reverseShot: { facing: "正打" } }],
  };
  const kept = legacyStoryboardRemains(old);
  assert.equal(kept.schema, "lenspin.storyboard.v1");
  assert.equal(kept.shots[0].prompt, "旧提示词");
  assert.equal(kept.shots[0].positive, "p");
  assert.equal(kept.shots[0].negative, "n");
  assert.equal(kept.shots[0].reverseShot.facing, "正打");
  const legacy = compileVisualPrompt({
    scene: { slot: "dusk", beat: "递信" },
    cand: { name: "花巷" },
    city: "泉州",
    camAz: 0,
    sun: { az: 5, alt: 10 },
  });
  assert.equal(typeof legacy.text, "string");
  assert.equal(typeof legacy.positive, "string");
  assert.equal(typeof legacy.negative, "string");
  const files = threeShotBundle([{
    id: "hua",
    place: "泉州花巷",
    city: "泉州",
    prompts: { establishing: "远景", facing: "正打", reverse: "反打" },
    reference: { bytes: new Uint8Array([1, 2]), ext: ".png" },
  }]);
  const names = files.map(function (file) { return file.name; }).join("\n");
  assert.match(names, /prompts\.txt/);
  assert.match(names, /manifest\.json/);
  assert.match(names, /使用说明\.txt/);
  assert.match(names, /references\/01-hua\.png/);
  assert.doesNotMatch(names, /comfyui|kling|libtv|jimeng/i);
  assert.match(THREE_SHOT_USAGE, /不要把地图旋转 180 度/);
  assert.match(THREE_SHOT_USAGE, /不是某个生图平台的工作流文件/);
  const manifest = JSON.parse(files[1].data);
  assert.equal(manifest.schema, "lenspin.three-shot.v1");
  assert.equal(manifest.scenes[0].prompts.reverse, "反打");
});

test("空间段只写已确认且在朝向内的地标", function () {
  const pack = compileSpacePrompts({
    city: "上海",
    place: "外白渡桥",
    category: "桥梁",
    time: "黄昏",
    heading: 90,
    action: "两人在桥上碰面。",
    light: "低角度右侧光",
    reverseLight: "低角度左侧光",
    landmarks: [
      { name: "东方明珠", visibility: "hint", inFrame: true, bearing: 80 },
      { name: "外滩万国建筑", visibility: "confirmed", inFrame: true, bearing: 100 },
      { name: "邮政博物馆", visibility: "confirmed", inFrame: false, bearing: 200 },
    ],
  });
  assert.match(pack.environment, /上海外白渡桥，桥梁/);
  assert.match(pack.environment, /外滩万国建筑/);
  assert.match(pack.environment, /低角度右侧光/);
  assert.doesNotMatch(pack.environment, /地点：|场景时间：|光影：/);
  assert.match(pack.establishing, /碰面。/);
  assert.doesNotMatch(pack.establishing, /。。/);
  // 核验用语不进正向 Prompt，只进 checks；确认过的写“可见”，没确认的只写画面位置
  assert.match(pack.environment, /画面.{1,2}(前景|中景|远景)是东方明珠/);
  assert.doesNotMatch(pack.environment + pack.establishing + pack.facing + pack.reverse, /未现场确认|地图方位/);
  assert.ok(pack.checks.some((row) => /东方明珠.*地图方位/.test(row)));
  assert.doesNotMatch(pack.environment, /邮政博物馆|不要假装/);
  assert.doesNotMatch(pack.reverse, /外滩万国建筑/);
  assert.match(pack.reverse, /低角度左侧光/);
});

test("三镜 Prompt 有区别，负面词独立，业态和天气写进空间段", function () {
  const pack = compileSpacePrompts({
    city: "苏州", place: "平江路", time: "17:05", heading: 90, action: "阿禾沿河走。",
    light: "低角度正前方逆光", reverseLight: "低角度正后方来光，朝镜头的表面受光",
    weather: "小雨 18℃", tradeMix: [26, 28, 6, 4, 18, 18], openProxy: 100, historic: true,
    landmarks: [{ name: "相门", visibility: "confirmed", bearing: 90, meters: 120 }, { name: "盘门", visibility: "hint", bearing: 270, meters: 300 }],
  });
  assert.match(pack.establishing, /24mm 广角/);
  assert.match(pack.facing, /50mm/);
  assert.notEqual(pack.establishing, pack.facing);
  assert.match(pack.environment, /小雨/);
  assert.match(pack.environment, /白墙黛瓦/);
  assert.doesNotMatch(pack.environment, /天气：|街区风貌：/);
  assert.doesNotMatch(pack.establishing, /水印|logo/);
  assert.match(pack.negative.facing, /现代玻璃幕墙高楼/);
  assert.match(pack.negative.facing, /盘门（在镜头背后）/);
  // 单人戏第三镜为特写反应，保持正面背景不凭空切到对面
  assert.match(pack.reverse, /85mm 特写镜头/);
  assert.equal(pack.meta.shotMode, "solo");
  assert.ok(pack.anchors.some((row) => /业态风貌/.test(row)));
  assert.ok(pack.fills.length > 0);
});

test("多平台格式：正向与负向彻底分离，ComfyUI 支持消费英文导演扩写", function () {
  const pack = compileSpacePrompts({ city: "苏州", place: "平江路", time: "17:05", heading: 90, action: "阿禾沿河走。", light: "低角度右侧光", sun: { az: 250, alt: 12 } });
  const kling = formatShotPrompt(pack, "kling", "facing");
  assert.match(kling, /\[空间\][\s\S]*\[运镜\]/);
  assert.doesNotMatch(kling, /\[避免\]|避免：/);
  assert.match(formatNegativePrompt(pack, "kling", "facing"), /水印/);
  assert.match(formatShotPrompt(pack, "comfyui", "establishing"), /^Positive: [\s\S]*Negative:/);
  assert.match(formatShotPrompt(pack, "comfyui", "facing", "", "expanded english prompt"), /^Positive: expanded english prompt\nNegative:/);
  assert.doesNotMatch(formatShotPrompt(pack, "comfyui", "facing"), /[\u4e00-\u9fff]/);
  assert.doesNotMatch(formatShotPrompt(pack, "standard", "reverse"), /避免：/);
  assert.equal(formatShotPrompt(pack, "jimeng", "facing", "扩写后的整段").startsWith("扩写后的整段"), true);
});

test("场景类型扩充：书店、天桥、工业风貌都能直接生成高德检索词", function () {
  assert.ok(comicSearchIntent({ location: "旧书店" }).queries.includes("书店"));
  assert.ok(comicSearchIntent({ location: "废弃的老厂房" }).queries.includes("文创园"));
  assert.ok(comicSearchIntent({ location: "人行天桥" }).queries.includes("天桥"));
  const llm = comicSearchIntent({ location: "潮湿的旧街", searchKeywords: ["古巷", "老街"], moodTags: ["潮湿"] });
  assert.deepEqual(llm.queries.slice(0, 2), ["古巷", "老街"]);
  assert.deepEqual(llm.moodTags, ["潮湿"]);
});

test("好场景打分：开阔、风貌纯加分，棋牌和写字楼扣分并写明风险", function () {
  const intent = comicSearchIntent({ location: "老街", excerpt: "复古老街" });
  const good = spatialCandidateEvidence({ name: "平江路", recallMatch: "name", openProxy: 100, mix: [26, 28, 6, 4, 18, 18], photo: "x", logistics: { capacity: "A+" } }, intent, null);
  const bad = spatialCandidateEvidence({ name: "老街棋牌室", recallMatch: "category", openProxy: 20, mix: [3, 5, 2, 60, 10, 20], logistics: { capacity: "C" } }, intent, null);
  assert.ok(good.score > bad.score + 60);
  assert.ok(good.parts.some((row) => /开阔/.test(row)));
  assert.ok(bad.risks.some((row) => /棋牌|写字楼/.test(row)));
  assert.ok(bad.risks.some((row) => /开阔|机位受限/.test(row)));
});

test("风貌跳变：业态相似度低于 0.7 标风险，缺数据不判断", function () {
  const mixA = [8, 10, 40, 2, 30, 10];
  const mixB = [14, 8, 26, 42, 4, 6];
  assert.ok(styleCosine(mixA, mixB) < 0.7);
  assert.equal(styleCosine([], mixB), null);
  const route = { status: "ok", minutes: 10, km: 0.8 };
  const jump = continuityEvidence({ previous: [0, 0], current: [0, 0.01], route, km: 0.8, cosine: styleCosine(mixA, mixB) });
  assert.equal(jump.status, "risk");
  assert.equal(jump.reason, "style");
  assert.equal(continuityEvidence({ previous: [0, 0], current: [0, 0.01], route, km: 0.8 }).status, "routed");
  assert.equal(continuityEvidence({ previous: [0, 0], current: [0, 0.01], route, km: 0.8, cosine: 0.4, transition: "cut" }).status, "cut");
});

test("光影：剧本时段和太阳高度对不上要提示，相邻场按各自太阳写，正反打光比相反", function () {
  assert.match(slotSunMismatch("dusk", { az: 200, alt: 55 }), /不是低角度逆光/);
  assert.equal(slotSunMismatch("dusk", { az: 270, alt: 10 }), "");
  assert.match(slotSunMismatch("night", { az: 200, alt: 30 }), /天还没黑/);
  const a = { sun: { az: 250, alt: 12 }, hour: 17, slot: "dusk", indoor: false };
  assert.equal(lightContinuityCheck(a, { sun: { az: 300, alt: 12 }, hour: 17.3, slot: "dusk", indoor: false }, "").status, "jump");
  assert.equal(lightContinuityCheck(a, { sun: { az: 255, alt: 11 }, hour: 17.2, slot: "dusk", indoor: false }, "").status, "ok");
  assert.equal(lightContinuityCheck(a, { sun: { az: 100, alt: 40 }, hour: 20, slot: "wide", indoor: false }, "cut").status, "skip");
  assert.match(lightMirrorNote(90, { az: 90, alt: 10 }, false), /正打：.*逆光 ⇄ 反打：/);
});

test("导演扩写：丢掉地名或地标的那一镜退回骨架，保留事实的才采用", function () {
  const pack = compileSpacePrompts({
    city: "苏州", place: "平江路", time: "17:05", heading: 90, action: "阿禾沿河走。", light: "低角度右侧光",
    landmarks: [{ name: "相门", visibility: "hint", bearing: 90, meters: 120 }],
  });
  const ok = "平江路石板岸边，画面中央中景是相门，右侧光勾出轮廓，镜头缓慢推近。";
  const out = parseDirectorJson(JSON.stringify({ establishing: ok, facing: "一条没有地名的街", reverse: "" }), pack);
  assert.equal(out.establishing, ok);
  assert.equal(out.facing, undefined);
  assert.deepEqual(out.dropped, ["facing"]);
  assert.throws(() => parseDirectorJson("不是 JSON", pack), /没有返回 JSON/);
});

test("有真实高德编号的取景地海报可生成：样例点位没有编号时不进专属地图", function () {
  const card = spatialCheckin({ mode: "prototype", place: { name: "平江路", ll: [120.63, 31.31], poiId: "B020" } });
  assert.equal(card.headline, "剧中取景地");
  assert.equal(card.mapPoint.poiId, "B020");
  assert.match(card.disclaimer, /以现场为准/);
});

test("内置漫剧样例：第 3 场故意落到园区，和上一场风貌跳变，平替候选能接回古城", function () {
  const box = { window: {} };
  vm.runInNewContext(readFileSync(new URL("../workspace-data.js", import.meta.url), "utf8"), box);
  const scenes = box.window.LENSPIN_WORKSPACE.comicPresets[0].scenes;
  assert.equal(scenes.length, 4);
  const [, xiangmen, jinji] = scenes;
  assert.ok(styleCosine(xiangmen.mix, jinji.mix) < 0.7);
  assert.notEqual(xiangmen.district, jinji.district);
  assert.equal(jinji.alts.length, 1);
  assert.ok(styleCosine(xiangmen.mix, jinji.alts[0].mix) > 0.9);
  assert.equal(scenes[3].transition, "cut");
});

test("MCP 真实召回：用 Web 服务 API 2.0 召回、打分并编译三镜 Prompt（mock 高德）", async function () {
  const calls = [];
  const pois = [{
    id: "B0TEST0001", name: "平江历史街区", location: "120.634556,31.313969", type: "风景名胜;历史街区", typecode: "110200",
    business: { rating: "4.8", opentime_today: "全天" }, photos: [{ url: "https://example.com/a.jpg" }],
  }];
  const mock = async function (url) {
    calls.push(String(url));
    const body = /direction\/walking/.test(url)
      ? { status: "1", route: { paths: [{ distance: "900", cost: { duration: "720" } }] } }
      : /place\/around/.test(url)
        ? { status: "1", pois: [{ id: "B0LM1", name: "相门古城墙", location: "120.640261,31.312978", typecode: "110202" }] }
        : { status: "1", pois: pois };
    return { json: async () => body };
  };
  const deps = {
    computeSunAt: () => ({ az: 250, alt: 12 }), bearingDeg: () => 90, distKm: () => 0.6, toHours: () => 17, defaultCity: "苏州",
  };
  const out = await selectLocationsAmap({ script: "第1幕 黄昏 · 平江路 17:05\n少女沿河走。\n\n第2幕 夜间 · 山塘街 19:20\n灯笼亮起。" }, "KEY", deps, mock);
  assert.equal(out.dataSource, "amap-live");
  assert.equal(out.selections[0].selected.poiId, "B0TEST0001");
  assert.match(out.selections[0].prompts.establishing, /平江历史街区/);
  assert.equal(out.selections[1].continuity.status, "routed");
  assert.ok(calls.some((u) => /v5\/place\/text/.test(u)) && calls.some((u) => /v5\/direction\/walking/.test(u)));
});

test("停车和餐饮不是漫剧地标，桥是", function () {
  assert.equal(isVisualPoi({ name: "外滩停车场", typecode: "150900" }), false);
  assert.equal(isVisualPoi({ name: "便利店", typecode: "060200" }), false);
  assert.equal(isVisualPoi({ name: "外白渡桥", typecode: "190302" }), true);
});

test("茶馆按室内理解，桥和露台不按室内", function () {
  const bookstore = comicSearchIntent({ location: "潮湿的旧书店" });
  assert.equal(bookstore.generic, true);
  assert.equal(bookstore.indoor, true);
  assert.equal(comicSearchIntent({ location: "外白渡桥" }).indoor, false);
  assert.equal(comicSearchIntent({ location: "外滩源露台茶座", title: "露台茶座" }).indoor, false);
});

test("步行超过 25 分钟标风险，倒叙不要求走路", function () {
  const risk = continuityEvidence({
    previous: { name: "甲" }, current: { name: "乙" },
    route: { status: "ok", minutes: 40, km: 3.2 }, km: 3.2, transition: "",
  });
  assert.equal(risk.status, "risk");
  const cut = continuityEvidence({
    previous: { name: "甲" }, current: { name: "乙" },
    route: { status: "ok", minutes: 40, km: 3.2 }, km: 3.2, transition: "cut",
  });
  assert.equal(cut.status, "cut");
  assert.match(cut.label, /不要求连续步行/);
});

test("漫剧样例的夜间闪回保留地点和剧情切场", function () {
  const [scene] = ruleScenes("第3场 夜间 · 灯下的约定（山塘街）\n19:20，闪回到去年灯会。山塘街灯笼渐次亮起。");
  assert.equal(scene.location, "山塘街");
  assert.equal(scene.storyTime, "19:20");
  assert.equal(scene.slot, "night");
  assert.equal(scene.transition, "cut");
});

test("室内候选只在剧本要求室内时写成室内类目", function () {
  const museum = spatialCandidateEvidence({ name: "邮政博物馆", indoor: true, visualPois: [] }, { indoor: false }, null);
  assert.equal(museum.parts.includes("室内类目"), false);
  const tea = spatialCandidateEvidence({ name: "湖心亭茶楼", indoor: true, visualPois: [] }, { indoor: true }, null);
  assert.equal(tea.parts.includes("室内类目"), true);
});

test("复刻站位没有独立编号时，专属地图退回原型地点", function () {
  assert.equal(spatialCheckin({
    mode: "private",
    place: { name: "外白渡桥", ll: [121.49, 31.24], poiId: "B001" },
  }), null);
  const card = spatialCheckin({
    mode: "replica",
    canUseStand: true,
    place: { name: "外白渡桥", ll: [121.49, 31.24], poiId: "B001" },
    stand: { name: "桥中机位", ll: [121.491, 31.241], heading: 90 },
  });
  assert.equal(card.mapPoint.poiId, "B001");
  assert.equal(card.mapPoint.name, "外白渡桥");
  assert.match(card.mapCaption, /非精确机位/);
  assert.match(card.nav, /121\.491/);
  assert.match(card.navLabel, /站位/);
});

test("漫剧和真人剧回放分别保存，并兼容旧版记录", function () {
  const saved = new Map();
  const storage = globalThis.localStorage;
  globalThis.localStorage = { setItem: (key, value) => saved.set(key, value), getItem: (key) => saved.get(key) || null };
  try {
    const live = { title: "外滩晨昏", scenes: [{ id: "waibaidu" }] };
    const comic = { title: "平江路的灯笺", scenes: [{ id: "pingjiang", comicIntent: {} }] };
    saved.set("lenspin.replay.v1", JSON.stringify(live));
    assert.equal(loadSnapshot("live").title, live.title);
    assert.equal(loadSnapshot("comic"), null);
    saved.set("lenspin.replay.v1", JSON.stringify(comic));
    assert.equal(loadSnapshot("live"), null);
    assert.equal(loadSnapshot("comic").title, comic.title);
    saveSnapshot(live, "live");
    saveSnapshot(comic, "comic");
    assert.equal(loadSnapshot("live").title, live.title);
    assert.equal(loadSnapshot("comic").title, comic.title);
  } finally {
    if (storage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = storage;
  }
});

test("提示词净化：正向 Prompt 无表单标签，单人特写与双人反打自动区分，三镜都带画风", function () {
  const solo = compileSpacePrompts({
    city: "苏州", place: "平江路", category: "历史街巷", time: "17:05", heading: 90, action: "阿禾沿河走。",
    light: "低角度右侧光", reverseLight: "低角度左侧光", weather: "晴 22℃",
    landmarks: [{ name: "相门", visibility: "hint", bearing: 90, meters: 120 }],
  });
  ["establishing", "facing", "reverse"].forEach((shot) => {
    assert.doesNotMatch(solo[shot], /地点：|场景时间：|天气：|街区风貌：|光影：|人物外观：|镜头：|未现场确认|地图方位/);
    assert.match(solo[shot], /国漫写实/);
  });
  assert.match(solo.reverse, /特写捕捉人物神情/);
  assert.match(solo.facing, /白墙黛瓦/);

  const dialogue = compileSpacePrompts({
    city: "苏州", place: "平江路", heading: 90, action: "林深在桥上拦住苏晚。",
    character: "林深，深灰风衣", oppositeCharacter: "苏晚，米白针织衫",
    light: "低角度右侧光", reverseLight: "低角度左侧光",
    landmarks: [{ name: "相门", visibility: "hint", bearing: 90, meters: 120 }, { name: "盘门", visibility: "hint", bearing: 270, meters: 200 }],
  });
  assert.equal(dialogue.meta.shotMode, "dialogue");
  assert.match(dialogue.facing, /林深，深灰风衣/);
  assert.match(dialogue.reverse, /苏晚，米白针织衫/);
  assert.match(dialogue.reverse, /对面的人物回应这一幕（林深在桥上拦住苏晚）/);
  assert.match(dialogue.reverse, /盘门/);
  assert.match(dialogue.reverse, /同一条视线轴/);
});

test("画风预设、角色锚点和左右视线会写进三镜", function () {
  const pack = compileSpacePrompts({
    city: "苏州", place: "平江路", heading: 90, action: "两人在河边对视。", light: "低角度右侧光",
    style: "ink", character: "阿禾，齐肩短发，米白风衣，红围巾", oppositeCharacter: "外婆，青布衫", screenSide: "左",
  });
  assert.match(pack.establishing, /水墨淡彩/);
  assert.match(pack.facing, /阿禾，齐肩短发/);
  assert.match(pack.reverse, /外婆，青布衫/);
  assert.match(pack.facing, /视线朝向画面左侧/);
  assert.match(pack.reverse, /视线朝向画面右侧/);
  assert.match(pack.en.reverse, /ink wash/);
  assert.equal(compileSpacePrompts({ city: "苏州", place: "平江路", style: "ink", styleText: "厚涂油画" }).facing.includes("厚涂油画"), true);
  assert.match(compileSpacePrompts({ city: "苏州", place: "平江路" }).facing, /国漫写实/);
});

test("可灵带运镜与动态，ComfyUI 是不带中文说明的英文 Prompt，即梦不重复镜头", function () {
  const pack = compileSpacePrompts({
    city: "苏州", place: "平江路", category: "历史街巷", heading: 90, action: "阿禾沿河走。", actionEn: "Ahe walks along the canal",
    light: "低角度右侧光", sun: { az: 250, alt: 12 }, weather: "小雨 18℃",
    landmarks: [{ name: "相门", visibility: "confirmed", bearing: 90, meters: 120 }],
  });
  const kling = formatShotPrompt(pack, "kling", "establishing");
  assert.match(kling, /\[运镜\] 镜头缓慢推近/);
  assert.match(kling, /\[动态\][\s\S]*(衣角|雨丝)/);
  assert.match(kling, /\[画风\]/);
  const comfy = formatShotPrompt(pack, "comfyui", "facing");
  assert.match(comfy, /Pingjiang Road/);
  assert.match(comfy, /Xiangmen Gate/);
  assert.match(comfy, /Ahe walks along the canal/);
  assert.doesNotMatch(comfy.replace(/Negative:[\s\S]*/, ""), /[\u4e00-\u9fff]/);
  const jimeng = formatShotPrompt(pack, "jimeng", "facing");
  assert.equal(jimeng.split("50mm").length - 1, 1);
});

test("导演扩写只强制保留地名、地标名和光线类型，不再要求核验用语", function () {
  const pack = compileSpacePrompts({
    city: "苏州", place: "平江路", heading: 90, shotMode: "dialogue", light: "低角度右侧光", reverseLight: "低角度正后方来光，朝镜头的表面受光",
    landmarks: [{ name: "相门", visibility: "hint", bearing: 90, meters: 120 }],
  });
  assert.deepEqual(mustKeep(pack, "facing"), ["平江路", "相门", "侧光"]);
  assert.ok(!mustKeep(pack, "facing").includes("未现场确认"));
  assert.ok(mustKeep(pack, "reverse").includes("来光"));
});

test("四维剧后承接：高分占比、住宿、公交、停车公厕分维计分，给出可执行的导流建议", function () {
  const rich = capacityScore({ foodN: 18, foodRatedN: 9, foodHighN: 6, hotelN: 5, transitN: 5, parkN: 1, toiletN: 1 });
  assert.deepEqual(rich.dims.map((row) => row.key), ["food", "stay", "transit", "service"]);
  assert.ok(rich.dims.every((row) => row.score <= row.max));
  assert.equal(rich.grade, "A+");
  const poor = capacityScore({ foodN: 1, foodRatedN: 0, foodHighN: 0, hotelN: 0, transitN: 0, parkN: 0, toiletN: 0 });
  assert.ok(poor.score < 20);
  assert.equal(poor.grade, "C");
  assert.ok(poor.advice.some((text) => /公共交通|住宿|停车|公厕|餐饮/.test(text)));
  assert.ok(poor.advice.length <= 3);
  // 缺评分数据时高分占比给一半分，不凭空拉高
  const noRating = capacityScore({ foodN: 12, foodRatedN: 0, foodHighN: 0 });
  const withLow = capacityScore({ foodN: 12, foodRatedN: 10, foodHighN: 0 });
  assert.ok(noRating.dims[0].score > withLow.dims[0].score);
  assert.match(rich.dims[0].text, /高分\(≥4\.3\)占 67%/);
});

test("地域风貌与画风预设：苏州写白墙黛瓦，画风可选可自定义，三镜都带画风", function () {
  assert.match(regionTone("苏州").zh, /白墙黛瓦/);
  assert.equal(regionTone("火星"), null);
  assert.equal(resolveStyle("shinkai").label, "新海诚光影");
  assert.equal(resolveStyle("nope").id, COMIC_STYLES[0].id);
  assert.equal(resolveStyle("shinkai", "厚涂油画").zh, "厚涂油画");
  const pack = compileSpacePrompts({ city: "苏州", place: "平江路", heading: 90, light: "低角度右侧光", style: "ink" });
  assert.match(pack.facing, /水墨淡彩/);
  assert.ok(pack.fills.some((row) => /画风：水墨/.test(row)));
});

test("英文 Prompt 零汉字泄漏：常见地标用译名，无译名回退为通用英文地标词", function () {
  const pack = compileSpacePrompts({
    city: "苏州", place: "平江路", heading: 90, action: "阿禾沿河奔跑。", character: "阿禾，米白风衣", light: "低角度右侧光",
    landmarks: [{ name: "拙政园", visibility: "confirmed", bearing: 90, meters: 200 }, { name: "某某小巷口", visibility: "confirmed", bearing: 90, meters: 200 }],
  });
  assert.match(pack.en.facing, /the Humble Administrator's Garden/);
  assert.match(pack.en.facing, /the local landmark/);
  assert.doesNotMatch(pack.en.facing, /[\u4e00-\u9fff]/);
  assert.match(formatShotPrompt(pack, "comfyui", "facing"), /Pingjiang Road/);
  assert.match(pack.motion.facing.zh, /侧跟人物奔跑/);
});

test("现代戏不注入古旧地域风貌，业态标签如实标注餐饮街区", function () {
  const modern = compileSpacePrompts({ city: "上海", place: "陆家嘴", modern: true, light: "夜景" });
  assert.doesNotMatch(modern.facing, /石库门|红砖洋楼/);
  assert.equal(TRADE_LABELS[1], "餐饮街区");
  assert.equal(inferShotMode("阿禾捡到灯笺", "阿禾", "", ""), "solo");
  assert.equal(inferShotMode("林深拦住苏晚", "林深", "", ""), "dialogue");
});

test("文旅巡礼宣发包：主二维码优先专属地图、其次巡礼页、最后首站导航，离线页转义安全", function () {
  const base = buildTourPayload({
    title: "平江路的灯笺<script>",
    city: "苏州",
    totalKm: 2.1,
    totalWalkMins: 28,
    personalMapLink: "https://surl.amap.com/map1",
    tourPageUrl: "http://127.0.0.1:8787/t/abcd1234",
    stops: [
      { sceneNo: 1, name: "平江路", beat: "捡到灯笺", capacityGrade: "A+", capacityScore: 90, navUrl: "https://uri.amap.com/navigation?to=120.63,31.31", shops: [{ name: "哑巴生煎", category: "餐饮", rating: "4.7", meters: 120 }] },
    ],
  });
  assert.equal(pickOverviewQr(base).kind, "personal-map");
  assert.equal(pickOverviewQr(Object.assign({}, base, { personalMapLink: "" })).kind, "tour-page");
  assert.equal(pickOverviewQr(Object.assign({}, base, { personalMapLink: "", tourPageUrl: "" })).kind, "first-stop");
  const html = renderOfflineTourHtml(base);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /哑巴生煎/);
  const copy = buildPromoCopy(base);
  assert.match(copy.xiaohongshu, /跟着《平江路的灯笺/);
  assert.match(copy.wechat, /剧后承接总评/);
});

test("多图：photosOf 去重、只保留 http(s)、最多 5 张，第一张兼容旧 photo 字段", function () {
  const poi = { photos: [
    { url: "https://img.example/a.jpg" }, { url: "https://img.example/a.jpg" }, "https://img.example/b.jpg",
    { url: "data:image/png;base64,xx" }, { url: "//img.example/c.jpg" }, { url: "https://img.example/d.jpg" },
    { url: "https://img.example/e.jpg" }, { url: "https://img.example/f.jpg" },
  ] };
  const list = photosOf(poi);
  assert.equal(list.length, 5);
  assert.equal(list[0], "https://img.example/a.jpg");
  assert.ok(!list.includes("data:image/png;base64,xx"));
  assert.deepEqual(photosOf({}), []);
});

test("种子样例的四维承接字段齐全，且等级与分数一致", function () {
  // 与 workspace-data.js 中 capacityInputs 的示意值保持一致（见 seedLogistics）
  const box = { window: {} };
  vm.runInNewContext(readFileSync(new URL("../workspace-data.js", import.meta.url), "utf8"), box);
  const scenes = box.window.LENSPIN_WORKSPACE.comicPresets[0].scenes;
  scenes.forEach((scene) => {
    [scene, ...(scene.alts || [])].forEach((cand) => {
      assert.ok(cand.capacityInputs, cand.place);
      const cap = capacityScore(cand.capacityInputs);
      assert.equal(cap.grade, cand.capacity, cand.place);
      assert.equal(cap.dims.length, 4);
    });
  });
});
