import assert from "node:assert/strict";
import test from "node:test";
import { parseSlugLine, scriptInputKey, scriptStepState, splitShotLabels } from "./script-flow.js";

test("场标拆出时刻、时段、地点和光线，非场标返回 null", () => {
  assert.deepEqual(parseSlugLine("【水巷石板岸 · 16:40 黄昏 · 低角度西晒侧逆光】"),
    { setting: "", place: "水巷石板岸", time: "16:40", period: "黄昏", light: "低角度西晒侧逆光", hours: "", flashback: false });
  const live = parseSlugLine("【内景 · 老式茶馆 · 11:20 白天 · 营业 10:00–12:00、14:00–21:00】");
  assert.equal(live.setting, "内景");
  assert.equal(live.place, "老式茶馆");
  assert.equal(live.time, "11:20");
  assert.equal(live.hours, "营业 10:00–12:00、14:00–21:00");
  assert.equal(parseSlugLine("【古街灯会水岸 · 19:20 夜间 · 闪回去年中秋】").flashback, true);
  assert.equal(parseSlugLine("建立镜头：姑苏老城水巷"), null);
});

test("景别前缀提成标签，台词和提示保留原样", () => {
  const lines = ["建立镜头：水巷晚霞。", "阿禾（轻声自语）：“这扇门。”", "分镜提示：强逆光。"];
  assert.deepEqual(splitShotLabels(lines),
    { shots: ["建立镜头"], prose: ["水巷晚霞。", lines[1], lines[2]] });
});

const draft = { text: "第1场 白天 · 平江路", city: "苏州", area: "姑苏区", scope: "city" };
const key = scriptInputKey(draft);

test("剧本页只看剧本：选定非空剧本即可进入下一步，不依赖高德检索结果", () => {
  assert.deepEqual(scriptStepState({ chosen: false, text: draft.text, key, resultKey: null, parsing: false }),
    { canEnter: false, canParse: false, ready: false });
  assert.deepEqual(scriptStepState({ chosen: true, text: draft.text, key, resultKey: null, parsing: false }),
    { canEnter: true, canParse: true, ready: false });
  assert.deepEqual(scriptStepState({ chosen: true, text: "  ", key, resultKey: null, parsing: false }),
    { canEnter: false, canParse: false, ready: false });
});

test("勘景页检索进行中不能重复发起，检索完成后才 ready", () => {
  assert.deepEqual(scriptStepState({ chosen: true, text: draft.text, key, resultKey: key, parsing: true }),
    { canEnter: true, canParse: false, ready: false });
  assert.deepEqual(scriptStepState({ chosen: true, text: draft.text, key, resultKey: key, parsing: false }),
    { canEnter: true, canParse: true, ready: true });
});

test("当前剧本和取景范围必须与检索结果一致", () => {
  const step = { chosen: true, text: draft.text, key, resultKey: key };
  for (const change of [{ text: "新剧本" }, { city: "重庆" }, { area: "" }, { scope: "polygon", ring: [[1, 2], [3, 4], [5, 6]] }]) {
    const changedKey = scriptInputKey({ ...draft, ...change });
    assert.equal(scriptStepState({ ...step, key: changedKey, text: change.text || draft.text }).ready, false);
  }
  assert.equal(scriptInputKey({ ...draft, ring: [[1, 2]] }), key);
});
