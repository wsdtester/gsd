// 「一键展示」：右下角悬浮按键 + 分组菜单 + 紧凑播控条。
// 通过 window.LENSPIN_HOME_BRIDGE / LENSPIN_WORKSPACE_BRIDGE 驱动真实页面，不改业务数据，不新增外网请求。
import {
  DemoController, STEPS, demoUrl, parseDemoParam, stepsByGroup,
} from "./engine/demo-steps.js?v=5";

const PAGE = document.getElementById("app") ? "workspace" : "home";
const PAGE_STEPS = STEPS.filter((s) => s.page === PAGE);
const MAX_DT = 120; // 切后台回来时不要一口气快进

function el(tag, cls, html) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

// 单独提供连播入口的分组
const GROUP_PLAYS = [
  { id: "live", title: "全部真人剧" },
  { id: "comic", title: "全部 AI 漫剧" },
];

function totalLabel(steps) {
  const sec = Math.round(steps.reduce((n, s) => n + s.durationMs, 0) / 1000);
  if (sec < 60) return sec + " 秒";
  return Math.floor(sec / 60) + " 分 " + String(sec % 60).padStart(2, "0") + " 秒";
}

const ICON_PLAY = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .92.5l8.1-5.2a.6.6 0 0 0 0-1L5.42 2.3a.6.6 0 0 0-.92.5Z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="3.5" y="2.5" width="3.2" height="11" rx="1" fill="currentColor"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="1" fill="currentColor"/></svg>';
const ICON_PREV = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2.5" y="3" width="2" height="10" rx="1" fill="currentColor"/><path d="M13 3.2v9.6a.5.5 0 0 1-.78.42l-6.4-4.8a.5.5 0 0 1 0-.84l6.4-4.8A.5.5 0 0 1 13 3.2Z" fill="currentColor"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="11.5" y="3" width="2" height="10" rx="1" fill="currentColor"/><path d="M3 3.2v9.6a.5.5 0 0 0 .78.42l6.4-4.8a.5.5 0 0 0 0-.84l-6.4-4.8A.5.5 0 0 0 3 3.2Z" fill="currentColor"/></svg>';
const ICON_CLOSE = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

/* ------------------------------------------------------------ DOM */
const fab = el("button", "demo-fab",
  '<span class="demo-fab-ic">' + ICON_PLAY + '</span><span class="demo-fab-text">一键展示</span>');
fab.type = "button";
fab.id = "demoFab";
fab.setAttribute("aria-haspopup", "true");
fab.setAttribute("aria-expanded", "false");
fab.title = "一键展示：逐个演示或全流程连播";

const menu = el("div", "demo-menu");
menu.id = "demoMenu";
menu.hidden = true;
menu.setAttribute("role", "menu");

const bar = el("div", "demo-bar");
bar.id = "demoBar";
bar.hidden = true;
bar.setAttribute("role", "region");
bar.setAttribute("aria-label", "一键展示播控");
bar.innerHTML =
  '<div class="demo-bar-main">' +
  '<div class="demo-bar-text"><span class="demo-bar-badge" id="demoBadge"></span>' +
  '<span class="demo-bar-caption" id="demoCaption" aria-live="polite"></span></div>' +
  '<div class="demo-bar-ctl">' +
  '<button type="button" class="demo-btn" id="demoPrev" title="上一步（←）" aria-label="上一步">' + ICON_PREV + "</button>" +
  '<button type="button" class="demo-btn is-main" id="demoToggle" title="暂停 / 继续（空格）" aria-label="暂停">' + ICON_PAUSE + "</button>" +
  '<button type="button" class="demo-btn" id="demoNext" title="下一步（→）" aria-label="下一步">' + ICON_NEXT + "</button>" +
  '<button type="button" class="demo-btn demo-exit" id="demoExit" title="退出演示（Esc）" aria-label="退出演示">' + ICON_CLOSE + "<span>退出</span></button>" +
  "</div></div>" +
  '<div class="demo-progress" aria-hidden="true"><i id="demoProgress"></i></div>';

document.body.append(menu, bar, fab);

const $ = (id) => document.getElementById(id);
const ui = {
  badge: $("demoBadge"), caption: $("demoCaption"), progress: $("demoProgress"),
  toggle: $("demoToggle"), prev: $("demoPrev"), next: $("demoNext"),
};

