import assert from "node:assert/strict";
import test from "node:test";
import {
  DemoController, GROUPS, PAGES, STEPS, demoUrl, parseDemoParam, stepIndex, stepsByGroup, sweepValues,
} from "./demo-steps.js";

function make(page, extra = {}) {
  const log = [];
  const ctl = new DemoController({
    page,
    handlers: {
      onStep: ({ step }) => log.push("step:" + step.id),
      onBeat: ({ step, beat }) => log.push("beat:" + step.id + ":" + beat.do + (beat.arg === undefined ? "" : "=" + beat.arg)),
      onNavigate: (nav) => log.push("nav:" + nav.page + "?demo=" + nav.demo),
      onEnd: ({ reason }) => log.push("end:" + reason),
      ...extra,
    },
  });
  return { ctl, log };
}

function run(ctl, totalMs, stepMs = 100) {
  for (let t = 0; t < totalMs; t += stepMs) ctl.tick(stepMs);
}

test("清单：13 个环节，id 唯一，分组/页面合法，节拍与扫掠区间有序", () => {
  assert.equal(STEPS.length, 13);
  assert.equal(new Set(STEPS.map((s) => s.id)).size, STEPS.length);
  const groups = new Set(GROUPS.map((g) => g.id));
  for (const s of STEPS) {
    assert.ok(groups.has(s.group), s.id);
    assert.ok(PAGES[s.page], s.id);
    // 漫剧画布要连续看连线、罗盘、转场和 Prompt，单独放宽
    const max = s.id === "comic-canvas" || s.id === "comic-recommend" ? 15000 : 10000;
    assert.ok(s.durationMs >= 4000 && s.durationMs <= max, s.id);
    assert.ok(s.title && s.caption, s.id);
    let last = 0;
    for (const b of s.beats) {
      assert.ok(b.at >= 0 && b.at <= 1 && b.at >= last, s.id + " beat 顺序");
      assert.ok(b.do, s.id);
      last = b.at;
    }
    for (const sw of s.sweeps || []) assert.ok(sw.from >= 0 && sw.to <= 1 && sw.from < sw.to, s.id);
  }
  assert.deepEqual(stepsByGroup().map((g) => g.id), ["overview", "live", "comic"]);
  assert.equal(stepsByGroup().reduce((n, g) => n + g.steps.length, 0), STEPS.length);
});

test("计划约定的环节顺序：首页 → 真人剧 7 → 漫剧 5，两套各以交付收尾", () => {
  assert.deepEqual(STEPS.map((s) => s.id), [
    "home-dual", "live-script", "live-schedule", "live-sun", "live-logistics", "live-reference",
    "trace-ledger", "publish-tour",
    "comic-script", "comic-recommend", "comic-canvas", "comic-mcp", "comic-publish",
  ]);
  assert.deepEqual(STEPS.filter((s) => s.page === "home").map((s) => s.id), ["home-dual"]);
});

test("URL 参数：all / 合法环节 id / 非法值", () => {
  assert.deepEqual(parseDemoParam("?demo=all"), { kind: "all", stepId: null });
  assert.deepEqual(parseDemoParam("?foo=1&demo=live-sun"), { kind: "step", stepId: "live-sun" });
  assert.equal(parseDemoParam("?demo=nope"), null);
  assert.equal(parseDemoParam(""), null);
  assert.equal(parseDemoParam(undefined), null);
  assert.equal(demoUrl("workspace", "all"), "workspace.html?demo=all");
  assert.equal(demoUrl("home", "home-dual"), "index.html?demo=home-dual");
});

test("光影扫掠：区间外取端点，区间内单调递增", () => {
  const sun = STEPS[stepIndex("live-sun")];
  assert.equal(sweepValues(sun, 0).scrub, 6);
  assert.equal(sweepValues(sun, 1).scrub, 17.25);
  let prev = -Infinity;
  for (let f = 0; f <= 1; f += 0.05) {
    const v = sweepValues(sun, f).scrub;
    assert.ok(v >= prev - 1e-9);
    prev = v;
  }
  assert.deepEqual(sweepValues(STEPS[0], 0.5), {});
});

test("单步：节拍各触发一次，时间走满后结束", () => {
  const { ctl, log } = make("workspace");
  assert.equal(ctl.startStep("live-schedule"), true);
  assert.equal(ctl.state.status, "playing");
  run(ctl, 20000);
  const beats = log.filter((l) => l.startsWith("beat:"));
  assert.equal(beats.length, STEPS[stepIndex("live-schedule")].beats.length);
  assert.deepEqual(beats.slice(0, 2), ["beat:live-schedule:ws.ready=live", "beat:live-schedule:ws.tab=schedule"]);
  assert.equal(log.at(-1), "end:done");
  assert.equal(ctl.state.status, "idle");
});

