// 「一键展示」演示清单与纯状态机：不碰 DOM、不读时钟，时间由 tick(dtMs) 注入，方便 Node 单测。
// 页面驱动（home.js / workspace.js 的桥接调用）由 demo-player.js 负责，这里只描述「演什么、何时触发」。

export const PAGES = { home: "index.html", workspace: "workspace.html" };

export const GROUPS = [
  { id: "overview", title: "首页总览" },
  { id: "live", title: "真人剧 · 勘景、排期与交付" },
  { id: "comic", title: "AI 漫剧 · 空间分镜与交付" },
];

// beats：进入环节后进度跨过 at（0~1）时触发一次；sweeps：在 [from,to] 区间内按缓动连续插值。
export const STEPS = [
  {
    id: "home-dual", group: "overview", page: "home", title: "双模预览",
    caption: "首页双模预览：真人剧看外滩动线与时间窗，AI 漫剧看三镜、光比与穿帮检测",
    durationMs: 9000,
    beats: [{ at: 0, do: "home.mode", arg: "live" }, { at: 0.5, do: "home.mode", arg: "comic" }],
  },
  {
    id: "live-script", group: "live", page: "workspace", title: "剧本拆场",
    caption: "剧本拆场：载入上海样例剧本与预置场次结构，直接进入高德真实勘景",
    durationMs: 5000,
    beats: [{ at: 0, do: "ws.ready", arg: "live" }, { at: 0, do: "ws.tab", arg: "script" }],
  },
  {
    id: "live-schedule", group: "live", page: "workspace", title: "勘景排期",
    caption: "勘景排期：地图联合选点，把剧情顺序重排为全天最优拍摄时间窗",
    durationMs: 6500,
    beats: [
      { at: 0, do: "ws.ready", arg: "live" }, { at: 0, do: "ws.tab", arg: "schedule" },
      { at: 0.35, do: "ws.scene", arg: 0 }, { at: 0.65, do: "ws.scene", arg: 1 },
    ],
  },
  {
    id: "live-sun", group: "live", page: "workspace", title: "光影时间轴",
    caption: "光影时间轴：按太阳位置公式推算，拖动时间即可看每个机位的逆光与顺光",
    durationMs: 7000,
    beats: [
      { at: 0, do: "ws.ready", arg: "live" }, { at: 0, do: "ws.tab", arg: "schedule" },
      { at: 0.02, do: "ws.scene", arg: 2 },
    ],
    sweeps: [{ key: "scrub", from: 0.06, to: 0.92, values: [6, 17.25] }],
  },
  {
    id: "live-logistics", group: "live", page: "workspace", title: "后勤圈与雨天预案",
    caption: "300 米后勤圈看停车、餐饮、洗手间；一键切雨天，自动换室内备选并重排",
    durationMs: 8000,
    beats: [
      { at: 0, do: "ws.ready", arg: "live" }, { at: 0, do: "ws.tab", arg: "schedule" },
      { at: 0.1, do: "ws.logistics", arg: true },
      { at: 0.5, do: "ws.rain", arg: true },
    ],
  },
  {
    id: "live-reference", group: "live", page: "workspace", title: "找同款平替",
    caption: "找同款：当首选机位不可用，按气质与光线检索平替取景地",
    durationMs: 6000,
    beats: [{ at: 0, do: "ws.ready", arg: "live" }, { at: 0, do: "ws.tab", arg: "reference" }],
  },
  {
    id: "trace-ledger", group: "live", page: "workspace", title: "调用台账",
    caption: "每次高德调用与决策都进台账，评审可回溯、可复核",
    durationMs: 5500,
    beats: [
      { at: 0, do: "ws.ready", arg: "live" }, { at: 0, do: "ws.tab", arg: "schedule" },
      { at: 0.15, do: "ws.trace", arg: true },
    ],
  },
  {
    id: "publish-tour", group: "live", page: "workspace", title: "交付：发布与通告单",
    caption: "采纳方案后一键生成剧组通告单与取景地导航二维码，交付现场",
    durationMs: 7000,
    beats: [
      { at: 0, do: "ws.ready", arg: "live" }, { at: 0, do: "ws.tab", arg: "publish" },
      { at: 0.5, do: "ws.callsheet", arg: true },
    ],
  },
  {
    id: "comic-script", group: "comic", page: "workspace", title: "漫剧分镜脚本",
    caption: "剧本只写场景：老城水巷、古城墙、湖边步道、夜市，没有指定任何地点",
    durationMs: 5000,
    beats: [{ at: 0, do: "ws.comicScript" }],
  },
  {
    id: "comic-recommend", group: "comic", page: "workspace", title: "以剧找景",
    caption: "按场景类型检索并排序，给出推荐和理由；换成远处的备选会立刻亮风险，换回后采用",
    durationMs: 14000,
    beats: [
      { at: 0, do: "ws.comicScript" }, { at: 0.14, do: "ws.recommend" },
      { at: 0.34, do: "ws.canvasFit" }, { at: 0.46, do: "ws.canvasFocus", arg: 2 },
      { at: 0.62, do: "ws.compare", arg: "risk" }, { at: 0.8, do: "ws.compare", arg: "best" },
      { at: 0.9, do: "ws.adopt" },
    ],
  },
  {
    id: "comic-canvas", group: "comic", page: "workspace", title: "空间画布与穿帮检测",
    caption: "空间画布：看四场连线、机位光影与剧后承接度，再看地点事实如何写进三镜 Prompt",
    durationMs: 14000,
    beats: [
      { at: 0, do: "ws.recommend", arg: "keep" }, { at: 0, do: "ws.dockTab", arg: "view" },
      { at: 0.2, do: "ws.canvasFit" }, { at: 0.3, do: "ws.canvasFocus", arg: 0 },
      { at: 0.5, do: "ws.canvasFocus", arg: 2 }, { at: 0.76, do: "ws.dockTab", arg: "prompt" },
    ],
  },
  {
    id: "comic-mcp", group: "comic", page: "workspace", title: "MCP 与平台资产包",
    caption: "一键导出 MCP Server 与平台资产包，直接接入漫剧生成工具链",
    durationMs: 5500,
    beats: [
      { at: 0, do: "ws.ready", arg: "comic" }, { at: 0, do: "ws.tab", arg: "assets" },
      { at: 0.15, do: "ws.mcp", arg: true },
    ],
  },
  {
    id: "comic-publish", group: "comic", page: "workspace", title: "交付：打卡与宣发",
    caption: "剧后交付：巡礼路线、分场打卡海报、文旅宣发物料包与高德专属地图",
    durationMs: 7000,
    beats: [{ at: 0, do: "ws.ready", arg: "comic" }, { at: 0, do: "ws.tab", arg: "publish" }],
  },
];

