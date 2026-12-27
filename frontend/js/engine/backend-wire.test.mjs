import assert from "node:assert/strict";
import test from "node:test";
import { parseScriptText } from "./parse-script.js";
import { requestDirector } from "./director-llm.js";

const script = "第1场 清晨 · 平江路\n阿禾沿河走，晨光落在石桥上。";

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

test("useBackend 时拆场走同源后端，不需要浏览器里的 DeepSeek Key", async () => {
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return jsonResponse(200, {
      ok: true,
      source: "llm",
      scenes: [{ index: 0, title: "平江路晨光", location: "平江路", slot: "dawn", storyTime: "06:10", indoorHint: false, openHint: "", excerpt: "阿禾沿河走", transition: "", searchKeywords: ["古巷"], moodTags: ["潮湿"] }],
    });
  };
  try {
    const out = await parseScriptText(script, { useBackend: true, backendBase: "" });
    assert.equal(out.source, "llm");
    assert.equal(out.scenes.length, 1);
    assert.equal(out.scenes[0].location, "平江路");
    assert.equal(calls[0].url, "/api/llm/parse-script");
    assert.equal(JSON.parse(calls[0].init.body).script, script);
    assert.equal(calls[0].init.headers.Authorization, undefined, "后端分支不应在浏览器带 Key");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("后端 503 时拆场退回本地规则，并给出原因", async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => jsonResponse(503, { ok: false, error: "服务端没有配置大模型 Key" });
  try {
    const out = await parseScriptText(script, { useBackend: true, backendBase: "http://127.0.0.1:8787" });
    assert.equal(out.source, "rules");
    assert.ok(out.scenes.length >= 1, "规则拆场应仍有结果");
    assert.match(out.llmError, /没有配置大模型 Key/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("没有 Key 也没有 useBackend 时保持原来的纯规则拆场", async () => {
  const out = await parseScriptText(script, { key: "", baseUrl: "", model: "" });
  assert.equal(out.source, "rules");
  assert.equal(out.llmError, "");
});

test("requestDirector 的 useBackend 分支只保留服务端校验后的镜头", async () => {
  const compiled = { place: "平江路", establishing: "骨架远景", facing: "骨架正打", reverse: "骨架反打", parts: {} };
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, body: JSON.parse(init.body) });
    return jsonResponse(200, { ok: true, source: "llm", facing: "阿禾站在平江路的河埠头旁", dropped: ["establishing"] });
  };
  const out = await requestDirector(compiled, { beat: "阿禾沿河走" }, { useBackend: true, backendBase: "" }, fetchImpl);
  assert.equal(seen[0].url, "/api/llm/director");
  assert.equal(seen[0].body.compiled.place, "平江路");
  assert.equal(seen[0].body.extra.beat, "阿禾沿河走");
  assert.equal(out.facing, "阿禾站在平江路的河埠头旁");
  assert.equal(out.establishing, undefined);
  assert.deepEqual(out.dropped, ["establishing"]);
});

test("requestDirector 的 useBackend 分支在服务端全部丢弃时报错，前端显示骨架", async () => {
  const compiled = { place: "平江路", establishing: "骨架", facing: "骨架", reverse: "骨架", parts: {} };
  const fetchImpl = async () => jsonResponse(502, { ok: false, error: "扩写丢掉了高德事实，已全部丢弃" });
  await assert.rejects(
    requestDirector(compiled, {}, { useBackend: true, backendBase: "" }, fetchImpl),
    /丢掉了高德事实/,
  );
});