function buildMenu() {
  const groups = stepsByGroup(PAGE_STEPS);
  let html =
    '<div class="demo-menu-head"><strong>一键展示</strong><span>真实页面自动演示，无需操作</span></div>' +
    '<button type="button" class="demo-all" role="menuitem" data-demo="all">' +
    '<span class="demo-all-ic">' + ICON_PLAY + "</span>" +
    '<span class="demo-all-text"><b>全部连播</b><em>' + PAGE_STEPS.length + " 个环节 · 约 " + totalLabel(PAGE_STEPS) + "</em></span></button>";
  const plays = GROUP_PLAYS
    .map((p) => ({ ...p, steps: PAGE_STEPS.filter((s) => s.group === p.id) }))
    .filter((p) => p.steps.length > 0);
  if (plays.length) {
    html += '<div class="demo-plays">' + plays.map((p) =>
      '<button type="button" class="demo-play" role="menuitem" data-demo-group="' + p.id + '" aria-label="' + p.title + '连播">' +
      '<b><span class="demo-play-ic">' + ICON_PLAY + "</span>" + p.title + "</b>" +
      "<em>连播 " + p.steps.length + " 个 · " + totalLabel(p.steps) + "</em></button>").join("") + "</div>";
  }
  groups.forEach((g) => {
    html += '<div class="demo-group"><div class="demo-group-title">' + g.title + "</div>";
    g.steps.forEach((s) => {
      const cross = s.page !== PAGE ? '<i class="demo-cross">工作台</i>' : "";
      html += '<button type="button" class="demo-item" role="menuitem" data-demo="' + s.id + '">' +
        "<span>" + s.title + "</span>" + cross + "</button>";
    });
    html += "</div>";
  });
  menu.innerHTML = html;
}
buildMenu();

/* ------------------------------------------------------------ 页面驱动 */
const home = () => window.LENSPIN_HOME_BRIDGE;
const ws = () => window.LENSPIN_WORKSPACE_BRIDGE;

const ACTIONS = {
  "home.mode": (arg) => home() && home().setMode(arg),
  "ws.ready": (arg) => ws() && ws().ensureReady(arg),
  "ws.tab": (arg) => ws() && ws().setTab(arg),
  "ws.scene": (arg) => ws() && ws().selectScene(arg),
  "ws.logistics": (arg) => ws() && ws().setLogistics(arg),
  "ws.rain": (arg) => ws() && ws().setRain(arg),
  "ws.mcp": (arg) => ws() && ws().setMcpOpen(arg),
  "ws.trace": (arg) => ws() && ws().setTraceOpen(arg),
  "ws.canvasFit": () => ws() && ws().canvasFit(),
  "ws.canvasFocus": (arg) => ws() && ws().focusCanvasScene(arg),
  "ws.dockTab": (arg) => ws() && ws().setDockTab(arg),
  "ws.comicScript": () => ws() && ws().showComicScript(),
  "ws.recommend": (arg) => ws() && ws().recommend(arg === "keep"),
  "ws.compare": (arg) => ws() && ws().compare(arg),
  "ws.adopt": () => ws() && ws().adopt(),
  "ws.callsheet": (arg) => ws() && ws().setCallSheetOpen(arg),
};

function safely(fn) {
  try { fn(); } catch (err) { console.warn("[demo]", err); }
}

function cleanup() {
  if (PAGE === "workspace" && ws()) safely(() => ws().resetOverlays());
}

/* ------------------------------------------------------------ 状态机接线 */
const ctl = new DemoController({
  page: PAGE,
  steps: PAGE_STEPS,
  handlers: {
    onStep: () => cleanup(),
    onBeat: ({ beat }) => {
      const act = ACTIONS[beat.do];
      if (act) safely(() => act(beat.arg));
    },
    onProgress: ({ sweeps }) => {
      if (sweeps.scrub !== undefined && ws()) safely(() => ws().setScrub(sweeps.scrub));
    },
    onNavigate: ({ page, demo }) => {
      location.href = demoUrl(page, demo);
    },
    onEnd: () => cleanup(),
    onChange: render,
  },
});

function render(state) {
  const active = state.status !== "idle";
  bar.hidden = !active;
  fab.classList.toggle("is-playing", active);
  document.body.classList.toggle("demo-playing", active);
  if (!active) return;
  const step = state.step;
  const paused = state.status === "paused";
  ui.badge.textContent = (state.kind !== "single" ? state.pos + 1 + "/" + state.total + " · " : "") + step.title;
  ui.caption.textContent = step.caption;
  const overall = state.kind !== "single" ? (state.pos + state.fraction) / state.total : state.fraction;
  ui.progress.style.width = (Math.min(1, overall) * 100).toFixed(2) + "%";
  ui.toggle.innerHTML = paused ? ICON_PLAY : ICON_PAUSE;
  ui.toggle.setAttribute("aria-label", paused ? "继续" : "暂停");
  bar.classList.toggle("is-paused", paused);
}

let last = 0;
function frame(now) {
  const dt = Math.min(MAX_DT, Math.max(0, now - last));
  last = now;
  if (!document.hidden) ctl.tick(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });

/* ------------------------------------------------------------ 交互 */
// 进入工作台后的引导气泡：指向「一键展示」，点按键 / 关闭 / 开始演示 / 超时后收起
const GUIDE_DELAY = 1200;
const GUIDE_STAY = 20000;
let guide = null;
let guideMask = null;
let guideTimer = 0;

function hideGuide() {
  clearTimeout(guideTimer);
  fab.classList.remove("is-guided");
  if (guide) guide.remove();
  if (guideMask) guideMask.remove();
  guide = guideMask = null;
}

function showGuide() {
  if (guide || !menu.hidden || ctl.state.status !== "idle") return;
  guide = el("div", "demo-guide",
    '<button type="button" class="demo-guide-main"><b>点「一键展示」，先看一遍演示</b>' +
    "<span>页面会自动操作，约 " + totalLabel(PAGE_STEPS) + "看完全部功能</span></button>" +
    '<button type="button" class="demo-guide-close" aria-label="关闭引导">' + ICON_CLOSE + "</button>");
  guide.id = "demoGuide";
  guide.setAttribute("role", "status");
  guide.querySelector(".demo-guide-main").addEventListener("click", (e) => {
    e.stopPropagation(); // 否则会被「点击空白关闭菜单」立刻收起
    setMenu(true);
  });
  guide.querySelector(".demo-guide-close").addEventListener("click", hideGuide);
  // 压暗其余区域，只留气泡和按键；点暗处即收起
  guideMask = el("div", "demo-guide-mask");
  guideMask.addEventListener("click", hideGuide);
  document.body.append(guideMask, guide);
  fab.classList.add("is-guided");
  guideTimer = setTimeout(hideGuide, GUIDE_STAY);
}

function setMenu(open) {
  hideGuide();
  menu.hidden = !open;
  fab.setAttribute("aria-expanded", open ? "true" : "false");
}

function start(which, groupId) {
  setMenu(false);
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  if (groupId) ctl.startGroup(groupId);
  else if (which === "all") ctl.startAll();
  else ctl.startStep(which);
}

fab.addEventListener("click", (e) => {
  e.stopPropagation();
  setMenu(menu.hidden);
});
menu.addEventListener("click", (e) => {
  const item = e.target.closest("[data-demo], [data-demo-group]");
  if (item) start(item.getAttribute("data-demo"), item.getAttribute("data-demo-group"));
});
document.addEventListener("click", (e) => {
  if (!menu.hidden && !menu.contains(e.target) && !fab.contains(e.target)) setMenu(false);
});

ui.toggle.addEventListener("click", () => ctl.toggle());
ui.prev.addEventListener("click", () => ctl.prev());
ui.next.addEventListener("click", () => ctl.next());
$("demoExit").addEventListener("click", () => ctl.stop("user"));

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  if (typing) return;
  if (e.key === "Escape") {
    if (guide) hideGuide();
    else if (!menu.hidden) setMenu(false);
    else if (ctl.state.status !== "idle") ctl.stop("user");
    return;
  }
  if (ctl.state.status === "idle") return;
  if (e.key === " " || e.code === "Space") {
    if (t && /^(BUTTON|A)$/.test(t.tagName)) return; // 让按钮自己响应空格，避免重复触发
    e.preventDefault();
    ctl.toggle();
  } else if (e.key === "ArrowRight") {
    ctl.next();
  } else if (e.key === "ArrowLeft") {
    ctl.prev();
  }
});

// 工作台「紧凑」布局下底部有时间轴：播控条改停靠在顶栏下方，避免遮挡
function syncDock() {
  const app = document.getElementById("app");
  bar.setAttribute("data-dock", app && app.getAttribute("data-layout") === "narrow" ? "top" : "bottom");
}
if (PAGE === "workspace") {
  syncDock();
  new MutationObserver(syncDock).observe(document.getElementById("app"), { attributes: true, attributeFilter: ["data-layout"] });
}
document.body.setAttribute("data-demo-page", PAGE);

/* ------------------------------------------------------------ 跨页接力：?demo=all | ?demo=<groupId> | ?demo=<stepId> */
(function autostart() {
  const req = parseDemoParam(location.search, PAGE_STEPS);
  if (!req) {
    // 只在新进入时引导，刷新和前进后退不重复打扰
    const nav = performance.getEntriesByType("navigation")[0];
    if (PAGE === "workspace" && (!nav || nav.type === "navigate")) guideTimer = setTimeout(showGuide, GUIDE_DELAY);
    return;
  }
  const params = new URLSearchParams(location.search);
  params.delete("demo");
  const qs = params.toString();
  history.replaceState(history.state, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
  // 等页面首帧与桥接就绪
  setTimeout(() => {
    if (req.kind === "all") ctl.startAll();
    else if (req.kind === "group") ctl.startGroup(req.groupId);
    else ctl.startStep(req.stepId);
  }, 450);
})();