export function stepIndex(id, steps = STEPS) {
  return steps.findIndex((s) => s.id === id);
}

export function stepsByGroup(steps = STEPS, groups = GROUPS) {
  return groups
    .map((g) => ({ ...g, steps: steps.filter((s) => s.group === g.id) }))
    .filter((g) => g.steps.length > 0);
}

// ?demo=all → 全部连播；?demo=<groupId> → 分组连播；?demo=<stepId> → 单步；其余忽略。
export function parseDemoParam(search, steps = STEPS) {
  const raw = new URLSearchParams(String(search || "")).get("demo");
  if (!raw) return null;
  if (raw === "all") return { kind: "all", stepId: null };
  if (steps.some((s) => s.group === raw)) return { kind: "group", stepId: null, groupId: raw };
  return stepIndex(raw, steps) >= 0 ? { kind: "step", stepId: raw } : null;
}

export function demoUrl(page, demo) {
  return PAGES[page] + "?demo=" + encodeURIComponent(demo);
}

function easeInOut(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function sweepValues(step, fraction) {
  const out = {};
  for (const sw of step.sweeps || []) {
    const span = sw.to - sw.from;
    const t = span <= 0 ? 1 : Math.min(1, Math.max(0, (fraction - sw.from) / span));
    out[sw.key] = sw.values[0] + (sw.values[1] - sw.values[0]) * easeInOut(t);
  }
  return out;
}

const noop = () => {};

export class DemoController {
  // handlers: onStep({step,index,pos,total}) onBeat({step,beat}) onProgress({step,fraction,sweeps})
  //           onNavigate({page,demo}) onEnd({reason}) onChange(state)
  constructor({ steps = STEPS, page = "workspace", handlers = {} } = {}) {
    this.steps = steps;
    this.page = page;
    this.h = { onStep: noop, onBeat: noop, onProgress: noop, onNavigate: noop, onEnd: noop, onChange: noop, ...handlers };
    this._reset();
  }

  _reset() {
    this.status = "idle"; // idle | playing | paused
    this.kind = null; // all | group | single
    this.groupId = null;
    this.queue = [];
    this.pos = -1;
    this.elapsed = 0;
    this.fired = new Set();
  }

  get step() {
    return this.pos >= 0 ? this.steps[this.queue[this.pos]] : null;
  }

  get state() {
    const step = this.step;
    const fraction = step ? Math.min(1, this.elapsed / step.durationMs) : 0;
    return {
      status: this.status, kind: this.kind, step, index: step ? this.queue[this.pos] : -1,
      pos: this.pos, total: this.queue.length, fraction, elapsedMs: this.elapsed,
    };
  }

  _sameId(idx) {
    return this.steps[idx].page === this.page;
  }

  startAll() {
    this.kind = "all";
    this.groupId = null;
    // 首页连播从头开始（先演首页，再跳工作台）；工作台连播只演本页环节。
    this.queue = this.steps.map((_, i) => i).filter((i) => this.page === "home" || this._sameId(i));
    return this._enter(0);
  }

  // 只连播某一分组（如全部真人剧 / 全部 AI 漫剧）
  startGroup(groupId) {
    const queue = this.steps.map((_, i) => i).filter((i) => this.steps[i].group === groupId);
    if (!queue.length) return false;
    this.kind = "group";
    this.groupId = groupId;
    this.queue = queue;
    return this._enter(0);
  }

  startStep(id) {
    const idx = stepIndex(id, this.steps);
    if (idx < 0) return false;
    if (!this._sameId(idx)) {
      this._reset();
      this.h.onNavigate({ page: this.steps[idx].page, demo: id });
      this.h.onChange(this.state);
      return false;
    }
    this.kind = "single";
    this.groupId = null;
    this.queue = [idx];
    return this._enter(0);
  }

  _enter(pos) {
    const idx = this.queue[pos];
    const step = this.steps[idx];
    if (!step) return false;
    if (step.page !== this.page) {
      // 连播跨页：交给页面层跳转，目标页用 ?demo=all 或 ?demo=<groupId> 接力
      const demo = this.groupId || "all";
      this._reset();
      this.h.onNavigate({ page: step.page, demo });
      this.h.onChange(this.state);
      return false;
    }
    this.pos = pos;
    this.elapsed = 0;
    this.fired = new Set();
    this.status = "playing";
    this.h.onStep({ step, index: idx, pos, total: this.queue.length });
    this._fire(0);
    this.h.onProgress({ step, fraction: 0, sweeps: sweepValues(step, 0) });
    this.h.onChange(this.state);
    return true;
  }

  _fire(fraction) {
    const step = this.step;
    (step.beats || []).forEach((beat, i) => {
      if (!this.fired.has(i) && beat.at <= fraction + 1e-9) {
        this.fired.add(i);
        this.h.onBeat({ step, beat });
      }
    });
  }

  tick(dtMs) {
    if (this.status !== "playing" || !this.step) return;
    const step = this.step;
    this.elapsed = Math.min(step.durationMs, this.elapsed + Math.max(0, dtMs));
    const fraction = this.elapsed / step.durationMs;
    this._fire(fraction);
    this.h.onProgress({ step, fraction, sweeps: sweepValues(step, fraction) });
    if (fraction >= 1) {
      this.h.onChange(this.state);
      this._advance();
      return;
    }
    this.h.onChange(this.state);
  }

  _advance() {
    if (this.kind !== "single" && this.pos + 1 < this.queue.length) {
      this._enter(this.pos + 1);
    } else {
      this.stop("done");
    }
  }

  next() {
    if (!this.step) return false;
    if (this.kind !== "single") {
      if (this.pos + 1 >= this.queue.length) return false;
      return this._enter(this.pos + 1);
    }
    return this._jumpSamePage(1);
  }

  prev() {
    if (!this.step) return false;
    if (this.kind !== "single") return this._enter(Math.max(0, this.pos - 1));
    return this._jumpSamePage(-1);
  }

  _jumpSamePage(dir) {
    let idx = this.queue[this.pos] + dir;
    while (idx >= 0 && idx < this.steps.length && !this._sameId(idx)) idx += dir;
    if (idx < 0 || idx >= this.steps.length) return false;
    this.queue = [idx];
    return this._enter(0);
  }

  pause() {
    if (this.status !== "playing") return;
    this.status = "paused";
    this.h.onChange(this.state);
  }

  resume() {
    if (this.status !== "paused") return;
    this.status = "playing";
    this.h.onChange(this.state);
  }

  toggle() {
    if (this.status === "playing") this.pause();
    else this.resume();
  }

  stop(reason = "stopped") {
    const had = this.status !== "idle";
    this._reset();
    if (had) this.h.onEnd({ reason });
    this.h.onChange(this.state);
  }
}