test("工作台连播：只演本页 12 个环节，顺序正确并以 done 收尾", () => {
  const { ctl, log } = make("workspace");
  ctl.startAll();
  run(ctl, 200000, 50);
  const seen = log.filter((l) => l.startsWith("step:")).map((l) => l.slice(5));
  assert.deepEqual(seen, STEPS.filter((s) => s.page === "workspace").map((s) => s.id));
  assert.equal(log.at(-1), "end:done");
  assert.equal(log.some((l) => l.startsWith("nav:")), false);
});

test("分组连播：只演该组环节，上一步/下一步不越组", () => {
  for (const group of ["live", "comic"]) {
    const ids = STEPS.filter((s) => s.group === group).map((s) => s.id);
    assert.deepEqual(parseDemoParam("?demo=" + group), { kind: "group", stepId: null, groupId: group });
    const { ctl, log } = make("workspace");
    assert.equal(ctl.startGroup(group), true);
    assert.equal(ctl.state.total, ids.length);
    run(ctl, 200000, 50);
    assert.deepEqual(log.filter((l) => l.startsWith("step:")).map((l) => l.slice(5)), ids);
    assert.equal(log.at(-1), "end:done");
    ctl.startGroup(group);
    for (let i = 0; i < 20; i++) ctl.next();
    assert.equal(ctl.state.step.id, ids.at(-1));
    for (let i = 0; i < 20; i++) ctl.prev();
    assert.equal(ctl.state.step.id, ids[0]);
  }
  const { ctl, log } = make("home");
  assert.equal(ctl.startGroup("nope"), false);
  ctl.startGroup("comic");
  assert.deepEqual(log, ["nav:workspace?demo=comic"]);
});

test("首页连播：先演首页，再跳 workspace.html?demo=all 接力", () => {
  const { ctl, log } = make("home");
  ctl.startAll();
  assert.equal(log[0], "step:home-dual");
  run(ctl, STEPS[0].durationMs + 100);
  assert.equal(log.at(-1), "nav:workspace?demo=all");
  assert.equal(ctl.state.status, "idle");
});

test("首页点工作台单步：不在本页播放，而是跳转 ?demo=<id>", () => {
  const { ctl, log } = make("home");
  assert.equal(ctl.startStep("comic-mcp"), false);
  assert.deepEqual(log, ["nav:workspace?demo=comic-mcp"]);
  assert.equal(ctl.startStep("不存在"), false);
});

test("暂停期间时间不推进，继续后接着走", () => {
  const { ctl } = make("workspace");
  ctl.startStep("live-script");
  run(ctl, 1000);
  const before = ctl.state.elapsedMs;
  ctl.pause();
  run(ctl, 3000);
  assert.equal(ctl.state.elapsedMs, before);
  assert.equal(ctl.state.status, "paused");
  ctl.resume();
  run(ctl, 500);
  assert.ok(ctl.state.elapsedMs > before);
});

test("连播中的上一步/下一步，首尾夹紧", () => {
  const { ctl, log } = make("workspace");
  ctl.startAll();
  assert.equal(ctl.state.step.id, "live-script");
  assert.equal(ctl.next(), true);
  assert.equal(ctl.state.step.id, "live-schedule");
  assert.equal(ctl.prev(), true);
  assert.equal(ctl.state.step.id, "live-script");
  assert.equal(ctl.prev(), true); // 首项：回到本环节开头
  assert.equal(ctl.state.step.id, "live-script");
  assert.equal(ctl.state.elapsedMs, 0);
  for (let i = 0; i < 20; i++) ctl.next();
  assert.equal(ctl.state.step.id, "comic-publish");
  assert.equal(ctl.next(), false);
  ctl.stop("user");
  assert.equal(log.at(-1), "end:user");
  assert.equal(ctl.state.status, "idle");
});

test("单步模式下的上一步/下一步在同页内切换且不越界", () => {
  const { ctl } = make("workspace");
  ctl.startStep("live-script");
  assert.equal(ctl.prev(), false); // 前一项是首页环节，不跨页
  assert.equal(ctl.next(), true);
  assert.equal(ctl.state.step.id, "live-schedule");
  assert.equal(ctl.state.kind, "single");
  ctl.startStep("comic-publish");
  assert.equal(ctl.next(), false);
});
