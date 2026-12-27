/* 寻镜 LensPin · 系统工作台交互渲染
   一个共享地图底座 + 三种自适应工作态：
   - 态 1（实拍）：左 360px 窄栏 + 右 70% 主地图 + 底部电影时间线
   - 态 2（对标 / 漫剧）：对标左 440px 栏配 500m 业态对比层；漫剧改为上地图看穿帮 + 下横向宽幅分镜画廊
   - 态 3（剧本 / 发布与交付）：居中 860px 宽画布浮于柔化底图之上（剧本支持临时收起去地图画多边形）
   空间计算在 js/engine/：parse-script、places、roads、weather、map-tools、record。 */
import { enrichSeedScenes, geocodeInCity, profileCandidatePoi, fetchNearbyMerchants, findStyleSubstitutes } from "./engine/places.js";
import { createWorkspaceApi } from "./services/api.js";
import { cleanAction, parseSlugLine, scriptInputKey, scriptStepState, splitShotLabels } from "./engine/script-flow.js?v=5";
import {
  COMIC_PLATFORMS, COMIC_STYLES, capacityScore, comicSearchIntent, continuityEvidence, formatNegativePrompt, formatShotPrompt, isVisualPoi, lightContinuityCheck, lightMirrorNote, heritagePercent, TRADE_LABELS,
  renderShotPlate, slotSunMismatch, spaceLight, spatialCandidateEvidence, styleCosine, tradeTone,
} from "./engine/comic-space.js?v=3";
import { landmarksOf, computeShotReverseShot, compileVisualPrompt, pilgrimageLine } from "./engine/comic-studio.js";
import { downloadZip, dataUrlBytes } from "./engine/zip-pack.js";
import { applyMasterEdit, candidateKey, createMaster, isSchedulableScene, matchMaster, newImageId, projectKeyOf } from "./engine/scene-master.js";
import { openMasterStore } from "./engine/master-store.js";
import { drawCheckinCard, spatialCheckin } from "./engine/checkin-card.js";
import { buildPromoCopy, buildTourPayload, drawTourOverviewPoster, pickOverviewQr, renderOfflineTourHtml } from "./engine/tour-kit.js";
import { isMockCandidate, pickReason, sourceLabel, spatialDockHtml } from "./engine/comic-panel.js?v=5";
import { matrixJobs, jobsFromBlocks } from "./engine/roads.js";
import { parseOpens, fitStart, solveOrders } from "./engine/schedule.js";
import { peakWindow } from "./engine/crowd.js";
import { fetchCityWeather } from "./engine/weather.js";
import { loadSnapshot, saveSnapshot, downloadSnapshot } from "./engine/record.js";
import { addBuildingLayer, syncSunSector, drawDistrict, startDrawPolygon, bindAutoComplete, setSatelliteLayer, setTrafficLayer, syncNativeOverlays } from "./engine/map-tools.js?v=7";

(function () {
  "use strict";

  var MAP = window.LENSPIN_MAP || {
    projection: { zoom: 16, scale: 0.7, center: [121.4805, 31.2392], anchor: [428, 360], view: [872, 852] },
    basemap: { src: "", tileSize: 256, tileOrigin: [0, 0], cols: 1, rows: 1 },
    spots: {},
    routes: [],
  };
  var BASE = window.LENSPIN_DATA;
  var WS = window.LENSPIN_WORKSPACE;

  var esc = function (s) {
    if (s == null) return "";
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var f1 = function (n) { return n.toFixed(1); };

  var STATUS_LIST = ["可拍", "需联系", "已约", "不可用"];

  /* ------------------------------------------------------------ 状态 */
  var MODE_STORE_KEY = "lenspin_project_mode_v1";
  function loadSavedProjectMode() {
    try {
      var m = localStorage.getItem(MODE_STORE_KEY);
      return m === "comic" ? "comic" : "live";
    } catch (e) { return "live"; }
  }
  function saveProjectMode(mode) {
    try { localStorage.setItem(MODE_STORE_KEY, mode); } catch (e) {}
  }

  // 漫剧画风 / 角色外观是剧集级设定：所有场、所有镜头共用，才能前后一致
  var BIBLE_STORE_KEY = "lenspin_comic_bible_v1";
  function loadComicBible() {
    var empty = { style: "guoman", styleText: "", character: "", oppositeCharacter: "" };
    try {
      var raw = JSON.parse(localStorage.getItem(BIBLE_STORE_KEY) || "null");
      return raw && typeof raw === "object" ? Object.assign(empty, raw) : empty;
    } catch (e) { return empty; }
  }
  function saveComicBible(bible) {
    try { localStorage.setItem(BIBLE_STORE_KEY, JSON.stringify(bible)); } catch (e) {}
  }

  var state = {
    comicBible: loadComicBible(),
    photoPick: {},
    projectMode: "live",         // 初始数据为真人剧，启动时按入口选择工作区
    tab: "script",            // script | reference | schedule | assets | publish
    prevTab: "script",        // 从发布与交付返回时恢复的上一个栏目
    activeSceneId: "waibaidu",
    is3d: false,
    isRain: false,
    showBaseline: false,
    comicWeights: { open: 30, style: 35, visit: 25, continuity: 10 },
    comicWeightsOpen: false,
    guideCache: {},
    spatialCaptures: {},
    captureBusy: false,
    traceOpen: false,
    mcpOpen: false,
    mcpTab: "server",         // server | export | webhook
    mcpClient: "cursor",      // cursor | libtv | dify | cli
    mcpToolPreview: "lenspin_select_locations",
    promptPlatform: "standard", // standard | jimeng | kling | libtv | comfyui
    customPrompts: {},
    canvasMapPeek: false,
    dockTab: "view",
    demoAdopted: "",
    canvasPanX: 32,
    canvasPanY: 36,
    canvasZoom: 0.88,
    canvasInited: false,
    canvasNodePos: null,
    mapPickMode: false,
    scopeMode: "city",        // city | polygon
    scrubHour: 17.25,         // 17:15
    shootDate: (function () {
      var d = new Date();
      return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    })(),
    shootDateManual: false,   // 用户改过日期后，切换样例不再覆盖
    refCompareIdx: 0,
    panX: 0,
    panY: 0,
    zoom: 1,
    cities: ["上海"],
    weights: { fit: 35, route: 35, rep: 10, logistics: 20 },
    weightsOpen: true,
    pins: {},
    lastSolveMs: 0,
    solveCombos: 0,
    solveOrders: 0,
    shotOrder: [],
    pickRect: { west: 121.468, south: 31.231, east: 121.494, north: 31.246 },
    pickDrag: null,
    province: "",
    areaText: "",                      // 取景范围补充：区县 / 片区 / 地标，自由输入
    scriptFile: null,                  // 已上传剧本文件 { name, size }
    scriptView: "preview",             // preview（剧本预览卡片）| raw（原文编辑）
    resultScript: WS.project.scriptText, // 当前下游场次对应的剧本，独立于正在编辑的草稿
    scriptChosen: false,
    resultKey: null,
    parsingKey: null,
    recallFailKey: null,         // 上一次检索失败时的输入指纹：勘景页不会对同一输入反复自动重试
    refMode: WS.reference.mode || "drama",
    refQuery: WS.reference.query || "",
    refSceneId: "",
    refToken: 0,
    refLive: null,
    showLogisticsLayer: false,
    refActiveTradeIdx: -1,
    publishSheet: "morning",
    camView: null,
    captured3dViews: {},
    captured3dLive: {},
    masters: {},
    blobs: {},
    masterStore: null,
    masterRecords: [],
    blobHydrateToken: 0,
    parseToken: 0,
    traceStats: { mcp: 0, web: 0 },
    routePreview: null,
    previewToken: 0,
    personalMap: null,
    tourPage: null,
    adopted: false,
    adoptedSig: "",
    roadSource: "",
    recall: { source: "seed", queriedAt: (WS.project && WS.project.recordedAt) || "", note: "内置样例" },
    pickPath: null,
    weatherPack: null,
    weatherManual: false,
    showSatellite: false,
    showTraffic: false,
    liveMerchants: null,
    presetId: "shanghai",
    districtRings: [],
    roadAbort: false,
    matrixToken: 0,
    rainShift: null,
    weightPulseToken: 0,
  };

  // 样例剧本自带的光影日期（"MM-DD"），取今天起最近的一个，保证剧本写的黄昏时刻和太阳高度对得上
  function upcomingDate(monthDay) {
    var year = Number(state.shootDate.slice(0, 4));
    var date = year + "-" + monthDay;
    return date < state.shootDate ? (year + 1) + "-" + monthDay : date;
  }

  function syncShootDateInput() {
    var input = document.getElementById("shootDateInput");
    if (input) input.value = state.shootDate;
  }

  var workspaceFields = [
    "shootDate", "shootDateManual", "activeSceneId", "cities", "province", "areaText", "presetId", "scriptFile", "scriptView", "resultScript",
    "scriptChosen", "resultKey",
    "scopeMode", "pickPath", "pickRect", "districtRings", "scrubHour",
    "recall", "masters", "guideCache", "spatialCaptures", "captured3dViews", "captured3dLive", "customPrompts",
    "canvasNodePos", "canvasInited", "canvasPanX", "canvasPanY", "canvasZoom",
    "weatherPack", "weatherManual", "isRain", "pins", "liveMerchants", "adopted", "adoptedSig", "personalMap", "tourPage",
    "refMode", "refQuery", "refSceneId", "refLive",
  ];

  function workspaceState() {
    var values = {};
    workspaceFields.forEach(function (key) { values[key] = state[key]; });
    if (values.personalMap && values.personalMap.status === "loading") values.personalMap = null;
    if (values.refLive && values.refLive.status === "loading") values.refLive = null;
    return { project: WS.project, scenes: WS.scenes, values: values };
  }

  if (!WS.project.scriptText && WS.cityPresets && WS.cityPresets[0]) {
    WS.project.scriptText = WS.cityPresets[0].scriptText;
  }
  var liveExampleText = WS.project.scriptText;
  function seedLogistics(c) {
    var cap = c.capacityInputs ? capacityScore(c.capacityInputs) : null;
    if (!cap) return { capacity: c.capacity };
    return {
      capacity: cap.grade, capacityScore: cap.score, capacityDims: cap.dims, capacityAdvice: cap.advice,
      foodN: c.capacityInputs.foodN, hotelN: c.capacityInputs.hotelN, transitN: c.capacityInputs.transitN,
      parkingN: c.capacityInputs.parkN, toiletN: c.capacityInputs.toiletN, sample: true,
    };
  }
  var comicExample = WS.comicPresets[0];
  if (!comicExample.scriptText) {
    comicExample.scriptText = comicExample.scenes.map(function (row, i) {
      return "第" + (i + 1) + "场 " + row.period + " · " + row.name + "（" + row.place + "）\n" + row.time + "，" + row.beat;
    }).join("\n\n");
  }
  var comicWorkspace = workspaceState();
  comicWorkspace.project = Object.assign({}, WS.project, {
    title: comicExample.title, city: comicExample.city, cityTag: "江南古城",
    scriptText: comicExample.scriptText, weatherClear: "天气待查询", weatherRain: "天气待查询",
  });
  comicWorkspace.scenes = comicExample.scenes.map(function (row, i) {
    return {
      id: "comic-" + row.id, scriptNo: i + 1, no: i + 1, matchKey: row.place, name: row.place,
      shortLabel: row.place, slot: row.slot, storyTime: row.time, time: row.time, beat: row.beat,
      transition: row.transition || "", targetLnglat: row.ll.slice(), dur: 0.6,
      color: ["#5b4dff", "#0ea5a8", "#ca6d37", "#d9467a"][i % 4],
      selectedCandidate: 0, rainCandidate: 0,
      candidates: [row].concat(row.alts || []).map(function (c, ci) {
        return {
          id: ci ? row.id + "-alt" + ci : row.id, name: c.place, lnglat: c.ll.slice(), indoor: false, cameraSpecs: c.cameraSpecs,
          typeLabel: c.typeLabel, mix: c.mix, openProxy: c.openProxy, logistics: seedLogistics(c),
          geoMeta: { district: c.district, businessAreas: c.business || [] },
        };
      }),
    };
  });
  Object.assign(comicWorkspace.values, {
    activeSceneId: comicWorkspace.scenes[0].id, cities: [comicExample.city], province: comicExample.province,
    areaText: comicExample.areaText, presetId: comicExample.id, resultScript: comicExample.scriptText,
    pickRect: { west: 120.596, south: 31.310, east: 120.730, north: 31.323 },
    scrubHour: toHours(comicExample.scenes[0].time),
    shootDate: comicExample.sunDay ? upcomingDate(comicExample.sunDay) : state.shootDate,
    masters: {}, guideCache: {}, spatialCaptures: {}, captured3dViews: {}, captured3dLive: {}, customPrompts: {},
    pins: {}, districtRings: [], refSceneId: "", refQuery: "",
  });
  var modeWorkspaces = { live: workspaceState(), comic: comicWorkspace };

  function activateWorkspace(mode) {
    if (mode === state.projectMode) return false;
    modeWorkspaces[state.projectMode] = workspaceState();
    var next = modeWorkspaces[mode];
    WS.project = next.project;
    WS.scenes = next.scenes;
    Object.assign(state, next.values);
    state.projectMode = mode;
    state.parseToken++;
    state.parsingKey = null;
    state.matrixToken++;
    state.previewToken++;
    state.refToken++;
    state.routePreview = null;
    state.camView = null;
    state.canvasMapPeek = false;
    state.mapPickMode = false;
    state._sun = null;
    syncShootDateInput();
    setParseProgress(false);
    hideRainShift();
    invalidatePlan();
    reattachMasters();
    document.getElementById("mapViewport").classList.toggle("is-rain", state.isRain);
    if (amapMap) {
      amapMap.setMapStyle(state.isRain ? "amap://styles/grey" : (amapCfg().mapStyle || "amap://styles/light"));
      refreshDistrict();
      refreshWeather();
    }
    return true;
  }

  function downstreamTab() {
    return state.projectMode === "comic" ? "assets" : "schedule";
  }

  function currentScriptKey() {
    return scriptInputKey({
      text: WS.project.scriptText, city: currentCityName(), scope: state.scopeMode, area: state.areaText, ring: state.pickPath,
    });
  }

  function currentScriptStep() {
    return scriptStepState({
      chosen: state.scriptChosen, text: WS.project.scriptText, key: currentScriptKey(),
      resultKey: state.resultKey, parsing: !!state.parsingKey,
    });
  }

  function scriptInputChanged() {
    if (state.parsingKey && state.parsingKey !== currentScriptKey()) {
      state.parseToken++;
      state.matrixToken++;
      state.parsingKey = null;
      setParseProgress(false);
    }
    syncScriptStepChrome();
    // 勘景页上改城市 / 取景范围时自动重新检索；防抖避免逐字输入时连续请求高德
    scheduleAutoRecall(600);
  }

  // 勘景页自动检索：进入勘景页、或取景条件改变后，若当前条件还没有检索结果，就自动调用高德
  var autoRecallTimer = null;
  function scheduleAutoRecall(delay) {
    clearTimeout(autoRecallTimer);
    autoRecallTimer = setTimeout(function () {
      autoRecallTimer = null;
      maybeAutoRecall();
    }, delay || 0);
  }

  function maybeAutoRecall() {
    if (state.tab !== "schedule" && state.tab !== "assets") return;
    if (state.mapPickMode) return; // 正在地图上框选时不检索，等框选结束再说
    var step = currentScriptStep();
    if (!step.canParse || step.ready) return;
    if (state.scopeMode === "polygon" && (!state.pickPath || state.pickPath.length < 3)) return;
    if (state.recallFailKey && state.recallFailKey === currentScriptKey()) return; // 失败后等用户点重试，避免死循环
    runScriptRecall(state.tab);
  }

  function currentLayout() {
    if (state.mapPickMode) return "map-pick";
    if (state.tab === "schedule") return "narrow";
    if (state.tab === "reference") return "medium";
    if (state.tab === "assets") return state.canvasMapPeek ? "canvas-map" : "canvas";
    return "center";
  }

  /* ------------------------------------------------------------ 墨卡托投影（复用首页几何） */
  var proj = MAP.projection;
  var tile = MAP.basemap.tileSize;

  function world(lng, lat) {
    var n = tile * Math.pow(2, proj.zoom);
    var s = Math.sin((lat * Math.PI) / 180);
    return [
      ((lng + 180) / 360) * n,
      (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n,
    ];
  }
  var origin = world(proj.center[0], proj.center[1]);

  // 静态底图投影（小地图与高德加载失败时的降级底图使用）
  function sproject(lnglat) {
    var w = world(lnglat[0], lnglat[1]);
    return [
      proj.anchor[0] + (w[0] - origin[0]) * proj.scale,
      proj.anchor[1] + (w[1] - origin[1]) * proj.scale,
    ];
  }

  // 高德 JS API 地图实例；加载成功后所有叠加层改用地图容器像素坐标
  var amapMap = null;
  var resolveAmapScript = null;
  var amapScriptReady = new Promise(function (resolve) { resolveAmapScript = resolve; });

  function project(lnglat) {
    if (amapMap) {
      var p = amapMap.lngLatToContainer(new AMap.LngLat(lnglat[0], lnglat[1]));
      return [p.x, p.y];
    }
    return sproject(lnglat);
  }

  function basemapRect() {
    var b = MAP.basemap;
    return {
      left: proj.anchor[0] + (b.tileOrigin[0] * tile - origin[0]) * proj.scale,
      top: proj.anchor[1] + (b.tileOrigin[1] * tile - origin[1]) * proj.scale,
      width: b.cols * tile * proj.scale,
      height: b.rows * tile * proj.scale,
    };
  }

  function offsetLine(pts, d) {
    if (!d) return pts;
    var clean = [pts[0]];
    pts.slice(1).forEach(function (p) {
      var q = clean[clean.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1.5) clean.push(p);
    });
    return clean.map(function (p, i) {
      var nx = 0, ny = 0;
      [[clean[i - 1], p, i > 0], [p, clean[i + 1], i < clean.length - 1]].forEach(function (seg) {
        if (!seg[2]) return;
        var dx = seg[1][0] - seg[0][0], dy = seg[1][1] - seg[0][1];
        var len = Math.hypot(dx, dy) || 1;
        nx += -dy / len;
        ny += dx / len;
      });
      var nl = Math.hypot(nx, ny) || 1;
      return [p[0] + (nx / nl) * d, p[1] + (ny / nl) * d];
    });
  }

  function pathD(pts) {
    return "M " + pts.map(function (p) { return f1(p[0]) + " " + f1(p[1]); }).join(" L ");
  }

  function toHours(hhmm) {
    var p = hhmm.split(":");
    return +p[0] + +p[1] / 60;
  }

  function fmtHour(h) {
    var clamped = Math.max(0, Math.min(24, h));
    var hh = Math.floor(clamped + 1e-6);
    var mm = Math.round((clamped - hh) * 60);
    if (mm === 60) { hh += 1; mm = 0; }
    if (hh >= 24) return "24:00";
    return ("0" + hh).slice(-2) + ":" + ("0" + mm).slice(-2);
  }

  function distKm(a, b) {
    var R = 6371;
    var p1 = a[1] * Math.PI / 180, p2 = b[1] * Math.PI / 180;
    var dp = (b[1] - a[1]) * Math.PI / 180;
    var dl = (b[0] - a[0]) * Math.PI / 180;
    var h = Math.sin(dp / 2) * Math.sin(dp / 2) + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) * Math.sin(dl / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function roadKm(a, b) {
    var hit = roadOf(a, b);
    if (hit && hit.status === "ok" && Number.isFinite(hit.km)) return hit.km;
    return distKm(a, b) * 1.35;
  }

  function transitMinKm(km) {
    if (km < 1.15) return Math.max(6, Math.round(km / 0.075));
    return Math.max(5, Math.round(km / 0.32 + 2));
  }

  var SOLAR_TZ = 8;

  function trafficInline(periods) {
    if (!periods) return "";
    if (periods.live) {
      var mode = periods.mock ? "模拟路线" : (periods.mode === "walk" ? "步行路网" : "当前路网");
      return '<b class="is-used">' + mode + " " + periods.mid + "′</b>";
    }
    return '<b class="is-used">直线估算 ' + periods.mid + "′</b>";
  }

  // 路网只使用高德单次查询预估耗时（未接通时按距离线性估算），不伪造分时段路况预测。
  function planLeg(from, to, notBefore, desiredArrive) {
    var hit = roadOf(from, to);
    var live = !!(hit && hit.status === "ok" && Number.isFinite(hit.minutes));
    var km = live ? hit.km : distKm(from, to) * 1.35;
    var mins = live ? hit.minutes : transitMinKm(km);
    var mode = hit && (hit.mode === "walk" || hit.source === "js-walking") ? "walk" : "drive";
    var leave = notBefore;
    if (desiredArrive - mins / 60 > notBefore + 0.25) {
      leave = Math.max(notBefore, desiredArrive - mins / 60);
    }
    return {
      km: km,
      periods: { mid: mins, live: live, mode: mode, mock: !!(hit && hit.source === "mock") },
      key: live ? "live" : "estimate",
      mins: mins,
      leave: leave,
      arrive: leave + mins / 60,
    };
  }

  /* 用户看到的转场只采用高德返回的耗时和路线。planLeg 仍只给求解器做沙盘，不拿来标成路网。 */
  var roadCache = {};
  var roadChain = Promise.resolve();

  function routeKey(a, b) {
    function p(ll) { return Number(ll[0]).toFixed(5) + "," + Number(ll[1]).toFixed(5); }
    return p(a) + ">" + p(b);
  }

  function pointOfCand(cand) {
    return { lng: cand.lnglat[0], lat: cand.lnglat[1], poiId: cand.poiId || "" };
  }

  function roadOf(a, b) {
    return roadCache[routeKey(a, b)] || null;
  }

  function decimateLine(line) {
    if (!line || line.length <= 180) return line || [];
    var step = Math.ceil(line.length / 180);
    var out = [];
    for (var i = 0; i < line.length; i += step) out.push(line[i]);
    var last = line[line.length - 1];
    var tail = out[out.length - 1];
    if (!tail || tail[0] !== last[0] || tail[1] !== last[1]) out.push(last);
    return out;
  }

  function webKeyHeader() {
    var key = readKey("amapWeb");
    return key ? { "X-Amap-Web-Key": key } : {};
  }

  function roadNote(source) {
    if (source === "mock") return "耗时和路线是模拟数据（按直线距离估算），没有调用高德。";
    if (source === "js-walking") return "短于 1.2 公里的转场走高德步行路网，是查询时刻预估。";
    if (source === "direction-v5") return "耗时和路线来自高德路径规划 2.0，是查询时刻预估，不是拍摄日交通预测。";
    return "耗时和路线来自高德驾车路网，是查询时刻预估，不是拍摄日交通预测。当前 Key 不能调用路径规划 2.0，已改用 JS API 返回的路网。";
  }

  function netWord() { return mockOn() && !readKey("amapWeb") ? "模拟路网" : "高德路网"; }

  function roadModeWord(hit) {
    if (!hit) return "路网";
    if (hit.source === "mock") return hit.mode === "walk" ? "模拟步行" : "模拟驾车";
    if (hit.mode === "walk" || hit.source === "js-walking") return "步行";
    return "驾车";
  }

  function storeRoad(fromLl, toLl, hit) {
    roadCache[routeKey(fromLl, toLl)] = hit;
    if (hit && hit.source) state.roadSource = hit.source;
  }

  function drivingError(status, result) {
    var raw = typeof result === "string" ? result : ((result && (result.info || result.message)) || "");
    if (raw === "INVALID_USER_SCODE") {
      return "高德 JS 驾车路网需要安全密钥。请在设置里填写 securityJsCode 并刷新，或改填 Web 服务 Key 走路径规划 2.0";
    }
    if (status === "no_data") return "高德没有这段驾车路线";
    if (raw) return "高德驾车规划没有返回（" + raw + "）";
    return "高德驾车规划没有返回";
  }

  function routeFromSearch(route, source, mode, t0) {
    var line = [];
    (route.steps || []).forEach(function (step) {
      (step.path || []).forEach(function (p) {
        if (p && Number.isFinite(p.lng) && Number.isFinite(p.lat)) line.push([p.lng, p.lat]);
      });
    });
    var seconds = Number(route.time != null ? route.time : route.duration);
    if (!Number.isFinite(seconds)) {
      throw new Error(mode === "walk" ? "高德步行规划没有返回耗时" : "高德驾车规划没有返回耗时");
    }
    var t1 = (window.performance && performance.now) ? performance.now() : Date.now();
    return {
      status: "ok",
      minutes: Math.max(1, Math.round(seconds / 60)),
      km: Math.round((Number(route.distance) || 0) / 100) / 10,
      polyline: decimateLine(line),
      source: source,
      mode: mode,
      queriedAt: new Date().toISOString(),
      ms: Math.max(1, Math.round(t1 - t0)),
    };
  }

  // 模拟地图没有真实的 JS 路网：改走 /amap/routes。填了 Web 服务 Key 时由后端查真实路线，否则返回模拟路线
  function backendRoute(fromLl, toLl, walk) {
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    return fetch(API_BASE + "/amap/routes", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, webKeyHeader()),
      body: JSON.stringify({
        mode: walk ? "walking" : "driving",
        pairs: [{ id: "0", from: { lng: fromLl[0], lat: fromLl[1] }, to: { lng: toLl[0], lat: toLl[1] } }],
      }),
    }).then(function (res) { return res.json(); }).then(function (body) {
      var route = body && body.ok && body.routes && body.routes[0];
      if (!route || route.error) throw new Error((route && route.error) || (body && body.error) || "路线请求没有返回结果");
      var t1 = (window.performance && performance.now) ? performance.now() : Date.now();
      return {
        status: "ok",
        minutes: route.minutes,
        km: route.km,
        polyline: decimateLine(route.polyline),
        source: body.source,
        mode: walk ? "walk" : "drive",
        queriedAt: route.queriedAt,
        ms: Math.max(1, Math.round(t1 - t0)),
      };
    });
  }

  function driveOne(fromLl, toLl, forceWalk) {
    var walk = forceWalk || distKm(fromLl, toLl) < 1.2;
    if (mockOn()) return backendRoute(fromLl, toLl, walk);
    return amapScriptReady.then(function () {
      return new Promise(function (resolve, reject) {
        if (!window.AMap) {
          reject(new Error("高德 JS API 还没加载，路网暂时算不出来"));
          return;
        }
        function run() {
          var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
          if (walk) {
            var walking = new AMap.Walking({ autoFitView: false });
            walking.search(new AMap.LngLat(fromLl[0], fromLl[1]), new AMap.LngLat(toLl[0], toLl[1]), function (status, result) {
              var route = result && result.routes && result.routes[0];
              if (status !== "complete" || !route) {
                reject(new Error(drivingError(status, result).replace("驾车", "步行")));
                return;
              }
              try { resolve(routeFromSearch(route, "js-walking", "walk", t0)); }
              catch (err) { reject(err); }
            });
            return;
          }
          var policy = AMap.DrivingPolicy && (AMap.DrivingPolicy.REAL_TRAFFIC || AMap.DrivingPolicy.LEAST_TIME);
          var driving = new AMap.Driving({ policy: policy, autoFitView: false });
          driving.search(new AMap.LngLat(fromLl[0], fromLl[1]), new AMap.LngLat(toLl[0], toLl[1]), function (status, result) {
            var route = result && result.routes && result.routes[0];
            if (status !== "complete" || !route) {
              reject(new Error(drivingError(status, result)));
              return;
            }
            try { resolve(routeFromSearch(route, "js-driving", "drive", t0)); }
            catch (err) { reject(err); }
          });
        }
        var pluginName = walk ? "AMap.Walking" : "AMap.Driving";
        if (walk ? AMap.Walking : AMap.Driving) run();
        else AMap.plugin([pluginName], run);
      });
    });
  }

  function requestRoadsByJs(jobs) {
    var chain = Promise.resolve();
    jobs.forEach(function (job) {
      chain = chain.then(function () {
        var key = routeKey(job.fromLl, job.toLl);
        var hit = roadCache[key];
        if (hit && hit.status === "ok") return;
        return driveOne(job.fromLl, job.toLl).then(function (road) {
          storeRoad(job.fromLl, job.toLl, road);
        }).catch(function (err) {
          storeRoad(job.fromLl, job.toLl, { status: "error", error: err.message || "驾车规划失败" });
        });
      });
    });
    return chain;
  }

  function requestRoadsNow(jobs) {
    var need = jobs.filter(function (job) {
      var hit = roadCache[routeKey(job.fromLl, job.toLl)];
      return !(hit && hit.status === "ok");
    });
    if (!need.length) return Promise.resolve();
    var shortJobs = need.filter(function (job) { return distKm(job.fromLl, job.toLl) < 1.2; });
    var longJobs = need.filter(function (job) { return distKm(job.fromLl, job.toLl) >= 1.2; });
    return requestRoadsByJs(shortJobs).then(function () {
      if (!longJobs.length) return;
      return requestDrivingRoutes(longJobs);
    });
  }

  function requestDrivingRoutes(need) {
    if (!need.length) return Promise.resolve();
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    return fetch(API_BASE + "/amap/routes", {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, webKeyHeader()),
      body: JSON.stringify({
        pairs: need.map(function (job, i) {
          return { id: String(i), from: job.from, to: job.to };
        }),
      }),
    }).then(function (res) {
      return res.json().then(function (body) { return { ok: res.ok, body: body }; });
    }).then(function (pack) {
      var body = pack.body || {};
      var usable = body.source === "direction-v5" || (body.source === "mock" && mockOn());
      if (body.ok && usable && Array.isArray(body.routes)) {
        var t1 = (window.performance && performance.now) ? performance.now() : Date.now();
        var ms = Math.max(1, Math.round((t1 - t0) / Math.max(1, body.routes.length)));
        body.routes.forEach(function (route) {
          var job = need[+route.id];
          if (!job || route.error) return;
          storeRoad(job.fromLl, job.toLl, {
            status: "ok",
            minutes: route.minutes,
            km: route.km,
            polyline: decimateLine(route.polyline),
            source: body.source,
            mode: "drive",
            queriedAt: route.queriedAt,
            ms: ms,
          });
        });
        var left = need.filter(function (job) {
          var hit = roadCache[routeKey(job.fromLl, job.toLl)];
          return !(hit && hit.status === "ok");
        });
        left.forEach(function (job) {
          var route = body.routes.filter(function (item) { return need[+item.id] === job; })[0];
          storeRoad(job.fromLl, job.toLl, { status: "error", error: (route && route.error) || "路径规划 2.0 没有返回这段路" });
        });
        return;
      }
      return roadFallback(need, body.error);
    }).catch(function () {
      return roadFallback(need);
    });
  }

  // 真实地图可退回 JS 路网；模拟地图下退回去只会是假数据，所以直接报错
  function roadFallback(need, message) {
    if (!mockOn()) return requestRoadsByJs(need);
    need.forEach(function (job) {
      storeRoad(job.fromLl, job.toLl, { status: "error", error: message || "路线请求失败，请确认本机服务已启动" });
    });
    return Promise.resolve();
  }

  function requestRoads(jobs) {
    var run = roadChain.then(function () { return requestRoadsNow(jobs); });
    roadChain = run.then(function () {}, function () {});
    return run;
  }

  var comicRoads = new Map();
  var comicRoadChain = Promise.resolve();
  function fetchComicRoads(pairs) {
    pairs.forEach(function (pair) {
      var key = routeKey(pair.fromLl, pair.toLl);
      if (comicRoads.has(key)) return;
      if (key.split(">")[0] === key.split(">")[1]) {
        comicRoads.set(key, { status: "ok", km: 0, minutes: 0, source: "same-point" });
        return;
      }
      comicRoads.set(key, { status: "loading" });
      comicRoadChain = comicRoadChain.then(function () {
        return driveOne(pair.fromLl, pair.toLl, true).then(function (road) {
          comicRoads.set(key, road);
        }, function (err) {
          comicRoads.set(key, { status: "error", error: err.message, source: "js-walking" });
        });
      });
    });
    return comicRoadChain;
  }

  var workspaceApi = createWorkspaceApi({
    ready: function () { return amapScriptReady.then(function () {
      if (!window.AMap) throw new Error("高德 JS API 还没加载");
    }); },
    routeMatrix: function (pairs, options) {
      return options && options.walkOnly ? fetchComicRoads(pairs) : requestRoads(pairs);
    },
    personalMapRequest: function (payload) {
      return fetch(API_BASE + "/amap/personal-map", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, webKeyHeader()),
        body: JSON.stringify(payload),
      }).then(function (res) { return res.json(); });
    },
  });

  function planRoadJobs(blocks) {
    var jobs = [];
    for (var i = 1; i < blocks.length; i++) {
      jobs.push({
        from: pointOfCand(blocks[i - 1].cand),
        to: pointOfCand(blocks[i].cand),
        fromLl: blocks[i - 1].cand.lnglat,
        toLl: blocks[i].cand.lnglat,
      });
    }
    return jobs;
  }

  function planRoadTotals(blocks) {
    var minutes = 0;
    var km = 0;
    var ready = 0;
    var failed = 0;
    var need = Math.max(0, blocks.length - 1);
    for (var i = 1; i < blocks.length; i++) {
      var hit = roadOf(blocks[i - 1].cand.lnglat, blocks[i].cand.lnglat);
      if (hit && hit.status === "ok") {
        ready += 1;
        minutes += hit.minutes;
        km += hit.km;
      } else if (hit && hit.status === "error") failed += 1;
    }
    return { minutes: minutes, km: km, ready: ready, failed: failed, need: need };
  }

  function roadFailureNote() {
    var note = "";
    Object.keys(roadCache).some(function (key) {
      var hit = roadCache[key];
      if (hit && hit.status === "error" && hit.error) { note = hit.error; return true; }
      return false;
    });
    return note;
  }

  function ensurePlanRoads() {
    if (state.tab !== "schedule") return;
    var jobs = planRoadJobs(getPlan().blocks).filter(function (job) {
      return !roadCache[routeKey(job.fromLl, job.toLl)];
    });
    if (!jobs.length) return;
    jobs.forEach(function (job) {
      roadCache[routeKey(job.fromLl, job.toLl)] = { status: "loading" };
    });
    requestRoads(jobs).then(function () {
      if (state.tab !== "schedule") return;
      renderMapOverlay();
      renderTimeline();
      syncTraceChrome();
      if (state.traceOpen) renderTraceDrawer();
      if (!state.routePreview) renderPanel(false);
    });
  }

  function clearRoadCache() {
    roadCache = {};
    state.roadSource = "";
  }

  function deltaPhrase(min) {
    if (min > 0) return "比原方案多 " + min + " 分钟";
    if (min < 0) return "比原方案少 " + Math.abs(min) + " 分钟";
    return "比原方案转场耗时持平";
  }

  function shiftedMiss(block, shiftMin) {
    var start = block.start + shiftMin / 60;
    var dur = Math.max(0.2, block.end - block.start);
    var end = start + dur;
    var sun = sunWindows();
    if (block.slot === "dusk") return !(start >= sun.duskStart - 0.08 && end <= sun.duskEnd + 0.08);
    if (block.slot === "dawn") return end > 8.5;
    return false;
  }

  function previewSwap(sceneId, idx) {
    var sc = getScene(sceneId);
    var cand = sc && sc.candidates[idx];
    if (!sc || !cand) return;
    var token = state.previewToken + 1;
    state.previewToken = token;
    state.routePreview = { sceneId: sceneId, candIdx: idx, name: cand.name, status: "loading" };
    renderPanel(false);
    renderMapOverlay();
    var plan = getPlan();
    var at = -1;
    plan.blocks.forEach(function (b, i) { if (b.scene.id === sceneId) at = i; });
    if (at < 0) {
      state.routePreview = { sceneId: sceneId, candIdx: idx, name: cand.name, status: "error", summary: "这一幕不在当天动线里，没有可重算的转场" };
      renderPanel(false);
      return;
    }
    var block = plan.blocks[at];
    var prev = at > 0 ? plan.blocks[at - 1] : null;
    var next = at < plan.blocks.length - 1 ? plan.blocks[at + 1] : null;
    var jobs = [];
    function add(id, fromCand, toCand) {
      jobs.push({ id: id, from: pointOfCand(fromCand), to: pointOfCand(toCand), fromLl: fromCand.lnglat, toLl: toCand.lnglat });
    }
    if (prev) {
      add("in-old", prev.cand, block.cand);
      add("in-new", prev.cand, cand);
    }
    if (next) {
      add("out-old", block.cand, next.cand);
      add("out-new", cand, next.cand);
    }
    if (!jobs.length) {
      state.routePreview = { sceneId: sceneId, candIdx: idx, name: cand.name, status: "error", summary: "这一幕没有前后转场" };
      renderPanel(false);
      return;
    }
    requestRoads(jobs).then(function () {
      if (token !== state.previewToken) return;
      function take(id) {
        var job = jobs.filter(function (item) { return item.id === id; })[0];
        if (!job) return null;
        var hit = roadOf(job.fromLl, job.toLl);
        if (!hit || hit.status !== "ok") {
          var err = new Error((hit && hit.error) || "高德路网没有返回这段转场");
          err.expose = true;
          throw err;
        }
        return Object.assign({ fromLl: job.fromLl, toLl: job.toLl }, hit);
      }
      var inboundOld = take("in-old");
      var inbound = take("in-new");
      var outboundOld = take("out-old");
      var outbound = take("out-new");
      var oldMin = (inboundOld ? inboundOld.minutes : 0) + (outboundOld ? outboundOld.minutes : 0);
      var newMin = (inbound ? inbound.minutes : 0) + (outbound ? outbound.minutes : 0);
      var delta = newMin - oldMin;
      var inDelta = (inbound ? inbound.minutes : 0) - (inboundOld ? inboundOld.minutes : 0);
      var outDelta = (outbound ? outbound.minutes : 0) - (outboundOld ? outboundOld.minutes : 0);
      var lightSlot = function (item) { return item && (item.slot === "dusk" || item.slot === "dawn"); };
      var missNext = lightSlot(next) ? shiftedMiss(next, inDelta + outDelta) : false;
      var missThis = lightSlot(block) ? shiftedMiss(block, inDelta) : false;
      var summary = deltaPhrase(delta);
      if (lightSlot(next)) summary += missNext ? "，下一幕可能错过光影窗" : "，下一幕光影窗仍可覆盖";
      else if (missThis) summary += "，这一幕可能错过光影窗";
      var source = (inbound || outbound || inboundOld || outboundOld).source;
      state.routePreview = {
        sceneId: sceneId,
        candIdx: idx,
        name: cand.name,
        status: "ready",
        deltaMin: delta,
        missNext: missNext,
        summary: summary,
        note: roadNote(source),
        inbound: inbound,
        outbound: outbound,
      };
      renderPanel(false);
      renderMapOverlay();
    }).catch(function (err) {
      if (token !== state.previewToken) return;
      state.routePreview = {
        sceneId: sceneId,
        candIdx: idx,
        name: cand.name,
        status: "error",
        summary: err.message || "高德路网没有返回",
      };
      renderPanel(false);
      renderMapOverlay();
    });
  }

  function commitPreview() {
    var pv = state.routePreview;
    if (!pv || pv.status !== "ready") return;
    var sc = getScene(pv.sceneId);
    if (!sc) return;
    state.pins[sc.id] = pv.candIdx;
    if (state.isRain) sc.rainCandidate = pv.candIdx;
    else sc.selectedCandidate = pv.candIdx;
    state.routePreview = null;
    state.adopted = false;
    state.personalMap = null;
    solveJointSelection();
    renderAll(false);
    showDecisionToast("已替换为「" + sc.candidates[pv.candIdx].name + "」，转场已按" + netWord() + "重算");
  }

  function cancelPreview() {
    state.previewToken += 1;
    state.routePreview = null;
    renderPanel(false);
    renderMapOverlay();
  }

  function offsetLngLat(origin, bearing, meters) {
    var rad = bearing * Math.PI / 180;
    var dLat = (meters * Math.cos(rad)) / 110574;
    var dLng = (meters * Math.sin(rad)) / (111320 * Math.cos(origin[1] * Math.PI / 180));
    return [origin[0] + dLng, origin[1] + dLat];
  }

  function bearingDeg(from, to) {
    var lat1 = from[1] * Math.PI / 180, lat2 = to[1] * Math.PI / 180;
    var dlng = (to[0] - from[0]) * Math.PI / 180;
    var y = Math.sin(dlng) * Math.cos(lat2);
    var x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dlng);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function weightVector() {
    var w = state.weights;
    var sum = w.fit + w.route + w.rep + w.logistics;
    if (sum <= 0) return { fit: 0.25, route: 0.25, rep: 0.25, logistics: 0.25 };
    return { fit: w.fit / sum, route: w.route / sum, rep: w.rep / sum, logistics: w.logistics / sum };
  }

  function candidateScore(c) {
    var w = weightVector();
    var s = (c && c.scores) || { fit: 0, route: 0, rep: 0, logistics: 0 };
    return Math.round(s.fit * w.fit + s.route * w.route + s.rep * w.rep + s.logistics * w.logistics);
  }

  function eliminationReasons(scene, winner, block) {
    var start = block ? block.start : null;
    return (scene.candidates || []).filter(function (c) { return c !== winner; }).map(function (c) {
      var bits = ["综合 " + candidateScore(c) + "，低于入选 " + candidateScore(winner)];
      if (state.isRain && scene.slot !== "night" && !c.indoor && winner.indoor) bits.push("降雨不留室外");
      if (c.crowdHot && !winner.crowdHot) bits.push("避峰让给低密度点");
      if (start != null && !fitStart(parseOpens(c.openHours || scene.openHours), start, scene.dur || 1).hit) {
        bits.push("营业盖不住 " + fmtHour(start));
      }
      if (c.indoor && !state.isRain && (scene.slot === "dusk" || scene.slot === "dawn")) bits.push("晴天强光影不改室内");
      return { name: c.name, text: bits.join("，") };
    });
  }

  function showDecisionToast(msg) {
    var hint = state.projectMode === "comic"
      ? "调用账本可开溯源"
      : "淘汰原因见候选下方，调用账本可开溯源";
    showToast(msg + "。" + hint);
  }

  var planCache = null;
  var baselineCache = null;

  function invalidatePlan() { planCache = null; baselineCache = null; }

  function slotOf(scene, cand) {
    if (state.isRain && cand.indoor && scene.slot !== "night") return "wide";
    return scene.slot;
  }

  function selectionKey() {
    return state.isRain ? "rainCandidate" : "selectedCandidate";
  }

  // 拍摄日下午：高度角跌破 25° 与 5° 的时刻，即真实日落黄金窗
  function projectCentroid() {
    var pts = [];
    WS.scenes.forEach(function (sc) {
      var c = sc.candidates && sc.candidates[sc.selectedCandidate || 0];
      if (c && c.lnglat) pts.push(c.lnglat);
      else if (sc.targetLnglat) pts.push(sc.targetLnglat);
    });
    if (!pts.length) return MAP.projection.center.slice();
    var lng = 0;
    var lat = 0;
    pts.forEach(function (p) { lng += p[0]; lat += p[1]; });
    return [lng / pts.length, lat / pts.length];
  }

  function sunWindows() {
    if (state._sun && state._sun.date === state.shootDate && state._sun.city === currentCityName()) return state._sun;
    var ll = projectCentroid();
    function fallThrough(target, fallback) {
      var prev = computeSunAt(12, ll).alt;
      for (var h = 12.02; h <= 20; h += 0.02) {
        var alt = computeSunAt(h, ll).alt;
        if (prev > target && alt <= target) return Math.round(h * 100) / 100;
        prev = alt;
      }
      return fallback;
    }
    state._sun = {
      date: state.shootDate,
      city: currentCityName(),
      duskStart: fallThrough(25, 15.9),
      duskEnd: fallThrough(5, 17.35),
    };
    return state._sun;
  }

  function schedulePool() {
    var pool = [];
    var skipped = [];
    WS.scenes.forEach(function (scene) {
      if (!isSchedulableScene(scene)) { skipped.push(scene); return; }
      var cand = activeCandidate(scene);
      if (!cand || !cand.lnglat) { skipped.push(scene); return; }
      pool.push({ scene: scene, cand: cand, slot: slotOf(scene, cand), dur: scene.dur || 1 });
    });
    return { pool: pool, skipped: skipped };
  }

  function scheduleEnv() {
    return {
      sun: sunWindows(),
      peakStart: WS.project.peakStart || 10,
      peakEnd: WS.project.peakEnd || 17,
      planLeg: planLeg,
      candidateScore: candidateScore,
      isRain: state.isRain,
      indoorLegMinutes: indoorLegMinutes,
    };
  }

  // 候选已定后，在时间段桶内枚举拍摄顺序取最优；晚开门的点让给早开门的，热门黄昏点让给非热门点。
  function assembleSchedule() {
    var packed = schedulePool();
    var best = solveOrders(packed.pool, scheduleEnv());
    best.plan.skipped = packed.skipped;
    best.plan.orderTried = best.tried;
    state.shotOrder = best.shotOrder;
    return best.plan;
  }

  // 每幕 K 个候选全组合。6 幕 × 3 候选 = 729，手动钉住的场次不参与重选。
  function solveJointSelection() {
    sweepCrowd();
    var scenes = [];
    WS.scenes.forEach(function (sc) {
      if (isSchedulableScene(sc)) scenes.push(sc);
    });
    var key = selectionKey();
    if (!scenes.length) {
      state.lastSolveMs = 0;
      state.solveCombos = 0;
      invalidatePlan();
      return;
    }
    var bestScore = -1e15;
    var bestIdx = scenes.map(function (sc) { return sc[key] || 0; });
    var combos = 0;
    var orderTried = 0;
    var env = scheduleEnv();
    var t0 = (window.performance && performance.now) ? performance.now() : Date.now();
    function rec(i) {
      if (i === scenes.length) {
        combos += 1;
        var packed = schedulePool();
        var solved = solveOrders(packed.pool, env);
        orderTried += solved.tried;
        var score = solved.score;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = scenes.map(function (s) { return s[key]; });
        }
        return;
      }
      var scene = scenes[i];
      var pinned = state.pins[scene.id];
      var choices = scene.candidates.map(function (_, n) { return n; }).filter(function (n) {
        return !scene.candidates[n].comicOnly;
      });
      if (!choices.length) choices = [scene.selectedCandidate || 0];
      if (pinned != null && scene.candidates[pinned] && !scene.candidates[pinned].comicOnly) choices = [pinned];
      for (var c = 0; c < choices.length; c++) {
        scene[key] = choices[c];
        rec(i + 1);
      }
    }
    rec(0);
    scenes.forEach(function (sc, i) { sc[key] = bestIdx[i]; });
    invalidatePlan();
    state.solveCombos = combos;
    state.solveOrders = orderTried;
    var t1 = (window.performance && performance.now) ? performance.now() : Date.now();
    state.lastSolveMs = Math.max(1, Math.round(t1 - t0));
  }

  function getPlan() {
    if (!planCache) planCache = assembleSchedule();
    return planCache;
  }

  function blockOf(id) {
    var blocks = getPlan().blocks;
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i].scene.id === id) return blocks[i];
    }
    return null;
  }

  function greedyCandidate(scene) {
    var best = scene.candidates[0];
    var bestFit = -1;
    scene.candidates.forEach(function (c) {
      if (c.comicOnly) return;
      var fit = c.scores ? c.scores.fit : 0;
      if (fit > bestFit) { bestFit = fit; best = c; }
    });
    return best;
  }

  var SLOT_WINDOW = { dawn: [5.75, 8.2], wide: [8.0, 17.2], dusk: [16.7, 18.8], night: [18.4, 22.2] };

  function intersectWindows(opens, win) {
    var out = [];
    opens.forEach(function (seg) {
      var a = Math.max(seg[0], win[0]);
      var b = Math.min(seg[1], win[1]);
      if (b - a > 0.2) out.push([a, b]);
    });
    return out;
  }

  function placeOnDay(fromLl, toLl, cursor, opens, dur, winStart) {
    var travel = null;
    var arrive = winStart;
    if (fromLl) {
      travel = planLeg(fromLl, toLl, cursor, Math.max(winStart, cursor));
      arrive = Math.max(winStart, travel.arrive);
    }
    var fit = fitStart(opens, arrive, dur);
    if (!fit.hit) return null;
    if (fromLl && fit.start - travel.mins / 60 > cursor + 0.3) {
      travel = planLeg(fromLl, toLl, cursor, fit.start);
    }
    return { start: fit.start, end: fit.start + dur, travel: travel, hit: true };
  }

  function getBaseline() {
    if (baselineCache) return baselineCache;
    var sun = sunWindows();
    var wins = {
      dawn: SLOT_WINDOW.dawn,
      wide: SLOT_WINDOW.wide,
      dusk: [sun.duskStart, sun.duskEnd],
      night: SLOT_WINDOW.night,
    };
    var day = 0;
    var cursor = 5.5;
    var prev = null;
    var km = 0;
    var transit = 0;
    var points = [];
    WS.scenes.forEach(function (sc) {
      if (!isSchedulableScene(sc)) return;
      var cand = greedyCandidate(sc);
      if (!cand || !cand.lnglat) return;
      var win = wins[sc.slot] || wins.wide;
      var opens = intersectWindows(parseOpens(cand.openHours || sc.openHours), win);
      if (!opens.length) opens = [win];
      var placed = placeOnDay(prev && prev.lnglat, cand.lnglat, cursor, opens, sc.dur || 1, win[0]);
      if (!placed) {
        day += 1;
        cursor = 5.5;
        placed = placeOnDay(prev && prev.lnglat, cand.lnglat, cursor, opens, sc.dur || 1, win[0]);
      }
      if (!placed) placed = { start: win[0], end: win[0] + (sc.dur || 1), travel: null };
      if (!points.length) day = 1;
      if (placed.travel) {
        km += placed.travel.km;
        transit += placed.travel.mins;
      }
      points.push({ scene: sc, cand: cand });
      cursor = placed.end;
      prev = cand;
    });
    baselineCache = { km: km, transit: transit, days: points.length ? day : 0, points: points };
    return baselineCache;
  }

  // 高德 POI 通常带多张图：候选里最多保留 5 张，可在节点上切换，选最像剧里取景的那张
  function selectedPhoto(cand) {
    if (!cand) return "";
    var list = cand.photos && cand.photos.length ? cand.photos : (cand.photo ? [cand.photo] : []);
    if (!list.length) return "";
    var idx = state.photoPick[candidateKey(cand)] || 0;
    return list[idx % list.length];
  }

  function photoStyle(scene, cand) {
    var src = selectedPhoto(cand) || (scene && scene.photo) || (scene && state.captured3dViews[scene.id]) || "";
    if (!src) return "background-image:none;background-color:#e8eef8";
    return "background-image:url('" + esc(src) + "');background-position:" + esc((cand && cand.photoPos) || "center");
  }

  function candLngLat(scene, cand) {
    cand = cand || activeCandidate(scene);
    if (cand && cand.lnglat) return cand.lnglat;
    if (scene && scene.targetLnglat) return scene.targetLnglat;
    if (MAP.spots && scene && MAP.spots[scene.id]) return MAP.spots[scene.id];
    return projectCentroid();
  }

  function cameraAzimuth(scene, cand) {
    cand = cand || activeCandidate(scene);
    var from = candLngLat(scene, cand);
    var target = (cand && cand.target) || scene.targetLnglat;
    if (from && target) return Math.round(bearingDeg(from, target));
    return 180;
  }

  function sceneClock(scene) {
    if (state.tab === "assets" || state.projectMode === "comic") return scene.storyTime || scene.time;
    var block = blockOf(scene.id);
    return block ? fmtHour(block.start) : (scene.storyTime || scene.time);
  }

  function curveControl(a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1];
    var len = Math.hypot(dx, dy) || 1;
    var bend = Math.min(46, len * 0.18);
    return [(a[0] + b[0]) / 2 + (-dy / len) * bend, (a[1] + b[1]) / 2 + (dx / len) * bend];
  }

  function curveD(a, b) {
    var c = curveControl(a, b);
    return "M " + f1(a[0]) + " " + f1(a[1]) + " Q " + f1(c[0]) + " " + f1(c[1]) + " " + f1(b[0]) + " " + f1(b[1]);
  }

  function curveMid(a, b) {
    var c = curveControl(a, b);
    return [0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1]];
  }

  function unproject(px, py) {
    if (amapMap) {
      var ll = amapMap.containerToLngLat(new AMap.Pixel(px, py));
      return [ll.getLng(), ll.getLat()];
    }
    var n = tile * Math.pow(2, proj.zoom);
    var wx = origin[0] + (px - proj.anchor[0]) / proj.scale;
    var wy = origin[1] + (py - proj.anchor[1]) / proj.scale;
    var lng = (wx / n) * 360 - 180;
    var lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * wy) / n))) * 180) / Math.PI;
    return [lng, lat];
  }

  function clientToCanvas(e) {
    var canvas = document.getElementById("mapCanvas");
    var rect = canvas.getBoundingClientRect();
    if (amapMap) return [e.clientX - rect.left, e.clientY - rect.top];
    return [
      ((e.clientX - rect.left) / rect.width) * proj.view[0],
      ((e.clientY - rect.top) / rect.height) * proj.view[1],
    ];
  }

  function rectAreaKm2(r) {
    var mid = ((r.north + r.south) / 2) * Math.PI / 180;
    var w = Math.abs(r.east - r.west) * 111.32 * Math.cos(mid);
    var h = Math.abs(r.north - r.south) * 110.57;
    return Math.abs(w * h);
  }

  function rectHits(r) {
    var west = Math.min(r.west, r.east), east = Math.max(r.west, r.east);
    var south = Math.min(r.south, r.north), north = Math.max(r.south, r.north);
    var n = 0;
    WS.scenes.forEach(function (sc) {
      sc.candidates.forEach(function (c) {
        if (!c.lnglat) return;
        if (c.lnglat[0] >= west && c.lnglat[0] <= east && c.lnglat[1] >= south && c.lnglat[1] <= north) n += 1;
      });
    });
    return n;
  }

  function routeTitle(block) {
    var light = block.cand.indoor && state.isRain ? "室内备选" : block.scene.light;
    return "第 " + block.scene.scriptNo + " 幕 · " + fmtHour(block.start) + " " + light;
  }

  /* ------------------------------------------------------------ 太阳位置：NOAA 近似（Julian century），上海时区，含大气折射 */
  function shootYmd() {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(state.shootDate || "");
    if (!m) return { y: 2026, m: 9, d: 23 };
    return { y: +m[1], m: +m[2], d: +m[3] };
  }

  function computeSunAt(hour, lnglat) {
    var ll = lnglat && lnglat.length === 2 ? lnglat : [121.49, 31.24];
    var ymd = shootYmd();
    var rad = Math.PI / 180;
    var deg = 180 / Math.PI;
    function julianDay(year, month, day) {
      if (month <= 2) { year -= 1; month += 12; }
      var A = Math.floor(year / 100);
      var B = 2 - A + Math.floor(A / 4);
      return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;
    }
    function wrap360(x) { return ((x % 360) + 360) % 360; }
    var total = julianDay(ymd.y, ymd.m, ymd.d) + hour / 24 - SOLAR_TZ / 24;
    var t = (total - 2451545) / 36525;
    var L0 = wrap360(280.46646 + t * (36000.76983 + t * 0.0003032));
    var M = 357.52911 + t * (35999.05029 - 0.0001537 * t);
    var e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    var Mr = M * rad;
    var C = Math.sin(Mr) * (1.914602 - t * (0.004817 + 0.000014 * t))
      + Math.sin(2 * Mr) * (0.019993 - 0.000101 * t)
      + Math.sin(3 * Mr) * 0.000289;
    var omega = 125.04 - 1934.136 * t;
    var lambda = (L0 + C - 0.00569 - 0.00478 * Math.sin(omega * rad)) * rad;
    var seconds = 21.448 - t * (46.8150 + t * (0.00059 - t * 0.001813));
    var obl = (23 + (26 + seconds / 60) / 60 + 0.00256 * Math.cos(omega * rad)) * rad;
    var decl = Math.asin(Math.sin(obl) * Math.sin(lambda));
    var ytan = Math.tan(obl / 2);
    ytan *= ytan;
    var l0 = L0 * rad;
    var eqtime = deg * (
      ytan * Math.sin(2 * l0) - 2 * e * Math.sin(Mr) + 4 * e * ytan * Math.sin(Mr) * Math.cos(2 * l0)
      - 0.5 * ytan * ytan * Math.sin(4 * l0) - 1.25 * e * e * Math.sin(2 * Mr)
    ) * 4;
    var tst = hour * 60 + eqtime + 4 * ll[0] - 60 * SOLAR_TZ;
    while (tst > 1440) tst -= 1440;
    while (tst < 0) tst += 1440;
    var ha = tst / 4 - 180;
    if (ha < -180) ha += 360;
    var latR = ll[1] * rad;
    var haR = ha * rad;
    var cosZen = Math.sin(latR) * Math.sin(decl) + Math.cos(latR) * Math.cos(decl) * Math.cos(haR);
    cosZen = Math.max(-1, Math.min(1, cosZen));
    var elev = 90 - Math.acos(cosZen) * deg;
    function refraction(el) {
      if (el > 85) return 0;
      var te = Math.tan(el * rad);
      var corr;
      if (el > 5) corr = 58.1 / te - 0.07 / (te * te * te) + 0.000086 / Math.pow(te, 5);
      else if (el > -0.575) corr = 1735 + el * (-518.2 + el * (103.4 + el * (-12.79 + el * 0.711)));
      else corr = -20.774 / te;
      return corr / 3600;
    }
    var alt = elev + refraction(elev);
    var az = (Math.atan2(Math.sin(haR), Math.cos(haR) * Math.sin(latR) - Math.tan(decl) * Math.cos(latR)) * deg + 180) % 360;
    if (az < 0) az += 360;
    var phase = "夜景人工光";
    if (alt < -6) phase = "夜景人工光";
    else if (alt < 0) phase = hour < 12 ? "拂晓蓝调" : "蓝调时刻";
    else if (alt < 5) phase = "低角度日光";
    else if (alt <= 25 && (hour < 9.5 || hour > 15)) phase = hour < 12 ? "清晨黄金光影窗" : "黄昏黄金光影窗";
    else phase = "日间自然光";
    return { az: az, alt: alt, phase: phase };
  }

  function classifyLight(delta, alt) {
    if (alt < -6) return { badge: "夜景", kind: "夜景人工光", inWindow: false, rank: "night" };
    if (alt < 0) return { badge: "蓝调", kind: "蓝调时刻（高度角 " + alt.toFixed(1) + "°）", inWindow: true, rank: "blue" };
    if (delta <= 45 && alt >= 5 && alt <= 25) return { badge: "逆光", kind: "逆光剪影黄金窗", inWindow: true, rank: "back" };
    if (delta >= 60 && delta <= 120 && alt >= 10 && alt <= 45) return { badge: "侧光", kind: "侧光立体质感窗", inWindow: true, rank: "side" };
    if (delta >= 135 && alt >= 10 && alt <= 50) return { badge: "顺光", kind: "顺光明亮窗", inWindow: true, rank: "front" };
    if (delta <= 45) return { badge: "逆光未入窗", kind: "逆光方向，高度角 " + alt.toFixed(1) + "° 不在 5°–25°", inWindow: false, rank: "back-off" };
    if (delta >= 60 && delta <= 120) return { badge: "侧光未入窗", kind: "侧光方向，高度角 " + alt.toFixed(1) + "° 不在 10°–45°", inWindow: false, rank: "side-off" };
    if (delta >= 135) return { badge: "顺光未入窗", kind: "顺光方向，高度角 " + alt.toFixed(1) + "° 不在 10°–50°", inWindow: false, rank: "front-off" };
    return { badge: "斜侧光", kind: "夹角 " + delta + "° 未落入顺/侧/逆光窗", inWindow: false, rank: "off" };
  }

  function computeLightRelation(camAz, sun, indoor) {
    var diff = Math.abs(camAz - sun.az) % 360;
    var delta = Math.round(diff > 180 ? 360 - diff : diff);
    if (state.isRain && indoor) {
      return { delta: delta, badge: "降雨室内", desc: "预测降雨 · 已切到室内备选，室外光影窗暂停", inWindow: false, rank: "rain" };
    }
    var cls = classifyLight(delta, sun.alt);
    return {
      delta: delta,
      badge: cls.badge,
      rank: cls.rank,
      inWindow: cls.inWindow,
      desc: "机位 " + camAz + "° · 太阳 " + Math.round(sun.az) + "° · 高度角 " + sun.alt.toFixed(1) + "° · Δθ " + delta + "° " + cls.kind,
    };
  }

  function cameraScore(scene, rel) {
    var slot = scene.slot;
    if (rel.rank === "night" || rel.rank === "blue") return 10;
    if (slot === "dawn" || slot === "dusk") {
      if (rel.rank === "back") return 1000 - rel.delta;
      if (rel.rank === "back-off") return 500 - rel.delta;
      return 100 - rel.delta;
    }
    if (slot === "wide") {
      if (rel.rank === "side") return 1000 - Math.abs(rel.delta - 90);
      if (rel.rank === "side-off") return 500 - Math.abs(rel.delta - 90);
      return 80 - Math.abs(rel.delta - 90);
    }
    return 10;
  }

  function cameraTopology(scene, hour, candOverride) {
    var candNow = candOverride || activeCandidate(scene);
    var comic = state.projectMode === "comic";
    if (comic && (!candNow || candNow.indoor)) return [];
    var target = comic ? comicTarget(scene, candNow) : (candNow && candNow.targetLnglat) || (scene && scene.targetLnglat);
    if (!target) return [];
    var sun = computeSunAt(hour, target);
    var activeLl = candLngLat(scene, candNow);
    var real = (candNow && candNow.comicOnly) ? [] : ((comic && candNow.openCameras) ||
      (!comic || candNow === scene.candidates[0] ? scene.openCameras : []) || []).filter(function (cam) { return cam && cam.lnglat; });
    var fallback = !real.length;
    var specSource = (candNow && candNow.cameraSpecs) || ((!comic || candNow === scene.candidates[0]) && WS.cameraSpecs && WS.cameraSpecs[scene.id]) || (comic ? [] : [
      { name: "东侧机位", bearing: 80, meters: 140 },
      { name: "北侧机位", bearing: 350, meters: 150 },
      { name: "西侧机位", bearing: 250, meters: 130 },
    ]);
    var specs = real.length
      ? real.map(function (cam) {
        return { name: cam.name, ll: cam.lnglat, poiId: cam.poiId || "", fallback: false };
      })
      : specSource.slice(0, 3).map(function (spec) {
        return {
          name: spec.name,
          ll: offsetLngLat(target, spec.bearing, spec.meters),
          poiId: "",
          fallback: true,
        };
      });
    var list = specs.map(function (spec) {
      var az = Math.round(bearingDeg(spec.ll, target));
      var rel = computeLightRelation(az, sun, false);
      return {
        name: spec.name,
        ll: spec.ll,
        poiId: spec.poiId || "",
        az: az,
        rel: rel,
        score: cameraScore(scene, rel),
        dist: distKm(spec.ll, activeLl),
        fallback: !!spec.fallback,
      };
    });
    var best = 0;
    var authored = !!(candNow && candNow.cameraSpecs);
    list.forEach(function (cam, i) {
      if (cam.score > list[best].score) best = i;
      else if (!authored && cam.score === list[best].score && cam.dist < list[best].dist) best = i;
    });
    if (list[best]) list[best].preferred = true;
    list.fallback = fallback;
    return list;
  }

  function preferredShot(scene, hour, cand) {
    cand = cand || activeCandidate(scene);
    var cams = cameraTopology(scene, hour, cand);
    var best = null;
    cams.forEach(function (cam) { if (cam.preferred) best = cam; });
    if (state.projectMode === "comic" && scene) {
      var requested = (ensureMaster(scene).spatial || {}).cameraChoice;
      cams.forEach(function (cam) { if (cameraChoiceKey(cand, cam) === requested) best = cam; });
    }
    if (best) return { az: best.az, ll: best.ll, rel: best.rel, name: best.name, poiId: best.poiId, fallback: best.fallback };
    var az = cameraAzimuth(scene, cand);
    var origin = candLngLat(scene, cand);
    var sun = computeSunAt(hour, (scene && scene.targetLnglat) || origin);
    return {
      az: az,
      ll: origin,
      name: "",
      fallback: true,
      rel: computeLightRelation(az, sun, !!(cand && cand.indoor)),
    };
  }

  function cameraPickHtml(scene, hour) {
    var cams = cameraTopology(scene, hour);
    var best = null;
    cams.forEach(function (cam) { if (cam.preferred) best = cam; });
    if (!best) return "";
    var dark = cams.every(function (cam) { return cam.rel.rank === "night" || cam.rel.rank === "blue"; });
    return "系统优选 <b>" + esc(best.name) + "</b> · 朝向 " + best.az + "° · Δθ " + best.rel.delta + "° · " + esc(best.rel.badge) +
      (cams.fallback ? " · 无周边开阔 POI，已回退方位估算" : "") +
      (dark ? " · 日落后不比顺逆光，优选距当前候选最近的开阔机位" : "") +
      " · <b>未做楼宇通视</b>（高楼区需现场核验遮挡）";
  }

  function cameraRowsHtml(scene, hour) {
    return cameraTopology(scene, hour).map(function (cam) {
      return '<div class="cam-row' + (cam.preferred ? " is-best" : "") + '">' +
        (cam.preferred ? "系统优选 · " : "") + esc(cam.name) + " · 朝向 " + cam.az + "° · Δθ " + cam.rel.delta + "° · " + esc(cam.rel.badge) +
        (cam.fallback ? " · 方位估算" : "") +
        "</div>";
    }).join("");
  }

  /* ------------------------------------------------------------ 派生指标 */
  function getScene(id) {
    for (var i = 0; i < WS.scenes.length; i++) {
      if (WS.scenes[i].id === id) return WS.scenes[i];
    }
    return WS.scenes[0];
  }

  function activeCandidate(scene) {
    if (!scene || !scene.candidates || !scene.candidates.length) return null;
    if (state.projectMode === "comic") return scene.candidates[scene.comicCandidate] || scene.candidates[0];
    var idx = state.isRain ? scene.rainCandidate : scene.selectedCandidate;
    return scene.candidates[idx] || scene.candidates[0];
  }

  function comicPickIndex(scene) {
    if (state.projectMode === "comic") return scene.comicCandidate || 0;
    return state.isRain ? scene.rainCandidate : scene.selectedCandidate;
  }

  function sceneLogistics(scene, cand) {
    cand = cand || activeCandidate(scene);
    return (cand && cand.logistics) || scene.logistics || { grade: "—", parking: "—", food: "—", toilet: "—", capacity: "—" };
  }

  function outdoorAnchor(scene) {
    var sunny = scene.candidates[scene.selectedCandidate] || scene.candidates[0];
    if (sunny && !sunny.indoor && sunny.lnglat) return sunny;
    for (var i = 0; i < scene.candidates.length; i++) {
      if (!scene.candidates[i].indoor && scene.candidates[i].lnglat) return scene.candidates[i];
    }
    return sunny;
  }

  function indoorLegMinutes(scene, cand) {
    if (!cand || !cand.indoor || !cand.lnglat) return null;
    var out = outdoorAnchor(scene);
    if (!out || out.indoor || !out.lnglat || out === cand) return null;
    return transitMinKm(roadKm(out.lnglat, cand.lnglat));
  }

  function capClass(capacity) {
    var g = String(capacity || "");
    if (g.charAt(0) === "A") return "map-cap";
    if (g.charAt(0) === "B") return "map-cap map-cap--mid";
    return "map-cap map-cap--low";
  }

  function computeTotalKm() {
    return getPlan().km;
  }

  function computeTotalTransitMin() {
    return getPlan().transit;
  }

  function currentCityName() {
    var list = state.cities.filter(function (name) { return !!name; });
    if (list.length === 1) return list[0];
    if (list.length > 1 && list.length <= 3) return list.join("、");
    if (list.length > 3) return list.slice(0, 3).join("、") + "等" + list.length + "城";
    if (state.province) return state.province + " · 不限";
    return "不限";
  }

  /* ------------------------------------------------------------ Toast */
  var toastTimer = null;
  var rainShiftTimer = null;
  function showToast(msg) {
    var el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("is-show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove("is-show");
    }, 2300);
  }

  function snapshotShotBoard() {
    var plan = getPlan();
    var byId = {};
    plan.blocks.forEach(function (b) {
      byId[b.scene.id] = {
        name: b.cand.name,
        indoor: !!b.cand.indoor,
        start: b.start,
        shootNo: b.shootNo,
      };
    });
    return {
      days: plan.days,
      km: plan.km,
      transit: plan.transit,
      order: plan.blocks.map(function (b) { return b.scene.scriptNo; }).join("→"),
      byId: byId,
    };
  }

  function buildRainShift(before, after, turningOn) {
    var rows = [];
    WS.scenes.forEach(function (sc) {
      var a = before.byId[sc.id];
      var b = after.byId[sc.id];
      if (!a && !b) return;
      if (!a && b) {
        rows.push({ no: sc.scriptNo, text: "新入排 · " + b.name + " · " + fmtHour(b.start) });
        return;
      }
      if (a && !b) {
        rows.push({ no: sc.scriptNo, text: a.name + " · 退出当天动线" });
        return;
      }
      var bits = [];
      if (a.name !== b.name) bits.push(a.name + " → " + b.name);
      if (!!a.indoor !== !!b.indoor) bits.push(b.indoor ? "改室内备选" : "回到外景");
      if (Math.abs(a.start - b.start) >= 0.08) bits.push(fmtHour(a.start) + " → " + fmtHour(b.start));
      if (bits.length) rows.push({ no: sc.scriptNo, text: bits.join(" · ") });
    });
    return {
      on: turningOn,
      title: turningOn ? "雨天预案已切入室内备选" : "已退出雨天预案",
      rows: rows.slice(0, 6),
      foot: "排期 " + before.order + " → " + after.order +
        " · " + before.days + " 天→" + after.days + " 天 · 转场 " +
        Math.round(before.transit) + "′→" + Math.round(after.transit) + "′",
    };
  }

  function hideRainShift() {
    state.rainShift = null;
    clearTimeout(rainShiftTimer);
    var el = document.getElementById("rainShift");
    if (el) el.hidden = true;
  }

  function renderRainShift() {
    var el = document.getElementById("rainShift");
    if (!el) return;
    var pack = state.rainShift;
    if (!pack) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    var title = document.getElementById("rainShiftTitle");
    var list = document.getElementById("rainShiftList");
    var foot = document.getElementById("rainShiftFoot");
    if (title) title.textContent = pack.title;
    if (foot) foot.textContent = pack.foot;
    if (list) {
      list.innerHTML = pack.rows.length
        ? pack.rows.map(function (r) {
          return "<li><em>原" + r.no + "</em><span>" + esc(r.text) + "</span></li>";
        }).join("")
        : "<li><em>—</em><span>点位组合未变，仅刷新路网与甘特图</span></li>";
    }
  }

  function pulseMapScores() {
    state.weightPulseToken += 1;
    var token = state.weightPulseToken;
    document.querySelectorAll("#mapSpotLayer .map-spot").forEach(function (el) {
      var sc = getScene(el.getAttribute("data-spot-id"));
      var cand = activeCandidate(sc);
      var score = candidateScore(cand);
      var chip = el.querySelector(".map-cap--score");
      if (chip) {
        chip.textContent = score + " 分";
        chip.classList.remove("is-tick");
        void chip.offsetWidth;
        chip.classList.add("is-tick");
      } else {
        var badges = el.querySelector(".map-spot-badges");
        if (badges) {
          var span = document.createElement("span");
          span.className = "map-cap map-cap--score is-tick";
          span.textContent = score + " 分";
          badges.insertBefore(span, badges.firstChild);
        }
      }
      el.classList.remove("is-score-pulse");
      void el.offsetWidth;
      el.classList.add("is-score-pulse");
    });
    setTimeout(function () {
      if (token !== state.weightPulseToken) return;
      document.querySelectorAll("#mapSpotLayer .map-spot.is-score-pulse").forEach(function (el) {
        el.classList.remove("is-score-pulse");
      });
    }, 560);
  }

  function liveResortCandidates(host) {
    var list = host.querySelector(".cand-list");
    if (!list) return;
    list.classList.add("is-live-sorting");
    var items = Array.prototype.slice.call(list.querySelectorAll(".cand-item"));
    items.forEach(function (el) {
      var sc = getScene(el.getAttribute("data-cand-scene"));
      var c = sc.candidates[+el.getAttribute("data-cand-idx")];
      var scoreEl = el.querySelector(".cand-score");
      var next = candidateScore(c) + "分";
      if (scoreEl && scoreEl.textContent !== next) {
        scoreEl.textContent = next;
        scoreEl.classList.remove("is-tick");
        void scoreEl.offsetWidth;
        scoreEl.classList.add("is-tick");
      }
    });
    items.sort(function (a, b) {
      var sa = getScene(a.getAttribute("data-cand-scene"));
      var sb = getScene(b.getAttribute("data-cand-scene"));
      var ca = sa.candidates[+a.getAttribute("data-cand-idx")];
      var cb = sb.candidates[+b.getAttribute("data-cand-idx")];
      return candidateScore(cb) - candidateScore(ca);
    });
    items.forEach(function (el, idx) {
      el.classList.remove("is-score-pulse");
      void el.offsetWidth;
      el.classList.add("is-score-pulse");
      el.style.order = String(idx);
      list.appendChild(el);
    });
    pulseMapScores();
  }

  /* ------------------------------------------------------------ 地图渲染与相机（按三种工作态自适应居中） */
  var TOPBAR_RESERVE = 64; // 顶部全局导航栏占用高度（与 CSS --content-top 对应，不含间距）
  function centerMap(animate) {
    var vp = document.getElementById("mapViewport");
    var canvas = document.getElementById("mapCanvas");
    vp.classList.toggle("is-picking", currentLayout() === "map-pick");
    if (amapMap) {
      amapFrame(animate);
      syncAmapOverlays();
      return;
    }
    var vw = vp.clientWidth;
    var vh = vp.clientHeight;
    var mobile = vw <= 820;
    var layout = currentLayout();

    var leftReserve = 0;
    var bottomReserve = 28;
    var topReserve = mobile ? 68 : TOPBAR_RESERVE;
    if (!mobile) {
      if (layout === "narrow") {
        leftReserve = 390;
        bottomReserve = 168;
      } else if (layout === "medium") {
        leftReserve = Math.min(450, Math.max(330, vw - 440));
        bottomReserve = 28;
      } else {
        leftReserve = 24;
        bottomReserve = 28;
      }
    }

    var usableW = Math.max(320, vw - leftReserve);
    var usableH = Math.max(260, vh - topReserve - bottomReserve);
    var refH = 620;
    var scale = Math.min(usableW / 760, usableH / refH);
    if (!mobile && (layout === "center" || layout === "map-pick" || layout === "canvas-map")) {
      scale = Math.max(scale, (vw + 80) / 1075);
    }
    scale = Math.max(0.68, Math.min(1.42, scale));

    state.zoom = scale;
    var targetX = leftReserve + usableW * 0.5;
    var targetY = topReserve + usableH * 0.46;
    var anchorX = (layout === "center" || layout === "map-pick" || layout === "canvas-map") ? 445 : 468;
    var anchorY = 405;
    state.panX = targetX - anchorX * scale;
    state.panY = targetY - anchorY * scale;

    canvas.style.transition = animate ? "transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)" : "none";
    applyCanvasTransform();
  }

  function zoomBy(factor) {
    if (amapMap) {
      if (factor > 1) amapMap.zoomIn(); else amapMap.zoomOut();
      return;
    }
    var vp = document.getElementById("mapViewport");
    var canvas = document.getElementById("mapCanvas");
    var nextZoom = Math.max(0.62, Math.min(2.1, state.zoom * factor));
    var layout = currentLayout();
    var leftReserve = vp.clientWidth <= 820 ? 0 : (layout === "narrow" ? 390 : layout === "medium" ? 450 : 24);
    var topReserve = vp.clientWidth <= 820 ? 68 : TOPBAR_RESERVE;
    var mx = leftReserve + (vp.clientWidth - leftReserve) * 0.5;
    var my = topReserve + (vp.clientHeight - topReserve) * (layout === "bottom" ? 0.32 : 0.46);
    state.panX = mx - ((mx - state.panX) / state.zoom) * nextZoom;
    state.panY = my - ((my - state.panY) / state.zoom) * nextZoom;
    state.zoom = nextZoom;
    canvas.style.transition = "transform 0.22s ease";
    applyCanvasTransform();
  }

  function applyCanvasTransform() {
    var canvas = document.getElementById("mapCanvas");
    canvas.style.transform =
      "translate(" + f1(state.panX) + "px, " + f1(state.panY) + "px) scale(" + state.zoom.toFixed(3) + ")";
  }

  /* ------------------------------------------------------------ 高德 JS API 2.1+ 3D 地图
     叠加层（SVG 路线、机位扇区、圆形锚点、框选矩形）仍在 #mapCanvas 内，
     但改用 lngLatToContainer 得到的容器像素；地图移动 / 缩放 / 倾斜 / 旋转时同步重投影。
     加载失败（离线、Key 域名未放行）时保持原静态底图，不影响排期功能。 */
  var AMAP_PITCH_3D = 50;
  var amapSyncQueued = false;

  function amapCfg() { return window.LENSPIN_AMAP || {}; }

  function setAmapBadge(kind, text) {
    var el = document.getElementById("amapBadge");
    if (!el) return;
    el.hidden = true;
    el.className = "amap-badge is-" + kind;
    el.textContent = text;
  }

  function viewSize() {
    var canvas = document.getElementById("mapCanvas");
    if (canvas && (amapMap || !(MAP.basemap && MAP.basemap.src))) return [canvas.clientWidth || 1, canvas.clientHeight || 1];
    return [proj.view[0], proj.view[1]];
  }

  function syncAmapOverlays() {
    if (!amapMap || amapSyncQueued) return;
    amapSyncQueued = true;
    requestAnimationFrame(function () {
      amapSyncQueued = false;
      if (!amapMap) return;
      document.querySelectorAll("#mapSpotLayer .map-spot").forEach(function (el) {
        var sc = getScene(el.getAttribute("data-spot-id"));
        var p = project(candLngLat(sc));
        el.style.left = f1(p[0]) + "px";
        el.style.top = f1(p[1]) + "px";
      });
      renderMapOverlay();
    });
  }

  // 按当前工作态预留的面板 / 时间线区域，把全部候选点框进剩余可视区
  function applyCamView(immediately) {
    if (!amapMap || !state.camView || !state.camView.ll || !state.camView.target) return;
    var cam = state.camView;
    var focus = [
      cam.ll[0] * 0.62 + cam.target[0] * 0.38,
      cam.ll[1] * 0.62 + cam.target[1] * 0.38,
    ];
    amapMap.setZoomAndCenter(17.3, focus, immediately);
    amapMap.setPitch(66, immediately);
    amapMap.setRotation((360 - cam.az) % 360, immediately);
  }

  function amapFrame(animate) {
    if (!amapMap) return;
    if (state.camView) {
      applyCamView(!animate);
      syncAmapOverlays();
      return;
    }
    var vp = document.getElementById("mapViewport");
    var vw = vp.clientWidth;
    var vh = vp.clientHeight;
    var mobile = vw <= 820;
    var layout = currentLayout();
    var left = 0;
    var bottom = 28;
    var top = mobile ? 68 : TOPBAR_RESERVE;
    if (!mobile) {
      if (layout === "narrow") { left = 390; bottom = 168; }
      else if (layout === "medium") { left = Math.min(450, Math.max(330, vw - 440)); }
      else { left = 24; }
    }
    // 模拟地图是平面的，按平面取景，并给点位卡片和时间线留出上下空间
    var flat = mockOn();
    if (flat && !mobile) { top += 80; bottom = Math.max(bottom, 210); }
    var minLng = 999, maxLng = -999, minLat = 999, maxLat = -999;
    WS.scenes.forEach(function (sc) {
      if (state.projectMode === "comic") {
        var picked = activeCandidate(sc);
        if (picked && picked.lnglat) {
          minLng = Math.min(minLng, picked.lnglat[0]); maxLng = Math.max(maxLng, picked.lnglat[0]);
          minLat = Math.min(minLat, picked.lnglat[1]); maxLat = Math.max(maxLat, picked.lnglat[1]);
        }
        return;
      }
      sc.candidates.forEach(function (c) {
        if (!c.lnglat || c.comicOnly) return;
        minLng = Math.min(minLng, c.lnglat[0]); maxLng = Math.max(maxLng, c.lnglat[0]);
        minLat = Math.min(minLat, c.lnglat[1]); maxLat = Math.max(maxLat, c.lnglat[1]);
      });
    });
    var lng0 = (minLng + maxLng) / 2;
    var lat0 = (minLat + maxLat) / 2;
    var cosLat = Math.cos((lat0 * Math.PI) / 180);
    var spanW = Math.max(400, (maxLng - minLng) * 111320 * cosLat);
    var spanH = Math.max(400, (maxLat - minLat) * 110574);
    var usableW = Math.max(320, vw - left - 24);
    var usableH = Math.max(240, vh - top - bottom);
    var pitch = flat || layout === "map-pick" ? 0 : (state.is3d ? AMAP_PITCH_3D : 0);
    var mpp = Math.max(spanW / (usableW * 0.84), spanH / (usableH * (pitch ? 1.15 : 0.8)));
    var zoom = Math.log((156543.03392 * cosLat) / mpp) / Math.LN2;
    var minZoom = (maxLng - minLng) > 0.08 ? 10 : 13;
    zoom = Math.max(minZoom, Math.min(17, zoom));
    var mppFinal = (156543.03392 * cosLat) / Math.pow(2, zoom);
    var dx = left + usableW / 2 - vw / 2;
    var dy = top + usableH / 2 - vh / 2;
    var center = [lng0 - (dx * mppFinal) / (111320 * cosLat), lat0 + (dy * mppFinal) / 110574];
    var immediately = !animate;
    amapMap.setZoomAndCenter(zoom, center, immediately);
    amapMap.setPitch(pitch, immediately);
    amapMap.setRotation(0, immediately);
  }

  function loadAmapScript(version, key) {
    return new Promise(function (resolve, reject) {
      if (amapCfg().mock) {
        reject(new Error("mock 模式不加载高德 JS API"));
        return;
      }
      if (window.AMap && window.AMap.Map) { resolve(); return; }
      var s = document.createElement("script");
      s.src = "https://webapi.amap.com/maps?v=" + encodeURIComponent(version) + "&key=" + encodeURIComponent(key);
      s.async = true;
      s.onload = function () {
        if (window.AMap && window.AMap.Map) resolve();
        else reject(new Error("AMap global missing"));
      };
      s.onerror = function () { s.remove(); reject(new Error("load " + version + " failed")); };
      document.head.appendChild(s);
    });
  }

  function createAmapMap(cfg, version) {
    var m;
    var done = false;
    var timer = null;

    function fail(reason) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { if (m) m.destroy(); } catch (err) {}
      amapMap = null;
      setAmapBadge("off", "高德地图不可用 · 已降级为静态底图");
      showToast("高德地图加载失败（" + reason + "）");
      refreshWeather().then(function () { if (currentScriptStep().ready) return ensureMatrixThenSolve(); });
    }

    function activate() {
      if (done) return;
      done = true;
      clearTimeout(timer);
      amapMap = m;
      window.LENSPIN_AMAP_INSTANCE = m; // 便于控制台调试与二次集成
      var vp = document.getElementById("mapViewport");
      vp.classList.add("is-amap");
      vp.classList.remove("is-3d");
      state.is3d = true;
      var btn = document.getElementById("toggle3dBtn");
      btn.classList.add("is-on");
      btn.setAttribute("aria-pressed", "true");
      ["mapmove", "zoomchange", "zoomend", "moveend", "dragging", "rotatechange", "pitchchange", "camerachange", "resize"].forEach(function (name) {
        m.on(name, syncAmapOverlays);
      });
      setAmapBadge("on", version === "mock" ? "模拟地图 · 未请求高德" : "高德 JS API " + (window.AMap.v || version) + " · 3D");
      centerMap(false);
      bootLiveLayers();
      renderMapSpots();
      renderMapOverlay();
    }

    try {
      m = new AMap.Map("amapContainer", {
        viewMode: "3D",
        zoom: 15,
        zooms: [11, 19],
        center: projectCentroid(),
        pitch: AMAP_PITCH_3D,
        rotation: 0,
        mapStyle: cfg.mapStyle || "amap://styles/light",
        features: ["bg", "road", "point"],
        showBuildingBlock: false,
        resizeEnable: true,
        WebGLParams: { preserveDrawingBuffer: true },
      });
    } catch (err) {
      fail("初始化异常");
      return;
    }
    m.on("complete", activate);
    timer = setTimeout(function () { fail("超时，请检查 Key 与域名白名单"); }, 12000);
  }

  function initAmap() {
    var cfg = amapCfg();
    if (cfg.mock) {
      if (!window.AMap || !window.AMap.__LENSPIN_MOCK__) {
        if (window.LENSPIN_INSTALL_AMAP_MOCK) window.LENSPIN_INSTALL_AMAP_MOCK();
      }
      resolveAmapScript();
      createAmapMap(cfg, "mock");
      return;
    }
    var key = readKey("amap") || cfg.key;
    if (!key) {
      var noKeyBadge = document.getElementById("amapBadge");
      if (noKeyBadge) noKeyBadge.hidden = true;
      resolveAmapScript();
      return;
    }
    var sec = readKey("amapSec") || cfg.securityJsCode;
    if (sec) {
      window._AMapSecurityConfig = { securityJsCode: sec };
    }
    setAmapBadge("loading", "高德 3D 地图加载中…");
    var primary = cfg.version || "2.1Beta";
    var fallback = cfg.fallbackVersion || "2.0";
    var used = primary;
    loadAmapScript(primary, key)
      .catch(function () { used = fallback; return loadAmapScript(fallback, key); })
      .then(function () {
        resolveAmapScript();
        createAmapMap(cfg, used);
      })
      .catch(function () {
        resolveAmapScript();
        setAmapBadge("off", "高德地图不可用 · 已降级为静态底图");
        showToast("高德 JS API 加载失败，已使用静态底图");
      });
  }

  // 静态底图：与首页同一张 JS API 渲染截图，中心为 proj.center（外滩），几何与 sproject() 完全一致。
  // 高德 JS API 加载成功后由 .map-viewport.is-amap 隐藏它；没有 Key / 断网时它就是兜底背景。
  var STATIC_BASEMAP = { src: "assets/map/basemap.jpg", size: 1536 };

  function initBasemap() {
    var img = document.getElementById("mapBasemap");
    if (img) {
      var side = STATIC_BASEMAP.size * proj.scale;
      img.style.left = (proj.anchor[0] - side / 2) + "px";
      img.style.top = (proj.anchor[1] - side / 2) + "px";
      img.style.width = side + "px";
      img.style.height = side + "px";
      img.onerror = function () { img.hidden = true; };
      img.src = STATIC_BASEMAP.src;
      img.hidden = false;
    }
    var geoLayer = document.getElementById("mapGeoLayer");
    if (geoLayer) geoLayer.innerHTML = "";
  }

  function drawLngLatPath(parts, lnglats, color, width) {
    if (!lnglats || lnglats.length < 2) return null;
    var pts = lnglats.map(project);
    var d = pathD(pts);
    parts.push('<path d="' + d + '" stroke="#ffffff" stroke-width="' + (width + 4) + '" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.94"/>');
    parts.push('<path d="' + d + '" stroke="' + color + '" stroke-width="' + width + '" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.96"/>');
    return pts[Math.floor(pts.length / 2)];
  }

  function svgPill(cx, cy, text, bg, stroke, color) {
    var w = Math.max(54, text.length * 11 + 16);
    var h = 20;
    return (
      '<g transform="translate(' + f1(cx) + "," + f1(cy) + ')">' +
      '<rect x="' + f1(-w / 2) + '" y="' + f1(-h / 2) + '" width="' + f1(w) + '" height="' + h + '" rx="6" fill="' + bg + '" stroke="' + stroke + '" stroke-width="1"/>' +
      '<text x="0" y="3.8" text-anchor="middle" font-size="10.5" font-weight="650" fill="' + color + '" font-family="SF Mono, PingFang SC, sans-serif">' + esc(text) + "</text>" +
      "</g>"
    );
  }

  /* 地图图层随工作态切换：
     - schedule：联合选景 + 时段内顺序排期路线 + 原剧情序虚线 + 双向量光影扇区/夹角标注
     - reference：500m 业态对比双圆环图层（原址 vs 替代点）
     - assets：同集镜头绿色连续线 + 跨区穿帮红弧 + 选中镜机位矢量
     - map-pick：黄浦外滩—苏州河多边形框选圈 */
  function renderMapOverlay() {
    var svg = document.getElementById("mapSvg");
    var scene = getScene(state.activeSceneId);
    var candNow = activeCandidate(scene);
    var spotPt = project(candLngLat(scene, candNow));
    var camAz = cameraAzimuth(scene, candNow);
    var sun = computeSunAt(state.scrubHour, scene.targetLnglat || candLngLat(scene, candNow));
    function pxRadius(lnglat, meters) {
      var edge = offsetLngLat(lnglat, 90, meters);
      var a = project(lnglat);
      var b = project(edge);
      return Math.max(12, Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    var lightRel = computeLightRelation(camAz, sun, !!(candNow && candNow.indoor));

    var spotLL = candLngLat(scene, candNow);
    if (state.tab === "schedule") {
      var prefCam = preferredShot(scene, state.scrubHour, candNow);
      if (prefCam && prefCam.ll) {
        camAz = prefCam.az;
        spotLL = prefCam.ll;
        spotPt = project(prefCam.ll);
        lightRel = prefCam.rel;
      }
    }
    var ray = function (pt, deg, r) {
      if (amapMap) {
        // 3D 视角下沿真实方位角取点再投影，扇区和 Δθ 才会随俯仰/旋转贴地
        var mpp = (156543.03392 * Math.cos((spotLL[1] * Math.PI) / 180)) / Math.pow(2, amapMap.getZoom());
        var d = r * mpp;
        var rad0 = (deg * Math.PI) / 180;
        var dLng = (d * Math.sin(rad0)) / (111320 * Math.cos((spotLL[1] * Math.PI) / 180));
        var dLat = (d * Math.cos(rad0)) / 110574;
        return project([spotLL[0] + dLng, spotLL[1] + dLat]);
      }
      var rad = (deg * Math.PI) / 180;
      return [pt[0] + Math.sin(rad) * r, pt[1] - Math.cos(rad) * r];
    };

    var parts = [];
    var native = { lines: [], circles: [], labels: [] };
    function onMap() { return !!amapMap; }
    function pushLine(path, opt) {
      if (!path || path.length < 2) return null;
      native.lines.push({
        path: path,
        color: opt.color || "#2f6af0",
        weight: opt.weight || 4,
        dashed: !!opt.dashed,
        dir: opt.dir !== false,
        zIndex: opt.zIndex || 80,
      });
      return path[Math.floor(path.length / 2)];
    }
    function pushLabel(ll, text, color, bg, stroke) {
      if (!ll || !text) return;
      native.labels.push({ position: ll, text: text, color: color || "#1e293b", bg: bg || "rgba(255,255,255,0.94)", stroke: stroke || "rgba(15,23,42,0.18)" });
    }
    parts.push("<defs>");
    parts.push(
      '<radialGradient id="wsSunFan" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(' +
      f1(spotPt[0]) + " " + f1(spotPt[1]) + ') scale(260)">' +
      '<stop offset="0" stop-color="#ff9924" stop-opacity="0.44"/>' +
      '<stop offset="0.52" stop-color="#ffab4a" stop-opacity="0.18"/>' +
      '<stop offset="1" stop-color="#ffab4a" stop-opacity="0"/>' +
      "</radialGradient>"
    );
    parts.push(
      '<marker id="camArrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">' +
      '<path d="M 1 1 L 8 5 L 1 9 Z" fill="#4f46e5"/></marker>'
    );
    parts.push("</defs>");

    if (state.tab === "reference") {
      syncSunSector(amapMap, null, 0, 0, 0, false);
      var refDraw = activeReference();
      (refDraw.pairs || []).forEach(function (pair, idx) {
        if (!pair.originLl || !pair.subLl) return;
        var emph = idx === refDraw.focus;
        var oPt = project(pair.originLl);
        var sPt = project(pair.subLl);
        var ro = pxRadius(pair.originLl, 500);
        var rs = pxRadius(pair.subLl, 500);
        if (onMap()) {
          native.circles.push({ center: pair.originLl, radius: 500, stroke: "#4f46e5", fill: "#4f46e5", fillOpacity: emph ? 0.08 : 0.03 });
          native.circles.push({ center: pair.subLl, radius: 500, stroke: "#10b981", fill: "#10b981", fillOpacity: emph ? 0.1 : 0.04 });
          pushLine([pair.originLl, pair.subLl], { color: "#0f172a", weight: 1.8, dashed: true, dir: false });
          if (emph) {
            pushLabel(pair.originLl, "原址 · " + pair.originName, "#4338ca", "rgba(245,243,255,0.96)", "rgba(79,70,229,0.42)");
            pushLabel(pair.subLl, pair.meters != null ? ("附近 · " + pair.subName + " · " + pair.meters + " 米") : ("替代 · " + pair.subName + " · " + Math.round(pair.cosine * 100) + "%"), "#047857", "rgba(236,253,245,0.96)", "rgba(16,185,129,0.45)");
          }
        } else {
          parts.push(
            '<g opacity="' + (emph ? "1" : "0.38") + '">' +
            '<circle cx="' + f1(oPt[0]) + '" cy="' + f1(oPt[1]) + '" r="' + f1(ro) + '" fill="rgba(79,70,229,0.08)" stroke="#4f46e5" stroke-width="' + (emph ? 2.2 : 1.2) + '" stroke-dasharray="5 5"/>' +
            '<circle cx="' + f1(sPt[0]) + '" cy="' + f1(sPt[1]) + '" r="' + f1(rs) + '" fill="rgba(16,185,129,0.10)" stroke="#10b981" stroke-width="' + (emph ? 2.2 : 1.2) + '" stroke-dasharray="5 5"/>' +
            '<line x1="' + f1(oPt[0]) + '" y1="' + f1(oPt[1]) + '" x2="' + f1(sPt[0]) + '" y2="' + f1(sPt[1]) + '" stroke="#0f172a" stroke-width="1.6" stroke-dasharray="4 4"/>' +
            '<circle cx="' + f1(sPt[0]) + '" cy="' + f1(sPt[1]) + '" r="7" fill="#10b981" stroke="#fff" stroke-width="2"/>' +
            "</g>"
          );
        }
        if (emph && !onMap()) {
          var simPct = Math.round(pair.cosine * 100);
          parts.push(svgPill(oPt[0], oPt[1] - ro - 18, "原址 · " + pair.originName, "rgba(245,243,255,0.96)", "rgba(79,70,229,0.42)", "#4338ca"));
          parts.push(svgPill(sPt[0], sPt[1] - rs - 18, pair.meters != null ? ("附近 · " + pair.subName + " · " + pair.meters + " 米") : ("替代 · " + pair.subName + " · " + simPct + "%"), "rgba(236,253,245,0.96)", "rgba(16,185,129,0.45)", "#047857"));
          function paintTrades(ll, mix, salt, pois) {
            if (!mix && !(pois && pois.length)) return;
            tradeDots(ll, mix, salt, pois).forEach(function (dot) {
              var on = state.refActiveTradeIdx < 0 || state.refActiveTradeIdx === dot.kind;
              var p = project(dot.ll);
              var color = TRADE_COLORS[dot.kind] || "#64748b";
              parts.push('<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + (on && state.refActiveTradeIdx === dot.kind ? 5.2 : 3.4) + '" fill="' + color + '" stroke="#fff" stroke-width="1" opacity="' + (on ? "0.95" : "0.18") + '"/>');
            });
          }
          paintTrades(pair.originLl, pair.originMix, 3, pair.originPois);
          paintTrades(pair.subLl, pair.subMix, 9, pair.subPois);
        }
      });
    } else if (state.mapPickMode) {
      syncSunSector(amapMap, null, 0, 0, 0, false);
    } else {
      var plan = getPlan();
      if (state.showBaseline && state.tab === "schedule") {
        var basePlan = getBaseline();
        var bPts = basePlan.points.map(function (pt) { return project(pt.cand.lnglat); });
        if (bPts.length > 1) {
          if (onMap()) pushLine(basePlan.points.map(function (pt) { return pt.cand.lnglat; }), { color: "#94a3b8", weight: 2.6, dashed: true, dir: false });
          else parts.push('<path d="' + pathD(bPts) + '" stroke="#94a3b8" stroke-width="2.6" fill="none" stroke-dasharray="7 7" opacity="0.9"/>');
        }
        if (bPts[0]) {
          parts.push(svgPill(bPts[0][0], bPts[0][1] - 28, "剧情序硬拍 · " + basePlan.days + " 天", "rgba(241,245,249,0.96)", "rgba(100,116,139,0.45)", "#475569"));
        }
        if (plan.blocks[0]) {
          var optPt = project(plan.blocks[0].cand.lnglat);
          var saveKm = Math.max(0, basePlan.km - plan.km);
          parts.push(svgPill(optPt[0], optPt[1] - 52, "联合选点 " + plan.days + " 天 · 省 " + saveKm.toFixed(1) + " km", "rgba(236,253,245,0.96)", "rgba(16,185,129,0.45)", "#047857"));
        }
      }

      if (state.tab === "schedule") {
        var blocks = plan.blocks;
        var preview = state.routePreview && state.routePreview.status === "ready" ? state.routePreview : null;
        for (var ri = 0; ri < blocks.length - 1; ri++) {
          var fromB = blocks[ri];
          var toB = blocks[ri + 1];
          var fromLL = fromB.cand.lnglat;
          var toLL = toB.cand.lnglat;
          var pa = project(fromLL);
          var pb = project(toLL);
          var isIn = preview && toB.scene.id === preview.sceneId;
          var isOut = preview && fromB.scene.id === preview.sceneId;
          var custom = null;
          if (isIn && preview.inbound) custom = preview.inbound;
          if (isOut && preview.outbound) custom = preview.outbound;
          var cached = roadOf(fromLL, toLL);
          var line = custom && custom.polyline && custom.polyline.length > 1 ? custom.polyline : null;
          if (!line && cached && cached.status === "ok") line = cached.polyline;
          var emphasized = !!(isIn || isOut);
          var warn = emphasized ? (preview.deltaMin > 0 || preview.missNext) : false;
          var lineColor = emphasized ? (warn ? "#ea580c" : "#059669") : ((cached && cached.mode === "walk") ? "#059669" : "#2f6af0");
          var mid = null;
          var midLL = null;
          if (line && line.length > 1) {
            if (onMap()) midLL = pushLine(line, { color: lineColor, weight: emphasized ? 6 : 4.4, dir: true });
            else mid = drawLngLatPath(parts, line, lineColor, emphasized ? 5.4 : 3.6);
          }
          if (!mid && !midLL) {
            if (onMap()) midLL = pushLine([fromLL, toLL], { color: "#94a3b8", weight: 2.6, dashed: true, dir: false });
            else {
              var placeholder = curveD(pa, pb);
              parts.push('<path d="' + placeholder + '" stroke="#94a3b8" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-dasharray="5 6" opacity="0.9"/>');
              mid = curveMid(pa, pb);
            }
          }
          var showDelta = preview && ((isOut && preview.outbound) || (isIn && !preview.outbound));
          var legLabel = showDelta
            ? deltaPhrase(preview.deltaMin)
            : (cached && cached.status === "ok"
              ? (roadModeWord(cached) + " " + cached.minutes + "′ · " + cached.km.toFixed(1) + "km")
              : (cached && cached.status === "error" ? "路网未返回" : "路网查询中"));
          if (onMap()) {
            pushLabel(midLL, legLabel, emphasized && warn ? "#c2410c" : "#1d4ed8", emphasized && warn ? "rgba(255,247,237,0.96)" : "rgba(255,255,255,0.96)");
          } else if (mid) {
            parts.push(svgPill(
              mid[0], mid[1], legLabel,
              emphasized && warn ? "rgba(255,247,237,0.96)" : "rgba(255,255,255,0.96)",
              emphasized && warn ? "rgba(234,88,12,0.45)" : "rgba(47,106,240,0.28)",
              emphasized && warn ? "#c2410c" : "#1d4ed8"
            ));
          }
        }
      } else if (state.tab !== "script") {
        var seq = WS.scenes.slice();
        for (var sj = 0; sj < seq.length - 1; sj++) {
          var fromSc = seq[sj];
          var toSc = seq[sj + 1];
          if (fromSc.status === "不可用" || toSc.status === "不可用") continue;
          var story = edgeStory(fromSc, toSc);
          if (story.skip || story.status === "cut") continue;
          var pa2 = project(candLngLat(fromSc));
          var pb2 = project(story.isErr ? story.toLl : candLngLat(toSc));
          var lineColor2 = story.isErr ? "#ef4444" : "#10b981";
          if (onMap()) {
            var roadHit = state.projectMode === "comic"
              ? comicRoads.get(routeKey(candLngLat(fromSc), candLngLat(toSc)))
              : roadOf(candLngLat(fromSc), candLngLat(toSc));
            var storyPath = roadHit && roadHit.status === "ok" && roadHit.polyline && roadHit.polyline.length > 1
              ? roadHit.polyline
              : [candLngLat(fromSc), story.toLl];
            pushLine(storyPath, { color: lineColor2, weight: 4.2, dashed: story.isErr, dir: true });
            if (story.isErr) pushLabel(story.toLl, "误锚 · " + story.label, "#dc2626", "rgba(254,242,242,0.96)", "rgba(239,68,68,0.45)");
          } else {
            var d2 = curveD(pa2, pb2);
            parts.push('<path d="' + d2 + '" stroke="#ffffff" stroke-width="8" fill="none" stroke-linecap="round" opacity="0.95"/>');
            parts.push('<path d="' + d2 + '" stroke="' + lineColor2 + '" stroke-width="4" fill="none" stroke-linecap="round"' + (story.isErr ? ' stroke-dasharray="6 6"' : "") + ' opacity="0.92"/>');
            if (story.isErr) {
              parts.push('<circle cx="' + f1(pb2[0]) + '" cy="' + f1(pb2[1]) + '" r="8" fill="#ef4444" stroke="#fff" stroke-width="2"/>');
              parts.push(svgPill(pb2[0] + 72, pb2[1], "误锚 · " + story.label, "rgba(254,242,242,0.96)", "rgba(239,68,68,0.45)", "#dc2626"));
            }
          }
        }
      }

      if (state.tab === "schedule") {
        if (state.showLogisticsLayer) {
          var logiOrigin = candLngLat(scene, candNow);
          var logiPt = project(logiOrigin);
          if (onMap()) {
            native.circles.push({ center: logiOrigin, radius: 300, stroke: "#4f46e5", fill: "#4f46e5", fillOpacity: 0.06 });
            native.circles.push({ center: logiOrigin, radius: 500, stroke: "#0f766e", fill: "#0f766e", fillOpacity: 0.05 });
            pushLabel(offsetLngLat(logiOrigin, 90, 300), "300m 后勤", "#4338ca", "rgba(245,243,255,0.96)", "rgba(79,70,229,0.4)");
            pushLabel(offsetLngLat(logiOrigin, 45, 500), "500m 剧后承接", "#0f766e", "rgba(240,253,250,0.96)", "rgba(15,118,110,0.4)");
            aroundPoisFor(scene, candNow).forEach(function (p) {
              pushLabel(p.ll, p.name + " · " + p.meters + "m", "#334155");
            });
          } else {
            [300, 500].forEach(function (meters, idx) {
              var rr = pxRadius(logiOrigin, meters);
              var stroke = idx ? "#0f766e" : "#4f46e5";
              parts.push('<circle cx="' + f1(logiPt[0]) + '" cy="' + f1(logiPt[1]) + '" r="' + f1(rr) + '" fill="' + (idx ? "rgba(15,118,110,0.05)" : "rgba(79,70,229,0.06)") + '" stroke="' + stroke + '" stroke-width="1.6" stroke-dasharray="6 4"/>');
            });
            var edge300 = project(offsetLngLat(logiOrigin, 90, 300));
            var edge500 = project(offsetLngLat(logiOrigin, 45, 500));
            parts.push(svgPill(edge300[0] + 28, edge300[1], "300m 后勤", "rgba(245,243,255,0.96)", "rgba(79,70,229,0.4)", "#4338ca"));
            parts.push(svgPill(edge500[0] + 36, edge500[1], "500m 剧后承接", "rgba(240,253,250,0.96)", "rgba(15,118,110,0.4)", "#0f766e"));
          }
        }
        var indoorNow = !!(candNow && candNow.indoor);
        var hasSun = sun.alt > -5 && !(state.isRain && indoorNow);
        syncSunSector(amapMap, spotLL, sun.az, 14, 220, hasSun);
        if (hasSun) {
          var spread = 14;
          var len = 220;
          var a1 = ray(spotPt, sun.az - spread, len);
          var a2 = ray(spotPt, sun.az + spread, len);
          var ac = ray(spotPt, sun.az, len - 24);
          var sunLblPt = ray(spotPt, sun.az, 150);
          parts.push(
            '<path d="M ' + f1(spotPt[0]) + " " + f1(spotPt[1]) + " L " + f1(a1[0]) + " " + f1(a1[1]) +
            " A " + len + " " + len + " 0 0 1 " + f1(a2[0]) + " " + f1(a2[1]) + ' Z" fill="url(#wsSunFan)"/>'
          );
          parts.push(
            '<path d="M ' + f1(spotPt[0]) + " " + f1(spotPt[1]) + " L " + f1(ac[0]) + " " + f1(ac[1]) +
            '" stroke="#f08a1e" stroke-width="1.6" stroke-dasharray="5 5" opacity="0.72"/>'
          );

          var rawDiff = ((sun.az - camAz + 540) % 360) - 180;
          var arcR = 54;
          var pStart = ray(spotPt, camAz, arcR);
          var pEnd = ray(spotPt, sun.az, arcR);
          var sweep = rawDiff >= 0 ? 1 : 0;
          var deltaPt = ray(spotPt, camAz + rawDiff / 2, arcR + 24);
          if (Math.abs(rawDiff) >= 3) {
            parts.push(
              '<path d="M ' + f1(pStart[0]) + " " + f1(pStart[1]) + " A " + arcR + " " + arcR + " 0 0 " + sweep + " " +
              f1(pEnd[0]) + " " + f1(pEnd[1]) + '" fill="none" stroke="#f08a1e" stroke-width="1.8" opacity="0.9"/>'
            );
          }
          parts.push(svgPill(sunLblPt[0], sunLblPt[1], "太阳 " + Math.round(sun.az) + "°", "rgba(255,248,238,0.96)", "rgba(240,138,30,0.45)", "#b45309"));
          parts.push(svgPill(deltaPt[0], deltaPt[1], "Δθ " + lightRel.delta + "° · " + lightRel.badge, "rgba(255,255,255,0.96)", "rgba(79,70,229,0.38)", "#4338ca"));
        }

        var targetLl = (candNow && candNow.target) || scene.targetLnglat;
        if (targetLl) {
          var targetPt = project(targetLl);
          if (onMap()) {
            pushLine([spotLL, targetLl], { color: "#4f46e5", weight: 2.6, dir: true, zIndex: 90 });
            pushLabel(targetLl, "主地标 " + (scene.targetName || ""), "#4338ca", "rgba(245,243,255,0.96)", "rgba(79,70,229,0.42)");
            pushLabel(spotLL, (scene.cameraFallback ? "方位估算 " : "机位 ") + camAz + "°", "#312e81");
          } else {
            parts.push(
              '<line x1="' + f1(spotPt[0]) + '" y1="' + f1(spotPt[1]) + '" x2="' + f1(targetPt[0]) + '" y2="' + f1(targetPt[1]) +
              '" stroke="#4f46e5" stroke-width="2.3" marker-end="url(#camArrow)"/>'
            );
            parts.push('<circle cx="' + f1(targetPt[0]) + '" cy="' + f1(targetPt[1]) + '" r="7" fill="#ffffff" stroke="#4f46e5" stroke-width="2.4"/>');
            parts.push('<circle cx="' + f1(targetPt[0]) + '" cy="' + f1(targetPt[1]) + '" r="2.4" fill="#4f46e5"/>');
            parts.push(svgPill(targetPt[0], targetPt[1] - 18, "主地标 " + (scene.targetName || ""), "rgba(245,243,255,0.96)", "rgba(79,70,229,0.42)", "#4338ca"));
            parts.push(svgPill(spotPt[0], spotPt[1] + 46, "机位 Pcam " + camAz + "°", "rgba(255,255,255,0.96)", "rgba(79,70,229,0.35)", "#312e81"));
          }
        }
        if (scene.targetLnglat) {
          var topo = cameraTopology(scene, state.scrubHour);
          if (onMap()) {
            native.circles.push({ center: scene.targetLnglat, radius: 180, stroke: "#4f46e5", fill: "#4f46e5", fillOpacity: 0.02 });
            topo.forEach(function (cam) {
              pushLine([cam.ll, scene.targetLnglat], {
                color: cam.preferred ? "#059669" : "#6366f1",
                weight: cam.preferred ? 3 : 1.8,
                dashed: !cam.preferred,
                dir: true,
                zIndex: 86,
              });
              pushLabel(cam.ll, (cam.preferred ? "优选 " : "") + cam.name + " Δθ" + cam.rel.delta + "°", cam.preferred ? "#047857" : "#4338ca");
            });
          } else {
            var topoPt = project(scene.targetLnglat);
            var ring = pxRadius(scene.targetLnglat, 180);
            parts.push('<circle cx="' + f1(topoPt[0]) + '" cy="' + f1(topoPt[1]) + '" r="' + f1(ring) + '" fill="none" stroke="rgba(79,70,229,0.38)" stroke-width="1.2" stroke-dasharray="3 4"/>');
            topo.forEach(function (cam) {
              var cp = project(cam.ll);
              var color = cam.preferred ? "#059669" : "#6366f1";
              var dash = cam.preferred ? "" : ' stroke-dasharray="4 3"';
              parts.push('<line x1="' + f1(cp[0]) + '" y1="' + f1(cp[1]) + '" x2="' + f1(topoPt[0]) + '" y2="' + f1(topoPt[1]) + '" stroke="' + color + '" stroke-width="' + (cam.preferred ? 2.6 : 1.4) + '"' + dash + ' opacity="0.92"/>');
            });
          }
        }
      }
    }

    if (amapMap) syncNativeOverlays(amapMap, native);
    var vbSize = viewSize();
    svg.setAttribute("viewBox", "0 0 " + vbSize[0] + " " + vbSize[1]);
    svg.innerHTML = parts.join("");

    // 穿帮修复只留在分镜画布红弧连线上；地图全景只负责看地理
    var layerPill = document.getElementById("mapLayerPill");
    var layerText = document.getElementById("mapLayerText");
    var layerAction = document.getElementById("layerActionBtn");
    var layerCapture = document.getElementById("layerCaptureBtn");
    if (layerCapture) layerCapture.hidden = true;
    if (state.camView) {
      layerPill.hidden = false;
      layerText.textContent = "高德 3D 机位 · " + (state.camView.name || "机位") + " · 朝向 " + state.camView.az + "°";
      layerAction.hidden = false;
      layerAction.textContent = "恢复正北";
      if (layerCapture) layerCapture.hidden = false;
    } else if (state.tab === "reference") {
      var refNow = activeReference();
      layerPill.hidden = false;
      layerText.textContent = refNow.loading
        ? "正在用高德检索「" + refNow.query + "」"
        : refNow.unverified
          ? "高德没有把「" + refNow.query + "」收成可拍点"
          : refNow.empty
            ? "输入剧名或地标，地图画出原址和附近同类地点"
            : (refNow.live ? "高德检索 · " : "样例 · ") + (refNow.title || refNow.query);
      layerAction.hidden = true;
    } else if (state.mapPickMode) {
      layerPill.hidden = false;
      var area = rectAreaKm2(state.pickRect);
      var hits = rectHits(state.pickRect);
      layerText.textContent = "框选 " + area.toFixed(2) + " km² · 命中 " + hits + " 个候选点";
      layerAction.hidden = false;
      layerAction.textContent = "完成并返回勘景";
    } else if (state.tab === "assets" && state.canvasMapPeek) {
      layerPill.hidden = false;
      layerText.textContent = comicBreakCount()
        ? "漫剧空间全景 · " + comicBreakCount() + " 处跨区穿帮 · 回画布红弧替换"
        : "漫剧空间全景 · 同集可走 · 回画布看分镜";
      layerAction.hidden = false;
      layerAction.textContent = "返回分镜画布";
    } else if (state.tab === "schedule" && state.routePreview) {
      layerPill.hidden = false;
      layerText.textContent = state.routePreview.status === "ready"
        ? state.routePreview.summary + " · 查询时刻预估"
        : (state.routePreview.status === "error" ? "路网没有返回，还不能比较这段转场" : "正在用" + netWord() + "重算「" + state.routePreview.name + "」的转场");
      layerAction.hidden = false;
      layerAction.textContent = "取消预览";
    } else if (state.tab === "schedule" && state.showLogisticsLayer) {
      layerPill.hidden = false;
      layerText.textContent = "300m 剧组后勤圈 · 500m 剧后承接圈 · " + (activeCandidate(scene).name || scene.name);
      layerAction.hidden = false;
      layerAction.textContent = "收起空间圈";
    } else {
      layerPill.hidden = true;
    }
    renderPickRect();
    renderCameraMarkers(scene);
    renderLogisticsMarkers(scene);
  }

  function renderLogisticsMarkers(scene) {
    var layer = document.getElementById("mapLogiLayer");
    if (!layer) return;
    var show = state.showLogisticsLayer && state.tab === "schedule" && scene;
    if (!show) {
      layer.innerHTML = "";
      return;
    }
    if (amapMap) {
      layer.innerHTML = "";
      return;
    }
    var kindLabel = { parking: "P", food: "餐", toilet: "WC", hotel: "宿" };
    layer.innerHTML = aroundPoisFor(scene, activeCandidate(scene)).map(function (p) {
      var pt = project(p.ll);
      return '<div class="map-logi map-logi--' + p.kind + '" style="left:' + f1(pt[0]) + "px;top:" + f1(pt[1]) + 'px;" title="' + esc(p.name) + " · " + p.meters + 'm">' +
        "<b>" + (kindLabel[p.kind] || "·") + "</b><span>" + esc(p.name) + " · " + p.meters + "m</span></div>";
    }).join("");
  }

  function renderCameraMarkers(scene) {
    var layer = document.getElementById("mapCamLayer");
    if (!layer) return;
    var show = scene && scene.targetLnglat && (state.tab === "schedule" || (state.tab === "assets" && state.canvasMapPeek));
    if (!show) {
      layer.innerHTML = "";
      return;
    }
    var tgt = project(scene.targetLnglat);
    layer.innerHTML = cameraTopology(scene, state.scrubHour).map(function (cam) {
      var p = project(cam.ll);
      var flip = p[0] < tgt[0];
      return '<button type="button" class="map-cam' + (cam.preferred ? " is-best" : "") + '" style="left:' + f1(p[0]) + "px;top:" + f1(p[1]) + 'px;" ' +
        'data-fly-name="' + esc(cam.name) + '" data-fly-az="' + cam.az + '" data-fly-lng="' + cam.ll[0] + '" data-fly-lat="' + cam.ll[1] + '">' +
        '<span class="map-cam-dot"></span>' +
        '<span class="map-cam-label' + (flip ? " is-flip" : "") + '">' +
        (cam.preferred ? "系统优选 · " : "") + esc(cam.name) + " · Δθ " + cam.rel.delta + "° · " + esc(cam.rel.badge) +
        "</span></button>";
    }).join("");
    layer.querySelectorAll(".map-cam").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        state.camView = {
          sceneId: scene.id,
          name: el.getAttribute("data-fly-name"),
          az: +el.getAttribute("data-fly-az"),
          ll: [+el.getAttribute("data-fly-lng"), +el.getAttribute("data-fly-lat")],
          target: scene.targetLnglat,
        };
        state.is3d = true;
        var btn = document.getElementById("toggle3dBtn");
        if (btn) {
          btn.classList.add("is-on");
          btn.setAttribute("aria-pressed", "true");
        }
        applyLayoutChrome(true);
        showToast("高德 3D 已转向「" + state.camView.name + "」· " + state.camView.az + "°");
      });
    });
  }

  function renderPickRect() {
    var el = document.getElementById("mapPickRect");
    var label = document.getElementById("mapPickLabel");
    if (!el) return;
    var show = state.mapPickMode && state.pickRect;
    el.hidden = !show;
    if (!show) return;
    var r = state.pickRect;
    var nw = project([Math.min(r.west, r.east), Math.max(r.north, r.south)]);
    var se = project([Math.max(r.west, r.east), Math.min(r.north, r.south)]);
    el.style.left = f1(nw[0]) + "px";
    el.style.top = f1(nw[1]) + "px";
    el.style.width = Math.max(24, f1(se[0] - nw[0])) + "px";
    el.style.height = Math.max(24, f1(se[1] - nw[1])) + "px";
    if (label) label.textContent = rectAreaKm2(r).toFixed(2) + " km² · " + rectHits(r) + " 个候选";
  }

  function renderMapSpots() {
    var layer = document.getElementById("mapSpotLayer");
    // 剧本页、框选中、或尚未检索完成时，不展示旧的地点标注
    if (state.tab === "script" || state.mapPickMode || !currentScriptStep().ready) {
      layer.innerHTML = "";
      return;
    }
    var labelCycle = ["right", "left", "below", "above", "left-low", "right"];
    layer.innerHTML = WS.scenes.map(function (sc, idx) {
      var cand = activeCandidate(sc);
      if (!cand || !cand.lnglat) return "";
      var p = project(candLngLat(sc, cand));
      var block = blockOf(sc.id);
      var labelPos = labelCycle[idx % labelCycle.length];
      var active = sc.id === state.activeSceneId;
      var disabled = sc.status === "不可用";
      var dim = state.showLogisticsLayer && state.tab === "schedule" && !active;
      var num = state.tab === "schedule" && block ? block.shootNo : sc.scriptNo;
      var when = disabled ? "未入排" : sceneClock(sc);
      var logi = sceneLogistics(sc, cand);
      var rainMins = state.isRain && cand.indoor ? indoorLegMinutes(sc, cand) : null;
      var score = candidateScore(cand);
      var rainSwap = state.rainShift && state.tab === "schedule";
      var badges = '<span class="map-spot-badges">';
      if (state.tab === "schedule") {
        badges += '<span class="map-cap map-cap--score">' + score + " 分</span>";
      }
      badges += '<span class="' + capClass(logi.capacity) + '">剧后承接 ' + esc(logi.capacity) + "</span>";
      if (rainMins != null) {
        badges += '<span class="map-cap map-cap--rain' + (rainMins > 15 ? " is-late" : "") + '">室内备选 ' + rainMins + "′" + (rainMins <= 15 ? " · ≤15" : " · 超15") + "</span>";
      }
      badges += "</span>";
      return (
        '<div class="map-spot' + (active ? " is-active" : "") + (disabled ? " is-disabled" : "") + (dim ? " is-dim" : "") + (rainSwap ? " is-rain-swap" : "") + '" data-spot-id="' + sc.id + '" ' +
        'style="left:' + f1(p[0]) + "px;top:" + f1(p[1]) + "px;--spot-color:" + sc.color + ';">' +
        '<div class="map-spot-ring" style="' + photoStyle(sc, cand) + '">' +
        '<span class="map-spot-no">' + num + "</span>" +
        "</div>" +
        '<div class="map-spot-label map-spot-label--' + labelPos + '">' +
        "<strong>" + esc(cand.name) + "</strong>" +
        "<em>" + esc(when) + " · " + esc(disabled ? "不可用" : state.isRain && cand.indoor ? "室内备选" : sc.light) + "</em>" +
        badges +
        "</div></div>"
      );
    }).join("");

    layer.querySelectorAll(".map-spot").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        selectScene(el.getAttribute("data-spot-id"));
      });
    });
  }

  function selectScene(id) {
    if (state.routePreview && state.routePreview.sceneId !== id) {
      state.previewToken += 1;
      state.routePreview = null;
    }
    state.activeSceneId = id;
    var sc = getScene(id);
    var block = blockOf(id);
    state.scrubHour = block && state.tab !== "assets" ? block.start : toHours(sc.storyTime || sc.time);
    renderAll(false);
  }

  /* ------------------------------------------------------------ 确定性矢量二维码 SVG 与动态 3D 机位示意图 */
  function buildQrSvg(text) {
    if (window.LenspinQr && window.LenspinQr.toSvg) {
      var svg = window.LenspinQr.toSvg(String(text || ""));
      if (svg) return svg;
    }
    return '<svg viewBox="0 0 21 21" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg>';
  }

  function amapMarkerUri(ll, name) {
    return "https://uri.amap.com/marker?position=" +
      Number(ll[0]).toFixed(6) + "," + Number(ll[1]).toFixed(6) +
      "&name=" + encodeURIComponent(name || "取景地") +
      "&src=lenspin&coordinate=gaode&callnative=1";
  }

  function amapNavUri(ll, name) {
    return "https://uri.amap.com/navigation?to=" +
      Number(ll[0]).toFixed(6) + "," + Number(ll[1]).toFixed(6) + "," + encodeURIComponent(name || "取景地") +
      "&mode=car&policy=1&src=lenspin&coordinate=gaode&callnative=1";
  }

  function crewStops(scene, cand, hour) {
    var shot = preferredShot(scene, hour, cand);
    var meetLl = shot && shot.ll ? shot.ll : cand.lnglat;
    var meetName = shot && shot.name ? shot.name : cand.name;
    var meters = Math.round(distKm(cand.lnglat, meetLl) * 1000);
    var park = aroundPoisFor(scene, cand).filter(function (p) { return p.kind === "parking"; })[0];
    return [
      { role: "拍摄场地", name: cand.name, ll: cand.lnglat },
      { role: "集合点", name: meetName, ll: meetLl, note: meters > 20 ? "距场地 " + meters + "m" : "与场地同点" },
      park
        ? { role: "停车入口", name: park.name, ll: park.ll }
        : { role: "停车入口", name: "未标注", ll: null },
    ];
  }

  function crewLinksHtml(stops) {
    return '<span class="crew-links">' + stops.map(function (s) {
      if (!s.ll) return '<span title="' + esc(s.name) + '">' + esc(s.role) + "未标注</span>";
      var title = s.name + (s.note ? " · " + s.note : "");
      return '<a href="' + esc(amapNavUri(s.ll, s.name)) + '" target="_blank" rel="noopener" title="' + esc(title) + '">' + esc(s.role) + "</a>";
    }).join("") + "</span>";
  }

  function swapBannerHtml(scene) {
    var pv = state.routePreview;
    if (!pv || pv.sceneId !== scene.id) return "";
    if (pv.status === "loading") {
      return '<div class="swap-banner">正在用' + netWord() + '重算「' + esc(pv.name) + '」的转入和转出。</div>';
    }
    if (pv.status === "error") {
      return '<div class="swap-banner is-worse"><strong>' + esc(pv.summary) + '</strong>' +
        '<div class="swap-actions"><button type="button" data-cancel-swap="1">关闭</button></div></div>';
    }
    var worse = pv.deltaMin > 0 || pv.missNext;
    return '<div class="swap-banner' + (worse ? " is-worse" : " is-better") + '"><strong>' + esc(pv.summary) + "</strong>" +
      "<p>" + esc(pv.note) + "</p>" +
      '<div class="swap-actions"><button type="button" data-confirm-swap="1">确认替换</button>' +
      '<button type="button" data-cancel-swap="1">取消</button></div></div>';
  }

  function build3dAngleSvg(camAz, timeStr) {
    var sun = computeSunAt(toHours(timeStr));
    var cx = 44, cy = 38;
    var pt = function (deg, r) {
      var rad = (deg * Math.PI) / 180;
      return [cx + Math.sin(rad) * r, cy - Math.cos(rad) * r];
    };
    var c1 = pt(camAz - 22, 28);
    var c2 = pt(camAz + 22, 28);
    var sp = pt(sun.az, 30);
    return (
      '<svg width="88" height="68" viewBox="0 0 88 68" fill="none" aria-hidden="true">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="24" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="2 3"/>' +
      '<path d="M ' + cx + " " + cy + " L " + f1(c1[0]) + " " + f1(c1[1]) + " L " + f1(c2[0]) + " " + f1(c2[1]) + ' Z" fill="rgba(79,70,229,0.18)" stroke="#4f46e5" stroke-width="1.3"/>' +
      (sun.alt > -5 ? '<line x1="' + cx + '" y1="' + cy + '" x2="' + f1(sp[0]) + '" y2="' + f1(sp[1]) + '" stroke="#f08a1e" stroke-width="1.6" stroke-dasharray="3 2"/>' : "") +
      '<circle cx="' + cx + '" cy="' + cy + '" r="3.5" fill="#4f46e5"/>' +
      "</svg>"
    );
  }

  function buildAmapUri() {
    var plan = getPlan();
    var block = plan.blocks[0];
    var scene = block ? block.scene : WS.scenes[0];
    var cand = block ? block.cand : activeCandidate(scene);
    return amapMarkerUri(candLngLat(scene, cand), cand.name);
  }

  function merchantLngLat(m) {
    var sc = getScene(m.bind) || WS.scenes[0];
    var origin = candLngLat(sc);
    if (m.bearing == null) return origin;
    return offsetLngLat(origin, m.bearing, m.meters || 180);
  }

  function aroundPoisFor(scene, cand) {
    if (cand && cand.aroundPois && cand.aroundPois.length) return cand.aroundPois;
    var list = (WS.aroundPois && WS.aroundPois[scene.id]) || [];
    var origin = candLngLat(scene, cand);
    return list.map(function (p) {
      return {
        kind: p.kind,
        name: p.name,
        meters: p.meters,
        ll: offsetLngLat(origin, p.bearing, p.meters),
      };
    });
  }

  var TRADE_COLORS = ["#d97706", "#dc2626", "#059669", "#64748b", "#4f46e5", "#0284c7"];

  function tradeDots(lnglat, mix, salt, pois) {
    if (pois && pois.length) {
      return pois.map(function (p) {
        return { kind: p.kind, ll: p.ll };
      });
    }
    var dots = [];
    (mix || []).forEach(function (pct, kind) {
      var count = Math.max(0, Math.round((pct || 0) / 100 * 16));
      var i;
      for (i = 0; i < count; i++) {
        var h = Math.abs(Math.imul((salt * 131 + kind * 17 + i * 29 + 17) | 0, 16777619)) >>> 0;
        dots.push({
          kind: kind,
          ll: offsetLngLat(lnglat, (h >>> 8) % 360, 50 + (h % 420)),
        });
      }
    });
    return dots;
  }

  function poiVerified(id) {
    return !!(id && id !== "—" && String(id).indexOf("DEMO") !== 0);
  }

  function typeOfScene(sceneId) {
    var sc = null;
    for (var i = 0; i < WS.scenes.length; i++) {
      if (WS.scenes[i].id === sceneId) sc = WS.scenes[i];
    }
    if (sc && sc.typecode) return { code: sc.typecode, label: sc.typecodeLabel || "" };
    var meta = (WS.sceneMeta && WS.sceneMeta[sceneId]) || {};
    return { code: meta.typecode || "—", label: meta.typecodeLabel || "" };
  }

  /* ------------------------------------------------------------ 面板渲染：三种工作态 */
  function statusClass(st) {
    if (st === "可拍") return "status-chip--ok";
    if (st === "已约") return "status-chip--booked";
    if (st === "需联系") return "status-chip--warn";
    return "status-chip--err";
  }

  /* ------------------------------------------------------------ 逐小时客流
     没填 Web 服务 Key：自动加载模拟曲线。填了 Key：只在点按钮时查千舆（消耗使用者的千舆积分）。
     客流只决定热门点「哪几个小时算高峰」，是否热门仍按周边密度估算和手动开关。 */
  function crowdTag() { return state.shootDate + "|" + (readKey("amapWeb") ? "real" : "mock"); }

  function pointKey(c) { return c.poiId && c.poiId !== "—" ? c.poiId : c.name + "@" + (c.lnglat || []).join(","); }

  function crowdCandidates() {
    var out = [];
    WS.scenes.forEach(function (sc) {
      if (!isSchedulableScene(sc)) return;
      sc.candidates.forEach(function (c, i) {
        if (!c.comicOnly && c.lnglat) out.push({ scene: sc, cand: c, picked: i === (sc[selectionKey()] || 0) });
      });
    });
    return out;
  }

  function sweepCrowd() {
    var tag = crowdTag();
    WS.scenes.forEach(function (sc) {
      (sc.candidates || []).forEach(function (c) {
        if (c.crowd && c.crowd.tag !== tag) { delete c.crowd; delete c.peakWindow; }
      });
    });
  }

  function clearCrowdData() {
    WS.scenes.forEach(function (sc) {
      (sc.candidates || []).forEach(function (c) { delete c.crowd; delete c.peakWindow; });
    });
    if (state.projectMode === "comic" || !currentScriptStep().ready) return;
    solveJointSelection();
    renderAll(false);
  }

  function ensureCrowd() {
    if (state.projectMode === "comic" || !currentScriptStep().ready) return;
    sweepCrowd();
    if (readKey("amapWeb")) return;
    var need = crowdCandidates().filter(function (item) { return !item.cand.crowd; });
    if (need.length) loadCrowd(need);
  }

  // 真实查询要扣积分：只送有真实 POI ID、还没拿到结果的点，当前采用和热门点优先。
  function crowdQueryTargets() {
    var seen = {};
    return crowdCandidates().filter(function (item) {
      var c = item.cand;
      return poiVerified(c.poiId) && String(c.poiId).indexOf("MOCK") !== 0 && !(c.crowd && c.crowd.tag === crowdTag() && c.crowd.status === "ready");
    }).sort(function (a, b) {
      return (b.picked - a.picked) || (!!b.cand.crowdHot - !!a.cand.crowdHot);
    }).filter(function (item) {
      var key = pointKey(item.cand);
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    }).slice(0, 20);
  }

  function loadCrowd(items) {
    var tag = crowdTag();
    var points = [];
    var seen = {};
    var keys = {};
    items.forEach(function (item) {
      var c = item.cand;
      var key = pointKey(c);
      keys[key] = true;
      if (seen[key]) return;
      seen[key] = true;
      points.push({
        id: key,
        poiId: c.poiId || "",
        name: c.name,
        typecode: c.typecode || typeOfScene(item.scene.id).code,
        indoor: !!c.indoor,
      });
    });
    function each(fn) {
      crowdCandidates().forEach(function (item) {
        var key = pointKey(item.cand);
        if (keys[key]) fn(item.cand, key);
      });
    }
    each(function (c) { c.crowd = { tag: tag, status: "loading" }; });
    var batches = [];
    for (var i = 0; i < points.length; i += 20) batches.push(points.slice(i, i + 20));
    Promise.all(batches.map(function (batch) {
      return fetch(API_BASE + "/amap/crowd", {
        method: "POST",
        headers: Object.assign({ "Content-Type": "application/json" }, webKeyHeader()),
        body: JSON.stringify({ date: state.shootDate, points: batch }),
      }).then(function (res) { return res.json(); }).then(function (body) {
        if (!body || !body.ok) throw new Error((body && body.error) || "客流接口没有返回结果");
        return body;
      });
    })).then(function (bodies) {
      if (tag !== crowdTag()) return;
      var byKey = {};
      bodies.forEach(function (body) {
        body.points.forEach(function (row) {
          byKey[row.id] = {
            tag: tag, status: row.status, hours: row.hours || null, error: row.error || "",
            simulated: !!body.simulated, dataDate: body.dataDate,
          };
        });
      });
      each(function (c, key) {
        c.crowd = byKey[key] || { tag: tag, status: "error", error: "客流接口没有返回这个点" };
        c.peakWindow = c.crowd.status === "ready" ? peakWindow(c.crowd.hours) : null;
      });
      state.routePreview = null;
      solveJointSelection();
      renderAll(false);
    }).catch(function (err) {
      if (tag !== crowdTag()) return;
      each(function (c) {
        c.crowd = { tag: tag, status: "error", error: (err && err.message) || "客流请求失败，请确认本机服务已启动" };
        c.peakWindow = null;
      });
      renderPanel(false);
    });
    renderPanel(false);
  }

  function crowdActionHtml() {
    if (!readKey("amapWeb")) {
      return '<span class="peak-hint">客流为模拟数据。在「设置」填入高德 Web 服务 Key 后可查千舆。</span>';
    }
    var all = crowdCandidates();
    if (all.some(function (item) { return item.cand.crowd && item.cand.crowd.status === "loading"; })) {
      return '<span class="peak-hint">千舆查询中…</span>';
    }
    var targets = crowdQueryTargets();
    if (!targets.length) {
      var ready = all.some(function (item) { return item.cand.crowd && item.cand.crowd.status === "ready"; });
      return '<span class="peak-hint">' + (ready ? "千舆客流已返回。" : "当前候选没有真实 POI ID，查不了千舆客流。") + "</span>";
    }
    var waiting = targets.some(function (item) { return item.cand.crowd && item.cand.crowd.status === "pending"; });
    return '<button type="button" class="crowd-query" data-query-crowd>' +
      (waiting ? "继续查询 " + targets.length + " 个地点" : "查询千舆客流 · " + targets.length + " 个地点（消耗积分）") + "</button>";
  }

  function crowdSourceLabel(crowd) {
    return crowd.simulated ? "模拟数据" : "千舆 · " + crowd.dataDate + " 历史";
  }

  function crowdHtml(c) {
    var crowd = c.crowd;
    if (!crowd) return "";
    if (crowd.status === "loading") return '<span class="crowd-note">客流加载中…</span>';
    if (crowd.status === "pending") return '<span class="crowd-note">千舆任务处理中，稍后点「继续查询」</span>';
    if (crowd.status === "error") return '<span class="crowd-note is-error">客流：' + esc(crowd.error) + "</span>";
    var max = 1;
    crowd.hours.forEach(function (n) { if (n > max) max = n; });
    var win = c.peakWindow;
    var bars = crowd.hours.map(function (n, h) {
      var height = n == null ? 1 : Math.max(1, Math.round((n / max) * 18));
      var busy = win && h >= win.start && h < win.end;
      return '<rect x="' + (h * 5) + '" y="' + (20 - height) + '" width="4" height="' + height + '" class="' +
        (n == null ? "is-missing" : busy ? "is-peak" : "") + '"><title>' + h + " 时 · " + (n == null ? "未返回" : n + " 人") + "</title></rect>";
    }).join("");
    return '<span class="crowd-line"><svg class="crowd-bars" viewBox="0 0 120 20" role="img" aria-label="逐小时驻留人数">' + bars + "</svg>" +
      '<span class="crowd-note">' + (win ? "高峰 " + fmtHour(win.start) + "–" + fmtHour(win.end) + " · " : "") + esc(crowdSourceLabel(crowd)) + "</span></span>";
  }

  /* 片区避峰时段：由创作者按片区经验配置（默认 10:00–17:00）；有逐小时客流的点改用自己的高峰。 */
  function peakConfigHtml() {
    var s = WS.project.peakStart != null ? WS.project.peakStart : 10;
    var e = WS.project.peakEnd != null ? WS.project.peakEnd : 17;
    function box(key, val) {
      return '<input type="number" class="peak-input" min="0" max="24" step="0.5" data-peak="' + key + '" value="' + val + '" />';
    }
    return '<div class="peak-card"><span class="peak-label">片区避峰时段</span>' +
      box("start", s) + "<i>–</i>" + box("end", e) + "<i>时</i>" +
      '<span class="peak-hint">' + esc(WS.project.peakSource || "片区避峰配置（可调）") +
      "。热门点（可在候选里手动切换）会避开高峰：有逐小时客流的点按自己的高峰，其余按这个时段。</span>" +
      crowdActionHtml() + "</div>";
  }

  /* 态 1 · 实拍排期（左 360px 窄栏） */
  function renderSchedulePanel() {
    // 地点尚未检索完成：只展示取景设置与检索状态，不展示旧样例的排期数据
    if (!currentScriptStep().ready) {
      return (
        '<div class="p-head"><div>' +
        '<span class="p-kicker">真人剧 · 勘景与时空排期</span>' +
        '<h1 class="p-title">' + (state.parsingKey ? "正在勘景检索" : "勘景排期") + "</h1>" +
        "</div>" +
        '<button type="button" class="ghost-btn" data-jump-tab="script">改剧本</button></div>' +
        locationSettingsHtml() +
        '<p class="master-muted recall-foot">检索完成后，这里会给出每幕的推荐地点、光影排期与后勤细节。</p>'
      );
    }
    var plan = getPlan();
    var base = getBaseline();
    var weather = weatherLabel();
    var sunWin = sunWindows();
    var ordered = plan.blocks.map(function (b) { return b.scene; }).concat(plan.skipped);
    var shootSeq = plan.blocks.map(function (b) { return b.scene.scriptNo; }).join("→");
    var storySeq = WS.scenes.map(function (s) { return s.scriptNo; }).join("-");
    var peakTxt = plan.peakTotal ? (plan.peakHits + "/" + plan.peakTotal) : "无热门点";
    var winTxt = plan.windowTotal ? (plan.windowHits + "/" + plan.windowTotal) : "—";
    var peakMiss = plan.peakTotal && plan.peakHits < plan.peakTotal;
    var winMiss = plan.windowTotal && plan.windowHits < plan.windowTotal;
    var daySave = Math.max(0, base.days - plan.days);
    var w = state.weights;
    var roads = planRoadTotals(plan.blocks);
    var roadMeta = !roads.need
      ? "没有转场"
      : roads.ready === roads.need
        ? (roads.km.toFixed(1) + " km · 转场 " + roads.minutes + " 分 · 查询时刻预估")
        : roads.failed
          ? "路网未返回"
          : "路网查询中";
    var roadError = roadFailureNote();
    var roadFoot = state.roadSource
      ? roadNote(state.roadSource)
      : roadError
        ? roadError + "。失败时不使用直线距离估算。"
        : "转场耗时等路网返回后显示，不用直线距离估算。";

    var rows = ordered.map(function (sc) {
      var active = sc.id === state.activeSceneId;
      var cand = activeCandidate(sc);
      var block = blockOf(sc.id);
      var detailHtml = "";
      if (active) {
        var lightRel = preferredShot(sc, state.scrubHour, cand).rel;
        var curIdx = state.isRain ? sc.rainCandidate : sc.selectedCandidate;
        var ranked = sc.candidates.map(function (c, i) {
          return { c: c, i: i, score: candidateScore(c) };
        }).sort(function (a, b) { return b.score - a.score; });
        var cands = ranked.map(function (item) {
          var c = item.c;
          var s = c.scores || { fit: 0, route: 0, rep: 0, logistics: 0 };
          var picked = item.i === curIdx;
          var previewing = state.routePreview && state.routePreview.sceneId === sc.id && state.routePreview.candIdx === item.i;
          var action = picked
            ? '<span class="cand-now">当前采用</span>'
            : '<button type="button" class="preview-swap-btn" data-preview-swap="' + sc.id + '" data-cand-idx="' + item.i + '">' +
              (previewing && state.routePreview.status === "loading" ? "重算中" : "预览替换") + "</button>";
          return (
            '<div class="cand-item' + (picked ? " is-picked" : "") + (previewing ? " is-preview" : "") + '" ' +
            'data-cand-scene="' + sc.id + '" data-cand-idx="' + item.i + '">' +
            '<span class="cand-left"><span class="cand-radio" aria-hidden="true"></span><span class="cand-main">' +
            '<strong class="cand-name">' + esc(c.name) + "</strong>" +
            '<span class="cand-tag">' + esc(c.tag || "") + (c.indoor ? " · 室内" : "") + "</span>" +
            '<span class="score-split"><i>契合 ' + s.fit + "</i><i>顺路 " + s.route + "</i><i>口碑 " + s.rep + "</i><i>后勤 " + s.logistics + "</i></span>" +
            (c.publicSpace ? '<span class="pub-badge">公共空间 · 无评分不扣分</span>' : "") +
            crowdHtml(c) +
            '<button type="button" class="hot-toggle' + (c.crowdHot ? " is-hot" : "") + '" data-toggle-hot="' + sc.id + '" data-cand-idx="' + item.i + '" title="按周边商业与交通密度估算，可手动切换；热门点会避开高峰时段">' +
            (c.crowdHot ? "热门 · 需避峰" : "低密度") + "</button>" +
            "</span></span>" +
            '<span class="cand-actions"><span class="cand-score">' + item.score + "分</span>" + action + "</span>" +
            "</div>"
          );
        }).join("");
        var statusPills = STATUS_LIST.map(function (st) {
          return '<button type="button" class="st-pill' + (sc.status === st ? " is-on" : "") + '" data-status-scene="' + sc.id + '" data-set-status="' + st + '">' + st + "</button>";
        }).join("");
        var unavailTip = sc.status === "不可用"
          ? '<div class="unavail-banner"><span>场地不可用，已退出当天动线</span><button type="button" class="unavail-btn" data-auto-swap="' + sc.id + '">切换次优候选</button></div>'
          : "";
        var hours = cand.openHours || sc.openHours;
        var phone = cand.phone || sc.phone;
        var winLabel = block ? (fmtHour(block.start) + "–" + fmtHour(block.end)) : "未入排";
        var logi = sceneLogistics(sc, cand);
        var rainMins = state.isRain ? indoorLegMinutes(sc, cand) : null;
        var rainLine = "";
        if (rainMins != null) {
          var anchor = outdoorAnchor(sc);
          var late = rainMins > 15;
          rainLine = '<div class="hours-line' + (late ? " is-late" : "") + '"><strong>降雨备选</strong> 距' +
            esc(anchor ? anchor.name : "外景") + " " + rainMins + " 分钟" +
            (late ? "（超过 15 分钟）" : "（≤15 分钟室内圈）") + "</div>";
        }
        detailHtml =
          '<div class="scene-detail">' +
          '<div class="scene-photo" style="' + photoStyle(sc, cand) + '">' +
          '<div class="scene-photo-meta"><span>' + esc(sc.scriptOrder) + "</span><code>" + esc(winLabel) + "</code></div></div>" +
          '<div class="light-readout"><div class="light-readout-left"><span class="light-dot"></span><span>' + esc(lightRel.desc) + '</span></div>' +
          '<span class="light-badge">' + esc(lightRel.badge) + "</span></div>" +
          '<div class="cam-pick">' + cameraPickHtml(sc, state.scrubHour) +
          '<button type="button" class="fly-cam-btn" data-fly-cam="' + sc.id + '">高德 3D 机位</button></div>' +
          '<div class="cam-rows">' + cameraRowsHtml(sc, state.scrubHour) + "</div>" +
          '<div class="hours-line"><strong>营业</strong> ' + esc(hours) + "<br><strong>外联</strong> " + esc(phone) + "</div>" +
          '<div class="crew-nav"><span>通告导航</span>' + crewLinksHtml(crewStops(sc, cand, state.scrubHour)) + "</div>" +
          rainLine +
          swapBannerHtml(sc) +
          '<button type="button" class="find-alt-btn" data-open-ref="' + sc.id + '">找同款平替</button>' +
          '<div class="cand-head"><span>候选池 · 按权重排序</span><span>综合分</span></div>' +
          '<div class="cand-list">' + cands + "</div>" +
          (function () {
            var dropped = eliminationReasons(sc, cand, block);
            if (!dropped.length) return "";
            return '<div class="elim-box"><strong>未入选原因</strong><ul>' +
              dropped.map(function (row) {
                return "<li><b>" + esc(row.name) + "</b> · " + esc(row.text) + "</li>";
              }).join("") +
              "</ul></div>";
          })() +
          '<div class="logistics-card"><div class="logistics-head"><span>300m 剧组后勤 · 剧后承接</span><span class="logistics-actions">' +
          '<button type="button" class="logi-toggle' + (state.showLogisticsLayer ? " is-on" : "") + '" id="logiLayerBtn">' +
          (state.showLogisticsLayer ? "收起空间圈" : "展开 300m / 500m") + "</button>" +
          '<span class="logistics-grade">综合 ' + esc(logi.grade) + " 级</span></span></div>" +
          '<div class="logistics-grid">' +
          '<div class="logi-cell"><span>300m 停车场</span><strong>' + esc(logi.parking) + "</strong></div>" +
          '<div class="logi-cell"><span>餐饮补给点</span><strong>' + esc(logi.food) + "</strong></div>" +
          '<div class="logi-cell"><span>公共卫生间</span><strong>' + esc(logi.toilet) + "</strong></div>" +
          '<div class="logi-cell logi-cell--cap"><span>500m 剧后承接</span><strong>' + esc(logi.capacity) + " 级</strong></div>" +
          "</div>" +
          '<div class="status-bar"><span class="status-bar-label">场地状态</span><div class="status-pills">' + statusPills + "</div></div>" +
          unavailTip +
          "</div></div>";
      }
      return (
        '<div class="scene-row' + (active ? " is-active" : "") + '" style="--row-color:' + sc.color + ';">' +
        '<button type="button" class="scene-trigger" data-select-scene="' + sc.id + '">' +
        '<span class="scene-time">' + esc(block ? fmtHour(block.start) : "—") + "</span>" +
        '<span class="scene-name-wrap"><span class="scene-bar"></span><span class="scene-name">' + esc(cand.name) + "</span></span>" +
        '<span class="scene-right"><span class="status-chip ' + statusClass(sc.status) + '">' + esc(block ? ("原" + sc.scriptNo) : sc.status) + '</span><span class="scene-chev">›</span></span>' +
        "</button>" + detailHtml + "</div>"
      );
    }).join("");

    function slider(key, label) {
      return '<label class="w-row"><em>' + label + '</em><input type="range" min="0" max="100" step="5" data-w="' + key + '" value="' + w[key] + '" /><b data-w-val="' + key + '">' + w[key] + "</b></label>";
    }

    return (
      '<div class="p-head"><div>' +
      '<span class="p-kicker">真人剧 · 勘景与时空排期</span>' +
      '<h1 class="p-title">' + esc(WS.project.title) + "</h1>" +
      '<div class="p-sub weather-line"><span class="live-dot' + (state.isRain ? " live-dot--rain" : "") + '"></span>' +
      "<span>" + esc(currentCityName()) + " · " + WS.scenes.length + " 幕 · " + esc(weather) + "</span>" +
      '<button type="button" class="rain-plan-btn' + (state.isRain ? " is-on" : "") + '" id="toggleRainBtn" aria-pressed="' +
      (state.isRain ? "true" : "false") + '" title="' + esc(weatherTitle()) + '">雨天预案</button></div></div>' +
      '<div style="display:flex;gap:6px;"><button type="button" class="ghost-btn" data-open-callsheet="1">通告单</button>' +
      '<button type="button" class="ghost-btn" data-dl-csv="1">外联清单</button>' +
      '<button type="button" class="ghost-btn" data-jump-tab="script">改剧本</button></div></div>' +
      locationSettingsHtml() +
      '<div class="vrptw-card"><div class="vrptw-top"><span class="vrptw-tag">联合选景 + 同时间段内排序 · 穷举 ' + (state.solveCombos || 0) + ' 组候选 / ' + (state.solveOrders || 0) + ' 种顺序</span>' +
      '<button type="button" class="switch-btn' + (state.showBaseline ? " is-on" : "") + '" id="baselineToggleBtn"><span>原剧情序折线</span><span class="switch-track"></span></button></div>' +
      '<div class="vrptw-grid">' +
      '<div class="vrptw-col"><div class="vrptw-col-label"><span>按剧情序硬拍</span></div>' +
      '<div class="vrptw-num"><strong>' + base.days + '</strong><span>天</span></div>' +
      '<div class="vrptw-meta">沙盘 ' + base.km.toFixed(1) + " km · 转场 " + Math.round(base.transit) + " 分</div></div>" +
      '<div class="vrptw-col vrptw-col--opt"><div class="vrptw-col-label"><span>联合选点</span>' + (daySave > 0 ? '<span class="vrptw-save">−' + daySave + " 天</span>" : "") + "</div>" +
      '<div class="vrptw-num"><strong>' + plan.days + '</strong><span>天</span></div>' +
      '<div class="vrptw-meta">' + roadMeta + "</div></div></div>" +
      '<div class="vrptw-rates"><span class="' + (peakMiss ? "is-miss" : "") + '">避峰命中 <b>' + peakTxt + '</b></span>' +
      '<span class="' + (winMiss ? "is-miss" : "") + '">时间窗命中 <b>' + winTxt + "</b></span></div>" +
      '<div class="vrptw-order">剧情序 ' + storySeq + " 重组为 <b>" + (shootSeq || "—") + "</b></div>" +
      '<p class="vrptw-note">日落窗 ' + fmtHour(sunWin.duskStart) + "–" + fmtHour(sunWin.duskEnd) +
      "（高度角 25°→5°）。同一时间段内的拍摄顺序会按营业时间、避峰与转场重排（晚开门的后拍，热门黄昏点让给非热门点）。松开权重滑块会联合重选候选。" + esc(roadFoot) + "</p></div>" +
      peakConfigHtml() +
      '<div class="weight-card' + (state.weightsOpen ? " is-open" : "") + '">' +
      '<button type="button" class="weight-toggle" id="weightToggle"><strong>四维选景权重</strong><span>' +
      w.fit + "/" + w.route + "/" + w.rep + "/" + w.logistics + "</span></button>" +
      '<div class="weight-body">' +
      slider("fit", "剧情契合") + slider("route", "时空顺路") + slider("rep", "口碑热度") + slider("logistics", "后勤承接") +
      '<p class="weight-hint">拖动时候选池即时重排、地图分数脉动；松开后联合重选并重算路网与甘特图。公共空间无评分不扣分。</p></div></div>' +
      '<div class="scene-list">' + rows + "</div>"
    );
  }

  /* 态 2A · 对标找景：画像、业态向量和地图圈都跟着当前输入走 */
  function cosineMix(a, b) {
    if (!a || !b || !a.length || !b.length) return 0;
    var dot = 0, na = 0, nb = 0;
    var n = Math.min(a.length, b.length);
    for (var i = 0; i < n; i++) {
      dot += a[i] * b[i];
      na += a[i] * a[i];
      nb += b[i] * b[i];
    }
    if (!na || !nb) return 0;
    return dot / Math.sqrt(na * nb);
  }

  function typecodeMatch(a, b) {
    a = String(a || "");
    b = String(b || "");
    if (a && a === b) return 96;
    if (a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4)) return 86;
    if (a.length >= 2 && b.length >= 2 && a.slice(0, 2) === b.slice(0, 2)) return 74;
    return a && b ? 62 : 0;
  }

  function candidateMix(cand, scene) {
    if (cand && cand.mix && cand.mix.length) return cand.mix;
    if (scene && scene.mix && scene.mix.length) return scene.mix;
    var table = WS.mixByCandidate || {};
    if (cand && table[cand.id]) return table[cand.id];
    return [];
  }

  function candBy(sceneId, idx) {
    var sc = getScene(sceneId);
    if (!sc || !sc.candidates.length) return null;
    var i = Math.max(0, Math.min(idx || 0, sc.candidates.length - 1));
    return { scene: sc, cand: sc.candidates[i], idx: i };
  }

  function resolvePair(pair) {
    var origin = candBy(pair.originScene, pair.originCand);
    var sub = candBy(pair.subScene, pair.subCand);
    if (!origin || !sub || !origin.cand.lnglat || !sub.cand.lnglat) return null;
    var originMix = candidateMix(origin.cand);
    var subMix = candidateMix(sub.cand);
    var originType = typeOfScene(pair.originScene);
    var subType = typeOfScene(pair.subScene);
    return {
      originName: pair.originName || origin.cand.name,
      originLl: origin.cand.lnglat,
      originMix: originMix,
      originPoi: origin.cand.poiId,
      originType: originType.code,
      originTypeLabel: originType.label,
      originVerified: poiVerified(origin.cand.poiId),
      subName: sub.cand.name,
      subLl: sub.cand.lnglat,
      subMix: subMix,
      subPoi: sub.cand.poiId,
      subType: subType.code,
      subTypeLabel: subType.label,
      subVerified: poiVerified(sub.cand.poiId),
      cosine: cosineMix(originMix, subMix),
      originPois: origin.cand.mixPois || null,
      subPois: sub.cand.mixPois || null,
      why: pair.why,
      subScene: pair.subScene,
      subCand: pair.subCand,
    };
  }

  function substituteViews(pairs) {
    return pairs.map(function (pair, i) {
      return {
        name: pair.subName,
        sim: Math.round(pair.cosine * 100) + "%",
        why: pair.why,
        targetScene: pair.subScene,
        candIdx: pair.subCand,
        index: i,
      };
    });
  }

  function matchSceneByQuery(q) {
    var best = null;
    var bestScore = 0;
    WS.scenes.forEach(function (sc) {
      var names = [sc.name, sc.matchKey].concat(sc.candidates.map(function (c) { return c.name; }));
      names.forEach(function (name) {
        if (!name || q.length < 2) return;
        var score = 0;
        if (q.indexOf(name) >= 0) score = name.length + 2;
        else if (name.indexOf(q) >= 0) score = q.length;
        if (score > bestScore) { bestScore = score; best = sc; }
      });
    });
    return best;
  }

  function focusIndex(n) {
    if (!n) return 0;
    return Math.max(0, Math.min(state.refCompareIdx || 0, n - 1));
  }

  function profileFromCurated(profile, q) {
    var pairs = (profile.pairs || []).map(resolvePair).filter(Boolean);
    var focus = focusIndex(pairs.length);
    var focusPair = pairs[focus];
    return {
      query: q,
      title: profile.title,
      verifiedSpots: profile.verifiedSpots || [],
      metrics: [
        { label: "类目是否接近", value: profile.typecode.value, desc: profile.typecode.desc },
        { label: "周边氛围接近", value: focusPair ? Math.round(focusPair.cosine * 100) : 0, desc: focusPair ? (focusPair.originName + " vs " + focusPair.subName) : "" },
        { label: "是否开阔、临水", value: profile.openIndex.value, desc: profile.openIndex.desc },
      ],
      pairs: pairs,
      focus: focus,
      substitutes: substituteViews(pairs),
    };
  }

  function profileFromScene(scene, q) {
    var originIdx = 0;
    scene.candidates.forEach(function (c, i) {
      if (c.name && q.indexOf(c.name) >= 0) originIdx = i;
    });
    var origin = scene.candidates[originIdx];
    var meta = (WS.sceneMeta && WS.sceneMeta[scene.id]) || { typecode: "—", typecodeLabel: "类目", openProxy: 40 };
    var verifiedOk = origin.poiId && String(origin.poiId).indexOf("DEMO") !== 0 && origin.poiId !== "—";
    var pairs = [];
    scene.candidates.forEach(function (c, i) {
      if (i === originIdx || !c.lnglat || !origin.lnglat) return;
      var originMix = candidateMix(origin);
      var subMix = candidateMix(c);
      var cos = cosineMix(originMix, subMix);
      var originType = typeOfScene(scene.id);
      pairs.push({
        originName: origin.name,
        originLl: origin.lnglat,
        originMix: originMix,
        originPoi: origin.poiId,
        originType: originType.code,
        originTypeLabel: originType.label,
        originVerified: poiVerified(origin.poiId),
        subName: c.name,
        subLl: c.lnglat,
        subMix: subMix,
        subPoi: c.poiId,
        subType: originType.code,
        subTypeLabel: originType.label,
        subVerified: poiVerified(c.poiId),
        cosine: cos,
        originPois: origin.mixPois || null,
        subPois: c.mixPois || null,
        why: "和「" + origin.name + "」周边氛围接近 " + Math.round(cos * 100) + "%，可作这一幕的平替",
        subScene: scene.id,
        subCand: i,
      });
    });
    pairs.sort(function (a, b) { return b.cosine - a.cosine; });
    var focus = focusIndex(pairs.length);
    var focusPair = pairs[focus];
    return {
      query: q,
      title: scene.name,
      verifiedSpots: [{
        name: origin.name,
        poiId: origin.poiId || "—",
        state: verifiedOk ? (scene.live ? "高德已返回" : "样例里有这个地点") : "无实景坐标",
        stateTone: verifiedOk ? "ok" : "warn",
        note: verifiedOk ? (scene.live ? "这一次地点检索返回的 poi_id" : "这是样例里的地点编号，不是刚才的高德检索") : "无实景坐标，不建议外拍",
      }],
      metrics: [
        { label: "类目是否接近", value: pairs.length ? 90 : 70, desc: meta.typecode + " " + meta.typecodeLabel },
        { label: "周边氛围接近", value: focusPair ? Math.round(focusPair.cosine * 100) : 0, desc: focusPair ? focusPair.subName : "没有平替" },
        { label: "是否开阔、临水", value: meta.openProxy, desc: meta.openProxy >= 80 ? "水系、桥梁或步道" : "开阔地点较少" },
      ],
      pairs: pairs,
      focus: focus,
      substitutes: substituteViews(pairs),
    };
  }

  function poiLngLat(poi) {
    if (!poi || !poi.location) return null;
    if (typeof poi.location === "string") {
      var bits = poi.location.split(",");
      if (bits.length < 2) return null;
      return [+bits[0], +bits[1]];
    }
    if (Number.isFinite(poi.location.lng) && Number.isFinite(poi.location.lat)) return [poi.location.lng, poi.location.lat];
    return null;
  }

  function placeError(status, result) {
    var raw = typeof result === "string" ? result : "";
    if (raw === "INVALID_USER_SCODE") return "高德地点检索需要安全密钥。请在设置里填写 securityJsCode 并刷新。下面若还有结果，是内置样例，不是这次查询。";
    if (status === "no_data") return "高德没有找到这个地点。";
    if (raw) return "高德地点检索没有返回（" + raw + "）。";
    return "高德地点检索没有返回。";
  }

  function buildLiveReference(live, q) {
    var origin = live.origin;
    var originLl = poiLngLat(origin);
    var profiles = live.profiles || [];
    var originProfile = profiles[0] || {};
    var sceneId = state.refSceneId || state.activeSceneId;
    var alts = (live.alts || []).filter(function (poi) {
      return poi && poi.id !== origin.id && poiLngLat(poi);
    }).slice(0, 3);
    var pairs = alts.map(function (poi, i) {
      var ll = poiLngLat(poi);
      var sub = profiles[i + 1] || {};
      var meters = Number(poi.distance);
      if (!Number.isFinite(meters) && originLl) meters = Math.round(distKm(originLl, ll) * 1000);
      var cosine = cosineMix(originProfile.mix || [], sub.mix || []);
      var typeScore = typecodeMatch(origin.typecode, poi.typecode);
      return {
        originLl: originLl,
        subLl: ll,
        originName: origin.name,
        subName: poi.name,
        originPoi: origin.id,
        subPoi: poi.id,
        originType: origin.typecode || "",
        originTypeLabel: origin.type || "",
        subType: poi.typecode || "",
        subTypeLabel: poi.type || "",
        originVerified: true,
        subVerified: !!poi.id,
        meters: Number.isFinite(meters) ? meters : null,
        cosine: cosine,
        originMix: originProfile.mix || [],
        subMix: sub.mix || [],
        originPois: originProfile.mixPois || [],
        subPois: sub.mixPois || [],
        openProxy: originProfile.openProxy || 0,
        subOpenProxy: sub.openProxy || 0,
        typeScore: typeScore,
        why: "类目匹配 " + typeScore + " · 业态相似 " + Math.round(cosine * 100) + "% · 200m 开阔 " + (sub.openProxy || 0),
      };
    });
    var focus = Math.min(state.refCompareIdx || 0, Math.max(0, pairs.length - 1));
    var focusPair = pairs[focus];
    return {
      live: true,
      query: q,
      title: origin.name,
      focus: focus,
      verifiedSpots: [{
        name: origin.name,
        poiId: origin.id,
        state: "高德已返回",
        stateTone: "ok",
        note: origin.address || origin.type || "地点检索命中",
      }],
      metrics: [
        { label: "6 位 typecode 类目匹配", value: focusPair ? focusPair.typeScore : 0, desc: (origin.typecode || "—") + " " + (origin.type || "") },
        { label: "500m 业态向量余弦相似度", value: focusPair ? Math.round(focusPair.cosine * 100) : 0, desc: "六类 typecode 的高德 count 占比" },
        { label: "200m 开阔 / 滨水代理指标", value: originProfile.openProxy || 0, desc: "200m 内公园、广场、桥梁、滨水节点" },
      ],
      pairs: pairs,
      substitutes: alts.map(function (poi, i) {
        return {
          live: true,
          altIdx: i,
          name: poi.name,
          sim: Math.round((pairs[i].cosine || 0) * 100) + "%",
          why: pairs[i].why,
          targetScene: sceneId,
        };
      }),
    };
  }

  function searchAmapPlaces(keyword) {
    var q = String(keyword || "").trim();
    if (!q) return;
    var token = state.refToken + 1;
    state.refToken = token;
    state.refQuery = q;
    state.refLive = { query: q, status: "loading" };
    var started = Date.now();
    renderPanel(false);
    amapScriptReady.then(function () {
      return new Promise(function (resolve) {
        if (!window.AMap) {
          resolve({ error: "高德 JS API 还没加载" });
          return;
        }
        var settled = false;
        function finish(pack) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(pack);
        }
        var timer = setTimeout(function () { finish({ error: "高德地点检索超时。" }); }, 12000);
        function run() {
          try {
            var city = (state.cities && state.cities[0]) || "上海";
            var ps = new AMap.PlaceSearch({ city: city, citylimit: true, pageSize: 5, extensions: "all" });
            ps.search(q, function (status, result) {
              var pois = result && result.poiList && result.poiList.pois;
              if (status !== "complete" || !pois || !pois.length || !poiLngLat(pois[0])) {
                finish({ error: placeError(status, result) });
                return;
              }
              var origin = pois[0];
              var word = String(origin.type || q).split(";").pop() || q;
              var nearOpt = { city: city, citylimit: true, pageSize: 8, extensions: "all" };
              if (origin.typecode) nearOpt.type = origin.typecode;
              var near = new AMap.PlaceSearch(nearOpt);
              near.searchNearBy(word, origin.location, 2000, function (status2, result2) {
                var alts = (result2 && result2.poiList && result2.poiList.pois) || [];
                finish({ origin: origin, alts: alts, nearbyError: status2 === "complete" ? "" : placeError(status2, result2) });
              });
            });
          } catch (err) {
            finish({ error: err.message || "高德地点检索没有返回。" });
          }
        }
        if (AMap.PlaceSearch) run();
        else AMap.plugin(["AMap.PlaceSearch"], run);
      });
    }).then(function (pack) {
      if (token !== state.refToken) return null;
      if (pack.error) {
        state.refLive = { query: q, status: "error", error: pack.error };
        if (state.tab === "reference") renderAll(false);
        return null;
      }
      var city = (state.cities && state.cities[0]) || "上海";
      var alts = (pack.alts || []).filter(function (poi) {
        return poi && pack.origin && poi.id !== pack.origin.id && poiLngLat(poi);
      }).slice(0, 3);
      return Promise.all([pack.origin].concat(alts).map(function (poi) {
        return profileCandidatePoi(poi, city, false);
      })).then(function (profiles) {
        if (token !== state.refToken) return;
        state.refLive = {
          query: q,
          status: "ready",
          origin: pack.origin,
          alts: alts,
          profiles: profiles,
          nearbyError: pack.nearbyError || "",
          ms: Date.now() - started,
        };
        if (state.tab === "reference") renderAll(false);
      });
    }).catch(function (err) {
      if (token !== state.refToken) return;
      state.refLive = { query: q, status: "error", error: err.message || "高德地点检索没有返回。" };
      if (state.tab === "reference") renderAll(false);
    });
  }

  function openAltFinder(sceneId) {
    var sc = getScene(sceneId);
    if (!sc) return;
    var cand = activeCandidate(sc);
    var name = (cand && cand.name) || sc.name || "";
    state.refSceneId = sceneId;
    state.activeSceneId = sceneId;
    state.refMode = "landmark";
    state.refCompareIdx = 0;
    state.refActiveTradeIdx = -1;
    state.refQuery = name.split("·")[0].trim() || sc.name;
    state.refLive = { query: state.refQuery, status: "loading" };
    setTab("reference");
    searchAmapPlaces(state.refQuery);
  }

  function previewLiveAlt(altIdx) {
    var live = state.refLive;
    var alts = (live && live.alts || []).filter(function (item) {
      return item && live.origin && item.id !== live.origin.id && poiLngLat(item);
    }).slice(0, 3);
    var poi = alts[altIdx];
    var sceneId = state.refSceneId || state.activeSceneId;
    var sc = getScene(sceneId);
    var ll = poiLngLat(poi);
    if (!sc || !poi || !ll) return;
    var id = "amap-" + poi.id;
    var idx = -1;
    sc.candidates.forEach(function (c, i) { if (c.id === id) idx = i; });
    var profile = ((live && live.profiles) || [])[altIdx + 1] || {};
    var originProfile = ((live && live.profiles) || [])[0] || {};
    var meters = Number(poi.distance);
    if (!Number.isFinite(meters) && live.origin) {
      var originLl = poiLngLat(live.origin);
      if (originLl) meters = Math.round(distKm(originLl, profile.ll || ll) * 1000);
    }
    var cosine = cosineMix(originProfile.mix || [], profile.mix || []);
    var typeScore = typecodeMatch(live.origin && live.origin.typecode, poi.typecode);
    var cand = {
      id: id,
      name: poi.name,
      poiId: poi.id || "",
      lnglat: profile.ll || ll,
      photo: profile.photo || sc.photo,
      photoPos: "center",
      tag: "高德检索" + (poi.type ? " · " + String(poi.type).split(";").pop() : ""),
      openHours: profile.openHours || sc.openHours,
      phone: profile.phone || poi.tel || "高德地点检索",
      indoor: !!profile.indoor,
      publicSpace: profile.publicSpace != null ? profile.publicSpace : true,
      crowdHot: !!profile.crowdHot,
      typecode: profile.typecode || poi.typecode || "",
      fromAmap: true,
      logistics: profile.logistics || sc.logistics,
      mix: profile.mix || [],
      mixPois: profile.mixPois || [],
      openProxy: profile.openProxy || 0,
      geoMeta: profile.geoMeta || null,
      aroundPois: profile.aroundPois || [],
      typecode: profile.typecode || poi.typecode || "",
      scores: {
        fit: Math.round((typeScore || 62) * 0.65 + cosine * 100 * 0.35),
        route: Number.isFinite(meters) ? Math.max(40, 100 - Math.round(meters / 40)) : ((profile.scores && profile.scores.route) || 70),
        rep: (profile.scores && profile.scores.rep) || 60,
        logistics: (profile.scores && profile.scores.logistics) || 64,
      },
    };
    if (idx < 0) {
      if (sc.candidates.length >= 4) {
        var drop = sc.candidates.length - 1;
        sc.candidates.forEach(function (c, i) { if (c.fromAmap) drop = i; });
        sc.candidates[drop] = cand;
        idx = drop;
      } else {
        sc.candidates.push(cand);
        idx = sc.candidates.length - 1;
      }
    } else sc.candidates[idx] = cand;
    state.activeSceneId = sceneId;
    setTab("schedule");
    previewSwap(sceneId, idx);
  }

  function activeReference() {
    var q = (state.refQuery || "").trim();
    var live = state.refLive;
    if (live && live.query === q && live.status === "loading") {
      return { loading: true, query: q, title: "正在用高德检索「" + q + "」", pairs: [], substitutes: [], verifiedSpots: [], metrics: [], focus: 0 };
    }
    if (live && live.query === q && live.status === "ready" && live.origin) return buildLiveReference(live, q);
    if (!q) {
      return { empty: true, query: "", title: "", pairs: [], verifiedSpots: [], metrics: [], substitutes: [], focus: 0 };
    }
    var profiles = (WS.reference && WS.reference.profiles) || [];
    var best = null;
    var bestScore = 0;
    profiles.forEach(function (profile) {
      (profile.keywords || []).forEach(function (key) {
        if (key && q.indexOf(key) >= 0 && key.length > bestScore) {
          best = profile;
          bestScore = key.length;
        }
      });
    });
    function withSearchError(view) {
      if (live && live.query === q && live.status === "error") view.searchError = live.error;
      if (view && !view.live) view.sample = true;
      return view;
    }
    if (best) return withSearchError(profileFromCurated(best, q));
    var scene = matchSceneByQuery(q);
    if (scene) return withSearchError(profileFromScene(scene, q));
    var missed = {
      unverified: true,
      query: q,
      title: q,
      verifiedSpots: [{ name: q, poiId: "—", state: "样例里没有", stateTone: "warn", note: "内置样例只收了外滩片区的两组参考。点「查相近场景」才会向高德检索。" }],
      metrics: [],
      pairs: [],
      focus: 0,
      substitutes: [],
    };
    return withSearchError(missed);
  }

  function mixChartHtml(pair) {
    if (!pair || !pair.originMix) return "";
    var labels = WS.tradeLabels || ["咖啡茶饮", "餐饮街区", "公园风景", "商务写字楼", "住宅小区", "文化场馆"];
    var rows = labels.map(function (label, i) {
      var a = pair.originMix[i] || 0;
      var b = pair.subMix[i] || 0;
      var on = state.refActiveTradeIdx === i ? " is-on" : "";
      return '<button type="button" class="mix-row' + on + '" data-trade-idx="' + i + '"><em>' + esc(label) + '</em><div class="mix-pair">' +
        '<div class="mix-track"><span class="mix-a" style="width:' + a + '%"></span><b>' + a + "</b></div>" +
        '<div class="mix-track"><span class="mix-b" style="width:' + b + '%"></span><b>' + b + "</b></div>" +
        "</div></button>";
    }).join("");
    return '<div class="mix-compare"><div class="mix-compare-head"><strong>周边氛围</strong>' +
      '<span><i class="mix-dot mix-dot--a"></i>' + esc(pair.originName) + "</span>" +
      '<span><i class="mix-dot mix-dot--b"></i>' + esc(pair.subName) + "</span></div>" +
      rows + '<p class="mix-cosine">周边氛围接近 ' + Math.round(pair.cosine * 100) + "%</p></div>";
  }

  function referenceResultsHtml(ref) {
    if (!ref || ref.loading) {
      return '<div class="split-note">正在用高德地点检索「' + esc((ref && ref.query) || "") + '」，并查找附近同类地点。</div>';
    }
    if (ref.live) {
      var nearbyNote = state.refLive && state.refLive.nearbyError
        ? '<div class="split-note">' + esc(state.refLive.nearbyError) + "</div>"
        : "";
      var liveSubs = (ref.substitutes || []).map(function (sub) {
        return '<div class="sub-card"><div class="sub-card-head"><strong>' + esc(sub.name) + '</strong><span class="status-chip status-chip--booked">' + esc(sub.sim) + "</span></div>" +
          "<p>" + esc(sub.why) + "</p>" +
          '<button type="button" class="inject-btn" data-live-alt="' + sub.altIdx + '">预览替换到这一幕</button></div>';
      }).join("");
      var originCards = (ref.verifiedSpots || []).map(function (v) {
        return '<div class="sub-card"><div class="sub-card-head"><strong>' + esc(v.name) + '</strong><span class="status-chip status-chip--ok">' + esc(v.state) + "</span></div>" +
          "<p>" + esc(v.note) + (v.poiId && v.poiId !== "—" ? " · " + esc(v.poiId) : "") + "</p></div>";
      }).join("");
      var liveBars = (ref.metrics || []).map(function (m) {
        return '<div class="metric-bar-row"><div class="metric-bar-top"><span>' + esc(m.label) + "</span><em>" + m.value + "%</em></div>" +
          '<div class="metric-bar-track"><div class="metric-bar-fill" style="width:' + Math.max(0, Math.min(100, m.value)) + '%;"></div></div>' +
          '<div class="metric-bar-desc">' + esc(m.desc) + "</div></div>";
      }).join("");
      var livePair = ref.pairs && ref.pairs[ref.focus];
      return nearbyNote +
        '<div class="section-label">高德已返回的原址</div>' + originCards +
        (liveBars ? '<div class="section-label">可计算风格画像</div>' + liveBars : "") +
        mixChartHtml(livePair) +
        '<div class="section-label">附近同类地点</div>' +
        (liveSubs || '<p class="vrptw-note">2 公里内没有返回同类地点。</p>');
    }
    if (ref.empty) {
      return '<div class="section-label">等待输入</div><p class="vrptw-note">输入剧名或地点后，点「查相近场景」。地图会画出原址和附近同类地点。</p>';
    }
    var verified = (ref.verifiedSpots || []).map(function (v) {
      var cls = v.stateTone === "ok" ? "status-chip--ok" : "status-chip--warn";
      return '<div class="sub-card"><div class="sub-card-head"><strong>' + esc(v.name) + '</strong><span class="status-chip ' + cls + '">' + esc(v.state) + "</span></div>" +
        "<p>" + esc(v.note) + (v.poiId && v.poiId !== "—" ? " · " + esc(v.poiId) : "") + "</p></div>";
    }).join("");
    var bars = (ref.metrics || []).map(function (m) {
      return '<div class="metric-bar-row"><div class="metric-bar-top"><span>' + esc(m.label) + "</span><em>" + m.value + "%</em></div>" +
        '<div class="metric-bar-track"><div class="metric-bar-fill" style="width:' + m.value + '%;"></div></div>' +
        '<div class="metric-bar-desc">' + esc(m.desc) + "</div></div>";
    }).join("");
    var injectLabel = "预览替换到这一幕";
    var subs = (ref.substitutes || []).map(function (s) {
      return '<div class="sub-card' + (s.index === ref.focus ? " is-on" : "") + '" data-ref-idx="' + s.index + '">' +
        '<div class="sub-card-head"><strong>' + esc(s.name) + '</strong><span class="status-chip status-chip--booked">相似 ' + esc(s.sim) + "</span></div>" +
        "<p>" + esc(s.why) + "</p>" +
        '<button type="button" class="inject-btn" data-inject-scene="' + s.targetScene + '" data-inject-idx="' + s.candIdx + '">' + injectLabel + "</button></div>";
    }).join("");
    var focusPair = ref.pairs && ref.pairs[ref.focus];
    var chart = mixChartHtml(focusPair);
    var compare = "";
    if (focusPair) {
      function side(title, name, poi, typeCode, typeLabel, verifiedFlag) {
        return '<div class="cmp-side"><span>' + title + "</span><strong>" + esc(name) + "</strong>" +
          "<code>" + esc(poi || "—") + "</code>" +
          "<em>" + esc(typeCode) + " " + esc(typeLabel) + "</em>" +
          '<b class="' + (verifiedFlag ? "is-ok" : "is-warn") + '">' + (verifiedFlag ? "高德有这个地点" : "无实景坐标，不建议外拍") + "</b></div>";
      }
      var midLabel = focusPair.meters != null ? focusPair.meters + " 米" : Math.round(focusPair.cosine * 100) + "%";
      var midCaption = focusPair.meters != null ? "距原址" : "周边氛围接近";
      compare = '<div class="cmp-card">' +
        side("原址", focusPair.originName, focusPair.originPoi, focusPair.originType, focusPair.originTypeLabel, focusPair.originVerified) +
        '<div class="cmp-mid"><b>' + midLabel + "</b><span>" + midCaption + "</span></div>" +
        side("平替", focusPair.subName, focusPair.subPoi, focusPair.subType, focusPair.subTypeLabel, focusPair.subVerified) +
        "</div>";
    }
    var sampleBanner = ref.searchError
      ? '<div class="split-note">' + esc(ref.searchError) + "</div>"
      : (ref.sample ? '<div class="split-note">这组是内置样例，不是刚才的高德检索。点「查相近场景」才会向高德要地点。</div>' : "");
    var metricBlock = bars
      ? '<details class="ref-metrics"><summary>周边氛围明细</summary><div>' + bars + "</div></details>"
      : "";
    return sampleBanner + compare + '<div class="section-label">样例原址</div>' + verified +
      metricBlock +
      chart +
      '<div class="section-label">样例平替 · 点卡片切换对比</div>' + (subs || '<p class="vrptw-note">没有可拍的平替。</p>');
  }

  function renderReferencePanel() {
    var ref = WS.reference;
    var active = activeReference();
    var presetHtml = ref.presets.map(function (p, i) {
      var on = state.refQuery === p.query ? " is-active" : "";
      return '<button type="button" class="seg-pill' + on + '" data-ref-preset="' + i + '">样例 · ' + esc(p.label) + "</button>";
    }).join("");
    return (
      '<div class="p-head"><div>' +
      '<span class="p-kicker">从这一幕出发</span>' +
      '<h1 class="p-title">找同款平替</h1>' +
      '<div class="p-sub">先确认原址真实存在，再看附近同类地点。换上去之后，转场耗时在预览里比较。</div>' +
      "</div>" +
      '<div class="ref-head-actions">' +
      '<button type="button" class="ghost-btn" data-back-schedule>返回这一幕</button>' +
      '<button type="button" class="ghost-btn" data-dl-ref="1">导出参考册</button>' +
      "</div></div>" +
      '<div class="ref-search-box">' +
      '<div class="ref-mode-row">' +
      '<button type="button" class="ref-mode-btn' + (state.refMode === "drama" ? " is-active" : "") + '" data-ref-mode="drama">按剧名</button>' +
      '<button type="button" class="ref-mode-btn' + (state.refMode === "landmark" ? " is-active" : "") + '" data-ref-mode="landmark">按地点</button>' +
      "</div>" +
      '<div class="ref-input-row">' +
      '<input type="text" class="ref-input" id="refQueryInput" value="' + esc(state.refQuery) + '" placeholder="' +
      (state.refMode === "drama" ? "剧名或场景，如《繁花》黄河路" : "地点名，如 外白渡桥") + '"/>' +
      '<button type="button" class="ref-go-btn" id="refRunBtn">查相近场景</button>' +
      "</div>" +
      '<div class="pill-row" style="margin-top:8px;">' + presetHtml + "</div>" +
      "</div>" +
      '<div id="refResults">' + referenceResultsHtml(active) + "</div>"
    );
  }

  /* ------------------------------------------------------------ 态 2B · 漫剧空间分镜节点画布 + 联动小地图 + MCP 外部导出 */
  var CANVAS_NODE_W = 300;
  var CANVAS_PORT_Y = 166;
  var CANVAS_STEP_X = 446;
  var CANVAS_MIN_ZOOM = 0.45;
  var PLATFORMS = [
    { id: "standard", label: "通用" },
    { id: "jimeng", label: "即梦" },
    { id: "kling", label: "可灵" },
    { id: "libtv", label: "LibTV" },
    { id: "comfyui", label: "ComfyUI" },
  ];

  function platformLabel(id) {
    for (var i = 0; i < PLATFORMS.length; i++) {
      if (PLATFORMS[i].id === id) return PLATFORMS[i].label;
    }
    return "通用";
  }

  function ensureCanvasNodePos(forceReset) {
    if (!forceReset && state.canvasNodePos) return state.canvasNodePos;
    var pos = {};
    WS.scenes.forEach(function (sc, idx) {
      pos[sc.id] = {
        x: 44 + idx * CANVAS_STEP_X,
        y: idx % 2 === 0 ? 44 : 84,
      };
    });
    state.canvasNodePos = pos;
    return pos;
  }

  function comicBreakCount() {
    var n = 0;
    var i;
    for (i = 1; i < WS.scenes.length; i++) {
      if (edgeStory(WS.scenes[i - 1], WS.scenes[i]).isErr) n += 1;
    }
    return n;
  }

  function scoredCandidate(scene, cand, prevScene) {
    var prevCand = prevScene ? activeCandidate(prevScene) : null;
    var route = prevCand && transitionOf(scene) !== "cut" ? comicRoads.get(routeKey(prevCand.lnglat, cand.lnglat)) : null;
    var pack = spatialCandidateEvidence(cand, scene.comicIntent || comicSearchIntent({
      location: scene.matchKey || scene.name, title: scene.name, excerpt: scene.beat || scene.mood, indoorHint: !!scene.indoorHint,
    }), route);
    if (mockOn()) {
      pack.parts = pack.parts.map(mockText);
      pack.risks = (pack.risks || []).map(mockText);
    }
    return pack;
  }

  function comicTarget(sc, cand) {
    return cand.targetLnglat || (cand === sc.candidates[0] && sc.targetLnglat) || cand.lnglat;
  }

  function cameraChoiceKey(cand, shot) {
    return [candidateKey(cand), shot.poiId || shot.name, shot.ll.join(","), shot.az].join(":");
  }

  function transitionOf(sc) {
    var spatial = (ensureMaster(sc).spatial || {});
    return spatial.transition == null ? sc.transition || "" : spatial.transition;
  }

  function spaceMarks(sc, cand, shot, spatial, key) {
    var seed = cand.landmarks || (cand === sc.candidates[0] ? sc.landmarks : []) || [];
    var rows = cand.visualPois ? cand.visualPois.filter(isVisualPoi) : seed;
    return rows.filter(function (item) {
      return item.name !== cand.name;
    }).map(function (item) {
      var ll = item.ll || (Number.isFinite(item.bearing) && Number.isFinite(item.meters)
        ? offsetLngLat(cand.lnglat, item.bearing, item.meters) : null);
      var bearing = ll ? Math.round(bearingDeg(shot.ll, ll)) : null;
      var delta = bearing == null ? 180 : Math.abs(((bearing - shot.az + 540) % 360) - 180);
      var id = item.id || item.name;
      return {
        id: id, name: item.name, bearing: bearing, meters: ll ? Math.round(distKm(shot.ll, ll) * 1000) : null,
        inFrame: delta <= 45,
        visibility: spatial.markKey === key && (spatial.seen || []).indexOf(id) >= 0 ? "confirmed" : "hint",
      };
    });
  }

  function shotContext(sc) {
    if (!sc || sc.pendingLocation) return null;
    var cand = activeCandidate(sc);
    if (!cand) return null;
    var when = sc.storyTime || sc.time;
    var hour = toHours(when);
    var shot = preferredShot(sc, hour, cand);
    var aim = comicTarget(sc, cand);
    var sun = computeSunAt(hour, aim);
    var spatial = ensureMaster(sc).spatial || {};
    var cameraKey = cameraChoiceKey(cand, shot);
    var marks = spaceMarks(sc, cand, shot, spatial, cameraKey);
    var light = spaceLight(shot.az, sun, !!cand.indoor);
    var intent = sc.comicIntent || comicSearchIntent({
      location: sc.matchKey || sc.name, title: sc.name, excerpt: sc.beat || sc.mood, indoorHint: !!sc.indoorHint,
    });
    var space = {
      city: WS.project.city,
      place: cand.name,
      poiId: cand.poiId || "",
      category: state.recall.source === "seed" ? "" : cand.typeLabel,
      action: sceneAction(sc),
      time: when,
      heading: shot.az,
      landmarks: marks,
      light: light,
      reverseLight: light && spaceLight((shot.az + 180) % 360, sun, false),
      style: state.comicBible.style,
      styleText: state.comicBible.styleText || spatial.style || "",
      character: state.comicBible.character,
      oppositeCharacter: state.comicBible.oppositeCharacter || "",
      shotMode: spatial.shotMode || "",
      screenSide: spatial.screenSide || "",
      actionEn: sc.beatEn || "",
      material: spatial.materialKey === candidateKey(cand) ? spatial.material : "",
      weather: shootDayWeather(),
      tradeMix: candidateMix(cand, sc),
      openProxy: cand.openProxy,
      indoor: !!cand.indoor,
      historic: !!intent.historic && !intent.modern,
      modern: !!intent.modern,
      sun: sun,
      mirror: lightMirrorNote(shot.az, sun, !!cand.indoor),
    };
    var compiled = workspaceApi.compileComicPrompts(space);
    var dirKey = directorKey(compiled);
    return {
      cand: cand, shot: shot, sun: sun, aim: aim, marks: marks, light: light, cameraKey: cameraKey,
      compiled: compiled, space: space, intent: intent,
      directorKey: dirKey, director: directorCache[dirKey] || null,
    };
  }

  // 大模型“导演扩写”按骨架 Prompt 缓存：高德事实一变，骨架变，缓存自然失效
  var directorCache = {};
  var directorBusy = {};
  function directorKey(compiled) {
    return [compiled.establishing, compiled.facing, compiled.reverse].join("¦");
  }

  function shotPromptFor(ctx, shotId, platform) {
    var override = ctx.director && ctx.director[shotId];
    var overrideEn = ctx.director && ctx.director[shotId + "En"];
    return formatShotPrompt(ctx.compiled, platform || state.promptPlatform, shotId, override || "", overrideEn || "");
  }

  function comicPromptsText(ctx, platform) {
    var revLabel = (ctx.compiled && ctx.compiled.meta && ctx.compiled.meta.reverseLabel) || "人物反打";
    return [["establishing", "建立镜头"], ["facing", "人物正打"], ["reverse", revLabel]].map(function (row) {
      return "【" + row[1] + "】\n" + shotPromptFor(ctx, row[0], platform);
    }).join("\n\n");
  }

  function expandDirector(sceneId) {
    var sc = getScene(sceneId);
    var ctx = sc && shotContext(sc);
    if (!ctx || directorBusy[ctx.directorKey]) return;
    var llm = llmConfigFor();
    if (!llm.key || !llm.baseUrl || !llm.model) {
      showToast("当前使用高德确定性空间骨架，无需大模型 Key。如需 AI 导演润色镜头与氛围，可在右上角「设置」填入自己的 API Key");
      return;
    }
    var key = ctx.directorKey;
    directorBusy[key] = true;
    renderPanel(false);
    workspaceApi.enhanceComicPrompts(ctx.compiled, {
      beat: sc.beat || sc.mood || "",
      mood: (ctx.intent && ctx.intent.moodTags) || [],
      platform: platformLabel(state.promptPlatform),
      lang: state.promptPlatform === "comfyui" ? "en" : "zh",
    }, llm).then(function (out) {
      directorBusy[key] = false;
      directorCache[key] = out;
      renderPanel(false);
      showToast("AI 导演已扩写：高德事实原样保留，只补镜头与氛围");
    }).catch(function (err) {
      directorBusy[key] = false;
      renderPanel(false);
      showToast("导演扩写失败：" + (err && err.message || "大模型不可用") + "。骨架 Prompt 仍可用");
    });
  }

  function captureKey(sc, ctx) {
    return [currentProjectKey(), currentCityName(), sc.id, ctx.cameraKey, state.shootDate].join("|");
  }

  function guidePlate(sc, ctx) {
    var key = captureKey(sc, ctx);
    var guideKey = key + ":" + ctx.marks.filter(function (m) { return m.visibility === "confirmed"; }).map(function (m) { return m.id; }).join("|");
    if (!state.guideCache[guideKey]) {
      state.guideCache[guideKey] = renderShotPlate({
        place: ctx.cand.name, camAz: ctx.shot.az, sun: ctx.light ? ctx.sun : null, marks: ctx.marks,
        indoor: !!ctx.cand.indoor, time: ctx.space.time, cameraName: ctx.shot.name,
        estimated: ctx.shot.fallback, light: ctx.light,
      });
    }
    // 参考卡优先用高德 3D 机位截图；没截时才退回 16:9 构图引导图
    return state.spatialCaptures[key] || state.guideCache[guideKey] || "";
  }

  function formatPromptForPlatform(sc, platform) {
    if (state.projectMode === "comic") {
      var spatial = shotContext(sc);
      return spatial ? spatial.compiled.environment : "";   // 节点上的“复制空间段”只给环境段，三镜在右侧 Dock 里按平台复制
    }
    var key = platform + ":" + sc.id;
    var cand = sc && activeCandidate(sc);
    if (!cand) return "";
    var shot = preferredShot(sc, toHours(sc.storyTime || sc.time), cand);
    var aim = cand.targetLnglat || sc.targetLnglat || cand.lnglat;
    var ctx = { cand: cand, shot: shot, sun: computeSunAt(toHours(sc.storyTime || sc.time), aim) };
    ctx.marks = landmarksOf(sc, cand);
    ctx.reverse = computeShotReverseShot(sc, cand, shot.az, ctx.marks);
    ctx.compiled = compileVisualPrompt({
      scene: sc, cand: cand, camAz: shot.az, sun: ctx.sun, city: currentCityName(), platform: platform,
      landmarks: ctx.marks, reverse: ctx.reverse,
    });
    if (!ctx) return "";
    var compiled = platform === state.promptPlatform
      ? ctx.compiled
      : compileVisualPrompt({
        scene: sc,
        cand: ctx.cand,
        camAz: ctx.shot.az,
        sun: ctx.sun,
        city: currentCityName(),
        platform: platform,
        landmarks: ctx.marks,
        reverse: ctx.reverse,
      });
    if (platform === "comfyui") {
      var pos = Object.prototype.hasOwnProperty.call(state.customPrompts, key)
        ? state.customPrompts[key]
        : compiled.positive;
      var neg = Object.prototype.hasOwnProperty.call(state.customPrompts, key + ":neg")
        ? state.customPrompts[key + ":neg"]
        : compiled.negative;
      return "Positive: " + pos + "\nNegative: " + neg;
    }
    if (Object.prototype.hasOwnProperty.call(state.customPrompts, key)) return state.customPrompts[key];
    return compiled.text;
  }

  function continuityCardHtml(sc) {
    var c = sc.continuity || {};
    var idx = -1;
    WS.scenes.forEach(function (item, i) { if (item.id === sc.id) idx = i; });
    var prev = idx > 0 ? WS.scenes[idx - 1] : null;
    if (!prev) {
      return '<div class="cont-card"><div class="cont-card-top"><span>同集连续性</span><em>开场锚点</em></div><p>' + esc(c.tone || "") + "</p></div>";
    }
    var story = edgeStory(prev, sc);
    var status = { risk: "检查转场", routed: "已查路线", unknown: "待核对", cut: "剧情切场" }[story.status];
    var light = story.light && story.light.label
      ? '<p class="cont-light' + (story.light.status === "warn" || story.light.status === "jump" ? " is-bad" : "") + '">☀ ' + esc(story.light.label) + "</p>" : "";
    return '<div class="cont-card' + (story.isErr ? ' is-bad' : '') + '"><div class="cont-card-top"><span>与上一场</span><em>' +
      esc(status) + '</em></div><p>' + esc(story.label) + '</p>' + light + '</div>';
  }

  function geoBag(sc) {
    var cand = sc && activeCandidate(sc);
    if (cand && cand.geoMeta && cand.geoMeta.district) return cand.geoMeta;
    return (sc && sc.geoMeta) || {};
  }

  function geoRelation(fromSc, toSc) {
    var ga = geoBag(fromSc);
    var gb = geoBag(toSc);
    var areasA = ga.businessAreas || [];
    var areasB = gb.businessAreas || [];
    var sameBiz = areasA.some(function (name) { return areasB.indexOf(name) >= 0; });
    var cross = !!(ga.district && gb.district && ga.district !== gb.district);
    var label = !ga.district && !gb.district ? "行政区未返回" : cross ? "跨行政区" : sameBiz ? "同商圈" : "同区跨商圈";
    return { label: label, crossDistrict: cross, sameBiz: sameBiz, districtA: ga.district || "", districtB: gb.district || "" };
  }

  function edgeStory(fromSc, toSc) {
    if (!fromSc || !toSc) {
      return { isErr: false, label: "", toLl: candLngLat(toSc || fromSc), km: 0, mins: 0, mode: "", geo: "", cosine: 0 };
    }
    var transition = transitionOf(toSc);
    if (transition === "cut") {
      return { isErr: false, skip: true, status: "cut", label: "剧情跳转，不要求连续步行", toLl: null, km: 0, mins: null, mode: "", geo: "", cosine: 0 };
    }
    if (fromSc.pendingLocation || toSc.pendingLocation) {
      return { isErr: false, skip: true, status: "unknown", label: "有场次待选景", toLl: toSc.pendingLocation ? null : candLngLat(toSc), km: 0, mins: 0, mode: "", geo: "", cosine: 0 };
    }
    var fromLl = candLngLat(fromSc);
    var toLl = candLngLat(toSc);
    var hit = comicRoads.get(routeKey(fromLl, toLl));
    var liveRoad = !!(hit && hit.status === "ok");
    var km = liveRoad ? hit.km : distKm(fromLl, toLl);
    var cosine = styleCosine(candidateMix(activeCandidate(fromSc), fromSc), candidateMix(activeCandidate(toSc), toSc));
    var geo = geoRelation(fromSc, toSc);
    var evidence = continuityEvidence({ previous: fromLl, current: toLl, route: hit, km: km, transition: transition, cosine: cosine });
    var light = lightEdge(fromSc, toSc, transition);
    return {
      isErr: evidence.status === "risk",
      status: evidence.status,
      reason: evidence.reason || "",
      label: mockText(evidence.label),
      toLl: toLl,
      km: km,
      mins: evidence.minutes,
      mode: liveRoad ? "步行" : "",
      geo: geo.label,
      cosine: cosine == null ? 0 : cosine,
      light: light,
      source: liveRoad ? hit.source : "straight-line",
    };
  }

  function sceneSunInfo(sc) {
    var cand = activeCandidate(sc);
    if (!cand) return null;
    var hour = toHours(sc.storyTime || sc.time);
    return { sun: computeSunAt(hour, comicTarget(sc, cand)), hour: hour, slot: sc.slot, indoor: !!cand.indoor };
  }

  function lightEdge(fromSc, toSc, transition) {
    var a = sceneSunInfo(fromSc);
    var b = sceneSunInfo(toSc);
    return lightContinuityCheck(a, b, transition);
  }

  function buildCanvasEdgesData() {
    var pos = ensureCanvasNodePos(false);
    var edges = [];
    for (var i = 0; i < WS.scenes.length - 1; i++) {
      var a = WS.scenes[i];
      var b = WS.scenes[i + 1];
      var pa = pos[a.id];
      var pb = pos[b.id];
      var x1 = pa.x + CANVAS_NODE_W;
      var y1 = pa.y + CANVAS_PORT_Y;
      var x2 = pb.x;
      var y2 = pb.y + CANVAS_PORT_Y;
      var dx = Math.max(54, Math.abs(x2 - x1) * 0.44);
      var d = "M " + f1(x1) + " " + f1(y1) + " C " + f1(x1 + dx) + " " + f1(y1) + ", " + f1(x2 - dx) + " " + f1(y2) + ", " + f1(x2) + " " + f1(y2);
      var mx = (x1 + x2) / 2;
      var my = (y1 + y2) / 2;
      var story = edgeStory(a, b);
      edges.push({ from: a.id, to: b.id, d: d, mx: mx, my: my, isErr: story.isErr, skip: !!story.skip, status: story.status, label: story.label });
    }
    return edges;
  }

  function renderCanvasEdgesInto(svgEl, badgesEl) {
    if (!svgEl || !badgesEl) return;
    var edges = buildCanvasEdgesData();
    var svgParts = [
      "<defs>" +
      '<marker id="edgeArrowOk" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
      '<path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill="#10b981"/></marker>' +
      '<marker id="edgeArrowErr" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
      '<path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill="#ef4444"/></marker>' +
      '<marker id="edgeArrowSkip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">' +
      '<path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill="#94a3b8"/></marker>' +
      "</defs>",
    ];
    var badgeParts = [];

    edges.forEach(function (ed) {
      if (ed.skip) {
        // 切场、待选景没有步行路线，用灰色虚线保留叙事顺序，不和已查路线的绿线混淆
        svgParts.push('<path d="' + ed.d + '" fill="none" stroke="#94a3b8" stroke-width="2" stroke-dasharray="5 6" marker-end="url(#edgeArrowSkip)"/>');
        badgeParts.push(
          '<div class="edge-badge edge-badge--skip" title="' + esc(ed.label) + '" style="left:' + f1(ed.mx) + "px;top:" + f1(ed.my) + 'px;">' +
          "<span>" + (ed.status === "cut" ? "切场 · 不查步行" : "待选景") + "</span></div>"
        );
        return;
      }
      if (ed.isErr) {
        svgParts.push(
          '<path d="' + ed.d + '" fill="none" stroke="rgba(239,68,68,0.16)" stroke-width="8" stroke-linecap="round"/>' +
          '<path class="canvas-edge--err" d="' + ed.d + '" fill="none" stroke="#ef4444" stroke-width="2.6" stroke-dasharray="7 5" marker-end="url(#edgeArrowErr)"/>'
        );
        badgeParts.push(
          '<div class="edge-badge edge-badge--err" style="left:' + f1(ed.mx) + "px;top:" + f1(ed.my) + 'px;">' +
          '<span class="edge-badge-row"><span class="edge-badge-dot"></span><span>' + esc(ed.label) + "</span></span>" +
          '<button type="button" class="alert-fix-btn" data-canvas-fix="' + esc(ed.to) + '">查找更近候选</button></div>'
        );
      } else {
        svgParts.push(
          '<path d="' + ed.d + '" fill="none" stroke="rgba(16,185,129,0.14)" stroke-width="7" stroke-linecap="round"/>' +
          '<path d="' + ed.d + '" fill="none" stroke="#10b981" stroke-width="2.4" marker-end="url(#edgeArrowOk)"/>'
        );
        badgeParts.push(
          '<div class="edge-badge" style="left:' + f1(ed.mx) + "px;top:" + f1(ed.my) + 'px;">' +
          '<span class="edge-badge-dot"></span><span>' + esc(ed.label) + "</span></div>"
        );
      }
    });

    svgEl.innerHTML = svgParts.join("");
    badgesEl.innerHTML = badgeParts.join("");
    badgesEl.querySelectorAll("[data-canvas-fix]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        fixContinuity(btn.getAttribute("data-canvas-fix"));
      });
    });
  }

  function buildMinimapSvg() {
    var parts = [];
    var pts = [];
    WS.scenes.forEach(function (sc) {
      if (!sc.pendingLocation) pts.push(candLngLat(sc));
    });
    if (!pts.length) pts.push(projectCentroid());
    var minLng = 180;
    var maxLng = -180;
    var minLat = 90;
    var maxLat = -90;
    pts.forEach(function (ll) {
      minLng = Math.min(minLng, ll[0]); maxLng = Math.max(maxLng, ll[0]);
      minLat = Math.min(minLat, ll[1]); maxLat = Math.max(maxLat, ll[1]);
    });
    if (minLng > maxLng) { minLng = 0; maxLng = 1; minLat = 0; maxLat = 1; }
    var padLng = Math.max(0.004, (maxLng - minLng) * 0.18);
    var padLat = Math.max(0.003, (maxLat - minLat) * 0.18);
    minLng -= padLng; maxLng += padLng; minLat -= padLat; maxLat += padLat;
    function miniProject(ll) {
      return [
        ((ll[0] - minLng) / (maxLng - minLng)) * 360,
        (1 - (ll[1] - minLat) / (maxLat - minLat)) * 220,
      ];
    }

    for (var mi = 0; mi < WS.scenes.length - 1; mi++) {
      var storyMini = edgeStory(WS.scenes[mi], WS.scenes[mi + 1]);
      if (storyMini.status === "cut" && !WS.scenes[mi].pendingLocation && !WS.scenes[mi + 1].pendingLocation) {
        parts.push('<path d="' + curveD(miniProject(candLngLat(WS.scenes[mi])), miniProject(candLngLat(WS.scenes[mi + 1]))) +
          '" stroke="#94a3b8" stroke-width="3" fill="none" stroke-linecap="round" stroke-dasharray="6 7"/>');
        continue;
      }
      if (storyMini.skip || !storyMini.toLl) continue;
      var d = curveD(miniProject(candLngLat(WS.scenes[mi])), miniProject(storyMini.toLl));
      var stroke = storyMini.isErr ? "#ef4444" : "#10b981";
      parts.push('<path d="' + d + '" stroke="#ffffff" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.9"/>');
      parts.push('<path d="' + d + '" stroke="' + stroke + '" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"' + (storyMini.isErr ? ' stroke-dasharray="9 7"' : "") + "/>");
      if (storyMini.isErr) {
        var errPt = miniProject(storyMini.toLl);
        parts.push('<circle cx="' + f1(errPt[0]) + '" cy="' + f1(errPt[1]) + '" r="8" fill="#ef4444" stroke="#ffffff" stroke-width="2.5"/>');
      }
    }

    var activeSc = getScene(state.activeSceneId);
    if (!activeSc || activeSc.pendingLocation) {
      activeSc = WS.scenes.filter(function (sc) { return !sc.pendingLocation; })[0] || WS.scenes[0];
    }
    var activeCand = activeCandidate(activeSc);
    var activePt = miniProject(candLngLat(activeSc, activeCand));
    var activeAz = cameraAzimuth(activeSc, activeCand);
    var rad1 = ((activeAz - 26) * Math.PI) / 180;
    var rad2 = ((activeAz + 26) * Math.PI) / 180;
    var coneR = 28;
    parts.push(
      '<path d="M ' + f1(activePt[0]) + " " + f1(activePt[1]) +
      " L " + f1(activePt[0] + Math.sin(rad1) * coneR) + " " + f1(activePt[1] - Math.cos(rad1) * coneR) +
      " L " + f1(activePt[0] + Math.sin(rad2) * coneR) + " " + f1(activePt[1] - Math.cos(rad2) * coneR) +
      ' Z" fill="rgba(79,70,229,0.24)" stroke="#4f46e5" stroke-width="2"/>'
    );

    WS.scenes.forEach(function (sc, idx) {
      if (sc.pendingLocation) return;
      var p = miniProject(candLngLat(sc));
      var isActive = sc.id === state.activeSceneId;
      var incoming = idx ? edgeStory(WS.scenes[idx - 1], sc) : null;
      var isErr = !!(incoming && incoming.isErr);
      var fill = isErr ? "#ef4444" : sc.color;
      parts.push(
        '<g class="minimap-spot" data-minimap-scene="' + sc.id + '">' +
        (isActive ? '<circle cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="18" fill="' + fill + '" opacity="0.22"/>' : "") +
        '<circle class="minimap-dot" cx="' + f1(p[0]) + '" cy="' + f1(p[1]) + '" r="' + (isActive ? 12 : 9.5) + '" fill="' + fill + '" stroke="#ffffff" stroke-width="3"/>' +
        '<text x="' + f1(p[0]) + '" y="' + f1(p[1] + 4) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#ffffff" font-family="SF Mono, sans-serif">' + sc.no + "</text>" +
        "</g>"
      );
    });

    return '<svg class="minimap-svg" id="canvasMinimapSvg" viewBox="0 0 360 220" preserveAspectRatio="xMidYMid meet">' + parts.join("") + "</svg>";
  }

  function applyCanvasWorldTransform(animate) {
    var worldEl = document.getElementById("canvasWorld");
    var pctEl = document.getElementById("canvasZoomPct");
    if (worldEl) {
      worldEl.style.transition = animate ? "transform 0.32s cubic-bezier(0.22, 1, 0.36, 1)" : "none";
      worldEl.style.transform =
        "translate(" + f1(state.canvasPanX) + "px, " + f1(state.canvasPanY) + "px) scale(" + state.canvasZoom.toFixed(3) + ")";
    }
    if (pctEl) pctEl.textContent = Math.round(state.canvasZoom * 100) + "%";
  }

  // 右侧面板盖住的那一段画布，适配和聚焦时要扣掉；窄屏时面板在底部
  function dockReserve() {
    var dock = document.getElementById("sceneMasterDock");
    return dock && window.innerWidth > 900 ? dock.offsetWidth + 24 : 0;
  }

  function fitCanvas(animate) {
    var vp = document.getElementById("canvasViewport");
    if (!vp) return;
    var pos = ensureCanvasNodePos(false);
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    WS.scenes.forEach(function (sc) {
      var p = pos[sc.id];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x + CANVAS_NODE_W > maxX) maxX = p.x + CANVAS_NODE_W;
      if (p.y + 340 > maxY) maxY = p.y + 340;
    });
    var vw = vp.clientWidth || 1100;
    var vh = vp.clientHeight || 620;
    var contentW = Math.max(300, maxX - minX);
    var contentH = Math.max(300, maxY - minY);
    var usableH = Math.max(260, vh - 220);
    var usableW = vw - dockReserve();
    var scale = Math.min((usableW - 40) / contentW, (usableH - 24) / contentH);
    scale = Math.max(CANVAS_MIN_ZOOM, Math.min(0.96, scale));
    state.canvasZoom = scale;
    state.canvasPanX = (usableW - contentW * scale) / 2 - minX * scale;
    state.canvasPanY = Math.max(20, (usableH - contentH * scale) / 2 - minY * scale);
    state.canvasInited = true;
    applyCanvasWorldTransform(!!animate);
  }

  function focusCanvasNode(sceneId) {
    state.activeSceneId = sceneId;
    var sc = getScene(sceneId);
    state.scrubHour = toHours(sc.time);
    document.querySelectorAll(".shot-node").forEach(function (el) {
      el.classList.toggle("is-active", el.getAttribute("data-node-id") === sceneId);
    });
    var miniHost = document.getElementById("canvasMinimapBody");
    if (miniHost) {
      miniHost.innerHTML = buildMinimapSvg();
      bindMinimapEvents(miniHost);
    }
    var vp = document.getElementById("canvasViewport");
    var pos = ensureCanvasNodePos(false)[sceneId];
    if (vp && pos) {
      var sx = state.canvasPanX + pos.x * state.canvasZoom;
      var ex = sx + CANVAS_NODE_W * state.canvasZoom;
      var usableW = vp.clientWidth - dockReserve();
      if (sx < 16 || ex > usableW - 16) {
        state.canvasPanX = (usableW - CANVAS_NODE_W * state.canvasZoom) / 2 - pos.x * state.canvasZoom;
        applyCanvasWorldTransform(true);
      }
    }
    var dock = document.getElementById("sceneMasterDock");
    if (dock && vp) {
      dock.outerHTML = renderSpatialDock();
      bindSpatialDock(vp);
    }
    if (state.traceOpen) renderTraceDrawer();
  }

  function bindMinimapEvents(miniHost) {
    miniHost.querySelectorAll("[data-minimap-scene]").forEach(function (g) {
      g.addEventListener("click", function (e) {
        e.stopPropagation();
        focusCanvasNode(g.getAttribute("data-minimap-scene"));
      });
    });
  }

  function comicCandButtons(sc) {
    var idx = WS.scenes.indexOf(sc);
    var prev = idx > 0 ? WS.scenes[idx - 1] : null;
    var onIdx = comicPickIndex(sc);
    var rows = sc.candidates.map(function (c, ci) {
      var pack = scoredCandidate(sc, c, prev);
      return { ci: ci, c: c, score: pack.score, parts: pack.parts, risks: pack.risks || [] };
    }).sort(function (a, b) { return b.score - a.score; });
    return rows.map(function (row) {
      var tags = row.parts.slice(0, 2).join(" · ");
      var risk = row.risks.length ? " · ⚠ " + row.risks[0] : "";
      var sub = row.c.styleCosine != null ? "同风貌 " + Math.round(row.c.styleCosine * 100) + "%" : tags;
      return '<button type="button" class="node-cand' + (row.ci === onIdx ? " is-on" : "") + (row.risks.length ? " has-risk" : "") +
        '" data-node-cand="' + esc(sc.id) + '" data-node-cand-idx="' + row.ci + '" title="' +
        esc(row.parts.join("；") + (row.risks.length ? "。风险：" + row.risks.join("；") : "")) + '">' +
        esc(row.c.name) + " <small>" + esc(sub + risk) + "</small></button>";
    }).join("");
  }

  function comicWeightBar() {
    var w = state.comicWeights;
    var keys = [
      { id: "open", label: "开阔构图" },
      { id: "style", label: "风貌浓度" },
      { id: "visit", label: "巡礼逛吃" },
      { id: "continuity", label: "同集连贯" },
    ];
    var sliders = state.comicWeightsOpen
      ? '<div class="comic-weight-sliders">' + keys.map(function (item) {
        return '<label>' + item.label +
          '<input type="range" min="0" max="60" data-cw="' + item.id + '" value="' + w[item.id] + '">' +
          "<b data-cw-val=\"" + item.id + "\">" + w[item.id] + "</b></label>";
      }).join("") + "</div>"
      : "";
    return '<div class="comic-weight-bar">' +
      '<button type="button" id="comicWeightToggle">出片权重 ' + w.open + "/" + w.style + "/" + w.visit + "/" + w.continuity + "</button>" +
      "<span>开阔构图 · 风貌浓度 · 巡礼逛吃 · 同集连贯</span>" +
      sliders +
      "</div>";
  }

  function currentProjectKey() {
    return projectKeyOf({ scriptText: WS.project.city + "\n" + state.resultScript });
  }

  function findSavedMaster(scene, key) {
    var match = matchMaster(state.masterRecords, scene, key);
    if (match || !state.resultScript || !scene.candidates.length) return match;
    var legacyKey = projectKeyOf({ scriptText: state.resultScript });
    var legacy = matchMaster(state.masterRecords, scene, legacyKey);
    return legacy && legacy.place && scene.candidates.some(function (c) {
      return c.poiId && c.poiId === legacy.place.poiId && distKm(c.lnglat, [legacy.place.lng, legacy.place.lat]) < 0.1;
    }) ? legacy : null;
  }

  function persistMaster(master) {
    if (!master) return;
    var key = master.projectKey + "\n" + master.sceneId;
    state.masterRecords = state.masterRecords.filter(function (row) {
      return row.projectKey + "\n" + row.sceneId !== key;
    });
    state.masterRecords.push(JSON.parse(JSON.stringify(master)));
    if (state.masterStore) state.masterStore.putMeta(master).catch(function () {});
  }

  function persistBlob(id, dataUrl) {
    state.blobs[id] = dataUrl;
    if (state.masterStore) state.masterStore.putBlob(id, dataUrl).catch(function () {});
  }

  function reattachMasters() {
    var key = currentProjectKey();
    WS.scenes.forEach(function (scene) {
      var existing = state.masters[scene.id];
      if (existing && existing.projectKey === key) return;
      var saved = findSavedMaster(scene, key);
      if (!saved) return;
      var copy = JSON.parse(JSON.stringify(saved));
      if (copy.sceneId !== scene.id && state.masterStore) state.masterStore.deleteMeta(key, copy.sceneId).catch(function () {});
      copy.sceneId = scene.id;
      copy.projectKey = key;
      state.masters[scene.id] = copy;
      var locked = scene.candidates.findIndex(function (c) { return candidateKey(c) === copy.lockedCandidateId; });
      if (locked >= 0) scene.comicCandidate = locked;
      persistMaster(copy);
    });
  }

  function ensureMaster(scene) {
    var key = currentProjectKey();
    var existing = state.masters[scene.id];
    if (existing && existing.projectKey === key) return existing;
    var saved = findSavedMaster(scene, key);
    var master = saved ? JSON.parse(JSON.stringify(saved)) : createMaster(scene, key);
    if (saved && saved.sceneId !== scene.id && state.masterStore) state.masterStore.deleteMeta(key, saved.sceneId).catch(function () {});
    master.sceneId = scene.id;
    master.projectKey = key;
    state.masters[scene.id] = master;
    return master;
  }

  function cameraKeyOf(scene, cand) {
    if (!scene || !cand) return "";
    var shot = preferredShot(scene, toHours(scene.storyTime || scene.time), cand);
    return (shot.name || "机位") + ":" + shot.az;
  }

  function commitMaster(scene, action, rerender) {
    var result = applyMasterEdit(ensureMaster(scene), action);
    if (result.error) {
      showToast(result.error);
      return null;
    }
    state.masters[scene.id] = result.master;
    persistMaster(state.masters[scene.id]);
    if (action.type === "set-spatial" || action.type === "confirm-stand" || action.type === "set-publish" || action.type === "lock-candidate" || action.type === "set-stand") {
      state.personalMap = null;
    }
    if (rerender && (state.tab === "assets" || state.tab === "publish")) renderPanel(false);
    return state.masters[scene.id];
  }

  function readImageFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\//.test(file.type || "")) {
        reject(new Error("请上传图片"));
        return;
      }
      if (file.size > 4 * 1024 * 1024) {
        reject(new Error("图片请小于 4MB"));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result || "")); };
      reader.onerror = function () { reject(new Error("没有读到图片")); };
      reader.readAsDataURL(file);
    });
  }

  function loadHtmlImage(src, cors) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      if (cors) img.crossOrigin = "anonymous";
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("图片没有打开")); };
      img.src = src;
    });
  }

  function qrImage(text) {
    var svg = buildQrSvg(text);
    if (!svg || svg.indexOf("<rect x=") < 0) return Promise.reject(new Error("二维码没有生成"));
    return loadHtmlImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
  }

  function downloadDataUrl(filename, url) {
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // 漫剧观众端路线：每个场景一个景点，加上景点 800m 内顺路的吃住。景点只要有真实高德编号就默认公开原型。
  function publishStops() {
    if (state.projectMode !== "comic") return { source: "schedule", stops: audienceStops(getPlan()), note: "" };
    var merchants = (state.liveMerchants && state.liveMerchants.length) ? state.liveMerchants : [];
    var stops = [];
    WS.scenes.forEach(function (scene) {
      var row = comicPublication(scene);
      if (!row || !row.card) return;
      var point = row.card.mapPoint;
      stops.push(Object.assign({}, point, {
        kind: "scene", scriptNo: scene.scriptNo, caption: row.card.mapCaption,
        verified: poiVerified(point.poiId),
      }));
      merchants.forEach(function (m) {
        if (m.bind !== scene.id || !m.ll || distKm(m.ll, row.ctx.cand.lnglat) > 0.8) return;
        stops.push({
          kind: "shop", name: m.name, poiId: m.poiId || "", verified: poiVerified(m.poiId), ll: m.ll,
          scriptNo: scene.scriptNo, caption: "顺路 · " + m.category + (m.rating ? " · ★" + m.rating : ""),
        });
      });
    });
    stops.sort(function (a, b) { return a.scriptNo - b.scriptNo; });
    return { source: "confirmed", stops: stops, note: "专属地图收录公开的取景地和顺路吃住，只写入有高德编号的 POI。" };
  }

  function comicPublication(scene) {
    var ctx = shotContext(scene);
    if (!ctx) return null;
    var master = ensureMaster(scene);
    var data = master.spatial || {};
    var saved = data.publication;
    var record = saved && saved.placeKey === publicationPlaceKey(ctx) ? saved : null;
    var real = poiVerified(ctx.cand.poiId);
    // 有真实高德编号的取景地默认公开原型；没有编号（内置样例）默认不公开，需要人工选
    var mode = record ? record.mode : (real ? "prototype" : "private");
    var canUseStand = !!(record && record.cameraKey === ctx.cameraKey && !ctx.cand.indoor);
    var place = { name: ctx.cand.name, ll: ctx.cand.lnglat, poiId: ctx.cand.poiId };
    var stand = { name: ctx.shot.name || ctx.cand.name, ll: ctx.shot.ll, heading: ctx.shot.az, poiId: ctx.shot.poiId };
    return {
      ctx: ctx, real: real, defaulted: !record, mode: mode,
      card: spatialCheckin({ place: place, stand: stand, mode: mode, canUseStand: canUseStand }),
    };
  }

  function publicationPlaceKey(ctx) {
    return [candidateKey(ctx.cand), ctx.cand.lnglat.join(",")].join("|");
  }

  var merchantSig = "";
  function ensureComicMerchants() {
    var sig = WS.scenes.map(function (sc) {
      var cand = activeCandidate(sc);
      return sc.id + ":" + (cand ? candidateKey(cand) : "");
    }).join("|");
    if (merchantSig === sig) return;
    merchantSig = sig;
    Promise.resolve(amapScriptReady).then(function () {
      return fetchNearbyMerchants(currentCityName(), WS.scenes.filter(function (sc) { return !sc.pendingLocation; }), comicPickIndex);
    }).then(function (shops) {
      if (merchantSig !== sig) return;
      state.liveMerchants = shops || [];
      state.personalMap = null;
      if (state.tab === "publish") renderPanel(false);
    }).catch(function () {
      if (merchantSig === sig) state.liveMerchants = [];
    });
  }

  // 巡礼路线概览：总步行、顺路吃住数量，直接回答“值不值得为这部剧去一趟”
  function tourSummary() {
    var rows = WS.scenes.map(function (sc) { return { sc: sc, row: comicPublication(sc) }; }).filter(function (item) { return item.row && item.row.card; });
    var km = 0;
    var mins = 0;
    var routed = 0;
    for (var i = 1; i < rows.length; i++) {
      var a = rows[i - 1].row.ctx.cand.lnglat;
      var b = rows[i].row.ctx.cand.lnglat;
      var hit = comicRoads.get(routeKey(a, b));
      if (hit && hit.status === "ok") { km += hit.km; mins += hit.minutes; routed += 1; }
      else km += distKm(a, b);
    }
    var shops = publishStops().stops.filter(function (s) { return s.kind === "shop"; });
    return {
      count: rows.length, km: km, mins: mins, routed: routed, legs: Math.max(0, rows.length - 1),
      food: shops.filter(function (s) { return /餐/.test(s.caption); }).length,
      stay: shops.filter(function (s) { return /酒店|住/.test(s.caption); }).length,
    };
  }

  // 四维剧后承接：餐饮 / 住宿 / 公共交通 / 停车与公厕。样例没有四维数据时只显示等级
  function capacityDimsText(cand) {
    var logi = cand && cand.logistics;
    if (!logi || !logi.capacityDims) return "";
    return logi.capacityDims.map(function (row) { return row.label + " " + row.score + "/" + row.max + "：" + row.text; }).join("\n");
  }

  function capacityTraceText(cand) {
    var logi = cand && cand.logistics;
    if (!logi || !Number.isFinite(logi.capacityScore)) return "";
    return " · 承接 " + logi.capacityScore + "/100（" + logi.capacity + "）" +
      logi.capacityDims.map(function (row) { return " " + row.label + row.score; }).join("");
  }

  function capacityAdviceHtml(cand) {
    var logi = cand && cand.logistics;
    var tips = (logi && logi.capacityAdvice) || [];
    if (!tips.length) return "";
    return '<div class="cap-advice"><b>文旅导流建议</b>' + tips.map(function (text) { return "<p>" + esc(text) + "</p>"; }).join("") + "</div>";
  }

  function capacityBadge(cand) {
    var logi = cand && cand.logistics;
    var cap = logi && logi.capacity ? String(logi.capacity) : "";
    if (!cap) return "";
    var tone = cap.indexOf("A") === 0 ? "ok" : cap.indexOf("B") === 0 ? "mid" : "low";
    var title = Number.isFinite(logi.capacityScore)
      ? "剧后承接 " + logi.capacityScore + "/100\n" + capacityDimsText(cand)
      : "500m 内餐饮、住宿、停车的综合承接度";
    if (logi.sample) title += "\n内置样例示意值，联网检索后替换为高德真实数据";
    var score = Number.isFinite(logi.capacityScore) ? " · " + logi.capacityScore : "";
    return '<span class="cap-badge cap-badge--' + tone + '" title="' + esc(title) + '">承接 ' + esc(cap) + score + "</span>";
  }

  function freshTourPage() {
    var tp = state.tourPage;
    if (!tp || tp.sig !== selectionSig()) return null;
    return tp;
  }

  function buildCurrentTourPayload() {
    var pub = publishStops();
    var tour = tourSummary();
    var map = freshPersonalMap();
    var tp = freshTourPage();
    var stops = WS.scenes.map(function (sc) {
      var row = comicPublication(sc);
      if (!row || !row.card) return null;
      var ctx = row.ctx;
      var shops = pub.stops.filter(function (s) { return s.kind === "shop" && s.scriptNo === sc.scriptNo; }).map(function (s) {
        var rMatch = String(s.caption || "").match(/★([0-9.]+)/);
        return {
          name: s.name,
          category: s.caption.indexOf("酒店") >= 0 ? "住宿" : "餐饮",
          rating: rMatch ? rMatch[1] : "",
          meters: Math.round(distKm(s.ll, ctx.cand.lnglat) * 1000),
          navUrl: amapNavUri(s.ll, s.name),
        };
      });
      var frame = frameUrlOf(ensureMaster(sc));
      var realImg = frame || selectedPhoto(ctx.cand) || "";
      return {
        sceneNo: sc.scriptNo,
        name: ctx.cand.name,
        beat: sc.beat || sc.mood || "",
        lightLine: ctx.light ? (sc.storyTime || sc.time) + " · " + ctx.light : "",
        standLine: row.card.standLine,
        capacityGrade: ctx.cand.logistics && ctx.cand.logistics.capacity || "",
        capacityScore: ctx.cand.logistics && ctx.cand.logistics.capacityScore || 0,
        capacityAdvice: ctx.cand.logistics && ctx.cand.logistics.capacityAdvice || [],
        imageUrl: realImg,
        navUrl: row.card.nav,
        navLabel: row.card.navLabel,
        shops: shops,
      };
    }).filter(Boolean);
    return buildTourPayload({
      title: WS.project.title,
      city: currentCityName(),
      totalKm: tour.km,
      totalWalkMins: tour.routed === tour.legs && tour.legs ? Math.round(tour.mins) : 0,
      routedLegs: tour.routed,
      totalLegs: tour.legs,
      foodCount: tour.food,
      stayCount: tour.stay,
      personalMapLink: map && map.status === "ready" ? map.link : "",
      tourPageUrl: tp && tp.status === "ready" ? tp.url : "",
      stops: stops,
    });
  }

  function renderTourOverviewDataUrl(payload) {
    var qr = pickOverviewQr(payload);
    var qrPromise = qr.url ? qrImage(qr.url).catch(function () { return null; }) : Promise.resolve(null);
    return qrPromise.then(function (qrImg) {
      var canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1920;
      drawTourOverviewPoster(canvas.getContext("2d"), payload, qrImg);
      return canvas.toDataURL("image/png");
    });
  }

  function createLiveTourPage() {
    var payload = buildCurrentTourPayload();
    if (!payload.stops.length) {
      showToast("还没有公开的取景地，无法生成巡礼卡片页");
      return;
    }
    var sig = selectionSig();
    var pending = { status: "loading", sig: sig };
    state.tourPage = pending;
    renderPanel(false);
    var base = String(backendBase() || "").replace(/\/+$/, "");
    fetch(base + "/api/tour", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(function (res) {
      return res.json().then(function (body) { return { ok: res.ok, body: body }; });
    }).then(function (pack) {
      if (state.tourPage !== pending || sig !== selectionSig()) return;
      if (pack.ok && pack.body && pack.body.ok && pack.body.path) {
        var origin = base || window.location.origin;
        state.tourPage = { status: "ready", url: origin + pack.body.path, path: pack.body.path, sig: sig };
        showToast("轻量巡礼卡片页已生成，可扫码直接打开");
      } else {
        state.tourPage = { status: "error", error: (pack.body && pack.body.error) || "生成巡礼页失败", sig: sig };
        showToast("巡礼卡片页生成失败，仍可下载离线宣发包");
      }
      renderPanel(false);
    }).catch(function () {
      if (state.tourPage !== pending || sig !== selectionSig()) return;
      state.tourPage = { status: "error", error: "本机 Go 服务未连上，可下载宣发包内的离线 tour-card.html", sig: sig };
      renderPanel(false);
      showToast("本机服务未连上，可改用离线宣发物料包");
    });
  }

  function renderComicPublish() {
    ensureComicMerchants();
    var pub = publishStops();
    var official = pub.stops.filter(function (s) { return s.verified; });
    var map = freshPersonalMap();
    var tp = freshTourPage();
    var tour = tourSummary();
    var payload = buildCurrentTourPayload();
    var rows = WS.scenes.map(function (scene) {
      var row = comicPublication(scene);
      var card = row && row.card;
      var id = esc(scene.id);
      if (!row) return '<article class="checkin-scene"><h3>第 ' + scene.scriptNo + ' 场 · ' + esc(scene.name) + '</h3><p class="master-muted">这场还没有落到地点，先回画布选景。</p></article>';
      var frame = frameUrlOf(ensureMaster(scene));
      var shots = pub.stops.filter(function (s) { return s.kind === "shop" && s.scriptNo === scene.scriptNo; });
      var modeBtn = function (mode, label) {
        return '<button type="button" class="' + (row.mode === mode ? "is-on" : "") + '" data-space-publish="' + id + '" data-space-mode="' + mode + '">' + label + "</button>";
      };
      return '<article class="checkin-scene"><h3>第 ' + scene.scriptNo + ' 场 · ' + esc(row.ctx.cand.name) + " " + capacityBadge(row.ctx.cand) + '</h3>' +
        (frame ? '<img class="master-ref" alt="漫剧画面" src="' + esc(frame) + '"/>' : "") +
        '<p class="master-muted">' + esc(scene.beat || "") + "</p>" +
        capacityAdviceHtml(row.ctx.cand) +
        (row.real ? "" : '<p class="master-warn">这是内置样例点位，没有高德编号，默认不公开。运行一次实时召回后即可默认公开。</p>') +
        '<div class="shot-pack-actions">' + modeBtn("prototype", "公开取景地") +
        (!row.ctx.cand.indoor && row.ctx.shot.name ? '<button type="button" data-space-verify="' + id + '">核对站位升级</button>' : "") +
        modeBtn("private", "不公开") + "</div>" +
        '<div class="space-verify" hidden data-space-confirm-box="' + id + '">' +
        '<p class="master-muted">' + esc(row.ctx.shot.name + " · " + row.ctx.shot.ll.map(function (v) { return v.toFixed(5); }).join(", ") +
          " · 朝 " + row.ctx.shot.az + "°" + (row.ctx.shot.fallback ? " · 地图估算" : "")) + "</p>" +
        '<button type="button" data-space-publish="' + id + '" data-space-mode="replica">我已核实游客能到，站位和画面对得上</button></div>' +
        (card ? '<p class="master-muted">' + esc(card.headline + (card.disclaimer ? " · " + card.disclaimer : "") + (row.defaulted && row.real ? " · 默认公开，可随时改为不公开" : "")) + "</p>" +
          (shots.length ? '<p class="master-muted">顺路：' + esc(shots.map(function (s) { return s.name; }).slice(0, 3).join("、")) + "</p>" : "") +
          '<div class="shot-pack-actions"><a class="uri-btn" target="_blank" rel="noopener" href="' + esc(card.nav) + '">' +
          esc(card.navLabel) + '</a><button type="button" data-space-card="' + id + '">下载打卡海报</button></div>'
          : '<p class="master-muted">未公开，不会写入路线或海报。</p>') + "</article>";
    }).join("");
    var summary = '<div class="tour-summary"><strong>巡礼路线 · ' + tour.count + ' 个取景地' +
      (payload.overallGrade ? ' · 整体承接 ' + esc(payload.overallGrade) + (payload.overallScore ? ' (' + payload.overallScore + '/100)' : '') : '') + '</strong><span>' +
      "全程约 " + tour.km.toFixed(1) + " km" + (tour.routed === tour.legs && tour.legs ? "，" + mockText("高德步行") + "约 " + Math.round(tour.mins) + " 分钟" : "（含直线估算）") +
      " · 顺路餐饮 " + tour.food + " 家 · 酒店 " + tour.stay + " 家</span></div>";
    return '<div class="p-head"><div><span class="p-kicker">AI 漫剧 · 高德导航</span><h1 class="p-title">剧后打卡与文旅宣发</h1>' +
      '<p class="p-sub">有高德编号的取景地默认公开。支持一键生成可扫码巡礼卡片页、全剧路线总览长图、高德专属地图与小红书/公众号宣发物料包。</p></div>' +
      '<button type="button" class="modal-close" id="closePublishBtn" aria-label="返回工作台">×</button></div>' +
      '<div class="wide-box checkin-box"><div class="wide-box-title"><span>文旅宣发闭环 · 小红书 / 公众号物料包</span><span>整剧总览 + 扫码巡礼页</span></div>' +
      summary +
      '<p class="master-muted">总览长图主二维码优先使用高德专属地图；未生成时自动回落到巡礼卡片页或首站步行导航。</p>' +
      (tp && tp.status === "ready" ? '<p><a class="uri-btn" target="_blank" rel="noopener" href="' + esc(tp.url) + '">打开轻量巡礼卡片页 ↗</a></p>' +
        '<div class="space-map-qr">' + buildQrSvg(tp.url) + '</div>' : '') +
      (tp && tp.status === "error" ? '<p class="master-warn">' + esc(tp.error) + '</p>' : '') +
      '<div class="shot-pack-actions">' +
      '<button type="button" id="makeTourPageBtn"' + (!payload.stops.length || (tp && tp.status === "loading") ? ' disabled' : '') + '>' +
      (tp && tp.status === "loading" ? '正在生成巡礼页…' : tp && tp.status === "ready" ? '刷新可扫码巡礼页' : '生成可扫码巡礼页') + '</button>' +
      '<button type="button" id="downloadOverviewPosterBtn"' + (!payload.stops.length ? ' disabled' : '') + '>下载总览宣发长图</button>' +
      '<button type="button" id="downloadPromoKitZip"' + (!payload.stops.length ? ' disabled' : '') + '>一键下载文旅宣发物料包 ZIP</button>' +
      '</div></div>' +
      '<div class="wide-box checkin-box"><div class="wide-box-title"><span>观众分场打卡海报</span><span>按剧情场次</span></div>' +
      rows +
      '<div class="shot-pack-actions"><button type="button" id="downloadPosterZip">下载全部分场海报</button></div></div>' +
      '<div class="wide-box"><div class="wide-box-title"><span>高德专属地图（可选）</span></div>' +
      '<p class="master-muted">' + official.length + ' 个公开点位可纳入专属地图（含顺路吃住）。没有独立编号的站位，地图使用取景地的编号和坐标。</p>' +
      '<p class="master-muted">生成整张地图需本机服务和高德 Web 服务 Key，前端单点导航不依赖它们。</p>' +
      (map && map.status === "ready" ? '<p><a class="uri-btn" target="_blank" rel="noopener" href="' + esc(map.link) + '">打开高德专属地图</a></p>' +
        '<div class="space-map-qr">' + (/^https?:\/\/.+\.(png|jpe?g|webp)(\?|$)/i.test(map.link)
          ? '<img alt="高德专属地图二维码" src="' + esc(map.link) + '">' : buildQrSvg(map.link)) + '</div>' : '') +
      (map && map.status === "error" ? '<p class="master-warn">' + esc(map.error) + '；单点导航仍可用。</p>' : '') +
      '<div class="shot-pack-actions"><button type="button" id="makePersonalMapBtn"' +
      (official.length < 2 || (map && map.status === "loading") ? ' disabled' : '') + '>' +
      (map && map.status === "loading" ? '正在申请…' : '通过本机服务生成') + '</button>' +
      '<button type="button" data-copy-map-schema="1"' + (official.length ? '' : ' disabled') + '>复制专属地图参数</button>' +
      '<button type="button" data-dl-assets="1">下载空间分镜包</button></div></div>';
  }

  // 传播级打卡海报：漫剧成片 > 高德 3D 机位 > POI 照片 > 构图引导图
  function renderComicPoster(sc) {
    var row = comicPublication(sc);
    if (!row || !row.card) return Promise.reject(new Error("这一场没有公开，不生成海报"));
    var ctx = row.ctx;
    var master = ensureMaster(sc);
    var frameId = master.spatial && master.spatial.frameId;
    var sources = [];
    if (frameId && state.blobs[frameId]) sources.push({ src: state.blobs[frameId], label: "漫剧画面" });
    var shot3d = state.spatialCaptures[captureKey(sc, ctx)];
    if (shot3d) sources.push({ src: shot3d, label: "高德 3D 机位 · 非实景" });
    var realPhoto = posterImageSrc(selectedPhoto(ctx.cand));
    if (realPhoto) sources.push({ src: realPhoto, label: "高德 POI 照片", cors: true });
    var plate = guidePlate(sc, ctx);
    if (plate && plate !== shot3d) sources.push({ src: plate, label: "机位示意图 · 非实景" });
    var shops = publishStops().stops.filter(function (s) { return s.kind === "shop" && s.scriptNo === sc.scriptNo; }).slice(0, 3).map(function (s) {
      var rMatch = String(s.caption || "").match(/★([0-9.]+)/);
      return { name: s.name, category: s.caption.indexOf("酒店") >= 0 ? "住宿" : "餐饮", rating: rMatch ? rMatch[1] : "", meters: Math.round(distKm(s.ll, ctx.cand.lnglat) * 1000) };
    });
    var lightLine = ctx.light ? (sc.storyTime || sc.time) + " · " + ctx.light : "";
    // 有漫剧画面时做“漫剧画面 × 实景”上下对照：下半张只用 POI 照片或高德 3D 机位，构图引导图不当实景
    var pairable = sources.length && sources[0].label === "漫剧画面";
    var secondaries = sources.slice(1).filter(function (item) { return item.label.indexOf("示意图") < 0; })
      .sort(function (a, b) { return (a.label === "高德 POI 照片" ? 0 : 1) - (b.label === "高德 POI 照片" ? 0 : 1); });
    function loadFirst(list) {
      if (!list.length) return Promise.resolve(null);
      return loadHtmlImage(list[0].src, list[0].cors).then(function (img) {
        return img ? { img: img, source: list[0] } : loadFirst(list.slice(1));
      }).catch(function () { return loadFirst(list.slice(1)); });
    }
    return qrImage(row.card.nav).then(function (qr) {
      function attempt(i, solo) {
        var source = sources[i];
        var loaded = source ? loadHtmlImage(source.src, source.cors).catch(function () { return null; }) : Promise.resolve(null);
        return loaded.then(function (img) {
          if (source && !img && i < sources.length - 1) return attempt(i + 1);
          var wantPair = pairable && i === 0 && img && !solo;
          return (wantPair ? loadFirst(secondaries) : Promise.resolve(null)).then(function (pair) {
          var canvas = document.createElement("canvas");
          canvas.width = 1080;
          canvas.height = 1440;
          drawCheckinCard(canvas.getContext("2d"), {
            kind: row.card.kind, headline: row.card.headline, title: WS.project.title, sceneNo: sc.scriptNo,
            place: ctx.cand.name, beat: sc.beat || sc.mood || "", image: img, imageLabel: img && source ? source.label : "",
            imageSecondary: pair ? pair.img : null, imageSecondaryLabel: pair ? pair.source.label : "",
            standLine: row.card.standLine, headingLine: row.card.headingLine, lightLine: lightLine,
            capacity: knownCapacity(ctx.cand).capacity,
            capacityScore: ctx.cand.logistics && ctx.cand.logistics.capacityScore,
            capacityAdvice: ctx.cand.logistics && ctx.cand.logistics.capacityAdvice, shops: shops, qr: qr, navLabel: row.card.navLabel,
          });
          try { return canvas.toDataURL("image/png"); }
          catch (err) {
            if (pair) return attempt(i, true);                    // 对照图的实景那张跨域，退回单图
            if (i < sources.length - 1) return attempt(i + 1);   // 跨域图污染了画布，换下一张
            throw new Error("海报图片被浏览器拦截，请上传漫剧画面后再试");
          }
          });
        });
      }
      return attempt(0);
    });
  }

  function rememberMapPlate(sceneId, dataUrl) {
    var scene = getScene(sceneId);
    var cand = activeCandidate(scene);
    if (!scene || !cand || !dataUrl || state.projectMode !== "comic") return;
    var id = newImageId();
    persistBlob(id, dataUrl);
    commitMaster(scene, {
      type: "set-reference",
      image: { id: id, kind: "map", poiId: cand.poiId || "", cameraKey: cameraKeyOf(scene, cand), confirmed: false },
    }, true);
    showToast("已放入场景母版。地图截图只说明朝向，不能当作看见了地标");
  }

  function mockOn() { return !!amapCfg().mock; }

  function sceneSource(cand) {
    return sourceLabel(cand, mockOn(), state.recall.source === "recorded");
  }

  function mockText(text) {
    return mockOn() ? String(text || "").replace(/高德步行/g, "演示步行").replace(/有高德实景图/g, "有实景图") : text;
  }

  // 画布场次对应的剧本卡片：时段、配图和完整正文都从这里取
  function sceneScriptCard(sc) {
    var cards = parseScriptPreviewCards(state.resultScript || WS.project.scriptText);
    return cards[(sc.scriptNo || sc.no) - 1] || null;
  }

  // 检索出来的场次带着被截断的整段剧本，换成干净的完整句子
  function sceneAction(sc) {
    var beat = sc.beat || sc.mood || "";
    if (beat.indexOf("【") < 0) return beat;
    var card = sceneScriptCard(sc);
    return cleanAction(card ? card.lines : beat.replace(/【[^】]*】/g, "").split("\n")) || beat;
  }

  function knownCapacity(cand) {
    var logi = cand.logistics || {};
    return logi.capacityUnknown ? {} : logi;
  }

  function dockStats(sc, ctx, story, mix) {
    var logi = knownCapacity(ctx.cand);
    var heritage = heritagePercent(mix);
    var open = ctx.cand.openProxy;
    var walk = { label: "步行衔接", value: "开场", sub: "第一场" };
    if (story) {
      if (story.status === "cut") walk = { label: "步行衔接", value: "切场", sub: "不要求连续步行" };
      else if (Number.isFinite(story.mins)) walk = { label: "距上一场", value: story.mins, unit: "分钟", sub: "步行 " + story.km.toFixed(1) + " km" };
      else walk = { label: "步行衔接", value: null, sub: story.km ? "直线 " + story.km.toFixed(1) + " km" : "" };
      walk.bad = !!story.isErr;
    }
    return [
      { label: "剧后承接", value: Number.isFinite(logi.capacityScore) ? logi.capacityScore : null, sub: logi.capacityDims ? "等级 " + logi.capacity : "" },
      { label: "风貌纯度", value: heritage, unit: "%", sub: "500m 业态" },
      {
        label: "开阔度",
        value: ctx.cand.indoor ? "室内" : !Number.isFinite(open) ? null : open >= 80 ? "开阔" : open <= 30 ? "受限" : "一般",
        sub: !ctx.cand.indoor && Number.isFinite(open) ? "200m 指标 " + open : "",
      },
      walk,
    ];
  }

  // 剧本这一场要什么：时段、场景词、场标里的环境，以及识别出的临水/老街要求
  function dockWant(sc, card) {
    if (!card) return [];
    var slug = card.lines.map(parseSlugLine).find(Boolean);
    var intent = sc.comicIntent || comicSearchIntent({ location: card.location, title: card.title, excerpt: card.lines.join(" ") });
    var list = [card.time, card.location, slug && slug.setting, intent.waterside && "临水", intent.historic && "老街风貌"];
    return list.filter(function (text, i) { return text && list.indexOf(text) === i; }).slice(0, 4);
  }

  // 同一场的候选按空间证据（含步行衔接）排序，第一名就是推荐
  function dockFound(sc, prev) {
    var onIdx = comicPickIndex(sc);
    return sc.candidates.map(function (cand, idx) {
      return { idx: idx, cand: cand, pack: scoredCandidate(sc, cand, prev) };
    }).sort(function (a, b) { return b.pack.score - a.pack.score || a.idx - b.idx; })
      .map(function (row, rank) {
        return {
          idx: row.idx, name: row.cand.name, score: Math.max(0, Math.min(100, row.pack.score)),
          best: rank === 0, on: row.idx === onIdx, risk: !!row.pack.risks.length, parts: row.pack.parts,
        };
      });
  }

  // 只换着看，不算采用
  function viewCandidate(sc, idx) {
    if (!sc || !sc.candidates[idx]) return;
    sc.comicCandidate = idx;
    state.camView = null;
    state.guideCache = {};
    renderAll(false);
    refreshComicRoads();
  }

  function renderSpatialDock() {
    var sc = activeMasterScene();
    var ctx = shotContext(sc);
    if (!ctx) return spatialDockHtml({ pending: true, action: sc && sceneAction(sc) }, esc);
    var master = ensureMaster(sc);
    var data = master.spatial || {};
    var prev = WS.scenes[WS.scenes.indexOf(sc) - 1];
    var evidence = scoredCandidate(sc, ctx.cand, prev);
    var story = prev ? edgeStory(prev, sc) : null;
    var card = sceneScriptCard(sc);
    var mix = candidateMix(ctx.cand, sc);
    var lightChecks = lightChecksFor(sc, ctx);
    var mock = isMockCandidate(ctx.cand, mockOn());
    var found = dockFound(sc, prev);
    var picked = found.find(function (row) { return row.on; });
    // 与上一场的那条已经写明步行时长，不再重复"步行超过 25 分钟"
    var risks = evidence.risks.filter(function (text) { return !(story && story.status === "risk" && /^步行超过/.test(text)); })
      .concat(lightChecks.filter(function (row) { return row.bad; }).map(function (row) { return row.text; }))
      .concat(story && story.status === "risk" ? [story.label] : []);
    return spatialDockHtml({
      tab: state.dockTab,
      want: dockWant(sc, card), found: found,
      pick: picked && found.length > 1 ? (picked.best ? "推荐" : "备选") : "",
      reason: picked ? pickReason(picked.parts) : "",
      art: (card && comicSampleArt(card.header)) || selectedPhoto(ctx.cand),
      tone: card ? card.tone : "",
      time: (card && card.time) || ctx.space.time,
      stats: dockStats(sc, ctx, story, mix),
      heading: ctx.shot.az, sun: ctx.sun, indoor: !!ctx.cand.indoor, marks: ctx.marks, lightText: ctx.light,
      mix: mix, mixLabels: WS.tradeLabels || TRADE_LABELS, mixColors: TRADE_COLORS,
      factLabel: mock ? "地点事实（演示数据）" : "高德事实",
      place: ctx.cand.name, action: ctx.space.action, source: sceneSource(ctx.cand),
      poiId: /^MOCK/.test(ctx.cand.poiId || "") ? "" : ctx.cand.poiId || (mock ? "" : "无高德点位编号"),
      camera: ctx.cand.indoor ? "室内戏 · 地图不能确认站位和窗光" : (ctx.shot.name || "地点中心") +
        " · 朝向 " + ctx.shot.az + "° · " + (ctx.shot.fallback ? "方位估算" : (mock ? "演示" : "高德") + "机位候选，待现场核对"),
      cameras: cameraTopology(sc, toHours(sc.storyTime || sc.time), ctx.cand).map(function (cam) {
        return { key: cameraChoiceKey(ctx.cand, cam), name: cam.name + " · " + cam.az + "°" + (cam.fallback ? "（估算）" : "") };
      }),
      cameraChoice: data.cameraChoice || "",
      evidence: evidence.parts,
      // 面板里一条风险尽量一行放下
      risks: risks.map(function (text) {
        return text.replace("这个时刻", "此刻").replace("，不是低角度逆光", "").replace(/ · [\d.]+ km/, "").replace("周边业态相似度", "相似度");
      }).filter(function (text, i, all) { return all.indexOf(text) === i; }),
      capacity: ctx.cand.logistics && ctx.cand.logistics.capacity ? String(ctx.cand.logistics.capacity) : "",
      capacityScore: ctx.cand.logistics && ctx.cand.logistics.capacityScore,
      capacityDims: ctx.cand.logistics && ctx.cand.logistics.capacityDims,
      capacityAdvice: ctx.cand.logistics && ctx.cand.logistics.capacityAdvice,
      mirror: ctx.compiled.mirror,
      lightChecks: lightChecks,
      locked: master.lockedCandidateId === candidateKey(ctx.cand) || state.demoAdopted === sc.id + "|" + candidateKey(ctx.cand),
      transition: transitionOf(sc), landmarks: ctx.marks, material: ctx.space.material,
      styles: COMIC_STYLES.map(function (item) { return { id: item.id, label: item.label }; }),
      style: state.comicBible.style, styleText: state.comicBible.styleText,
      character: state.comicBible.character,
      oppositeCharacter: state.comicBible.oppositeCharacter || "",
      shotMode: data.shotMode || "",
      screenSide: data.screenSide || "",
      anchors: ctx.compiled.anchors.map(function (text) { return text.replace(/（MOCK\w+）/, ""); }),
      fills: ctx.compiled.fills, checks: ctx.compiled.checks,
      platforms: COMIC_PLATFORMS.map(function (item) { return { id: item.id, label: item.label, on: item.id === state.promptPlatform }; }),
      shots: [["establishing", "建立镜头"], ["facing", "人物正打"], ["reverse", (ctx.compiled.meta && ctx.compiled.meta.reverseLabel) || "人物反打"]].map(function (row) {
        return {
          id: row[0], label: row[1],
          text: shotPromptFor(ctx, row[0]),
          negative: state.promptPlatform === "comfyui" ? "" : formatNegativePrompt(ctx.compiled, state.promptPlatform, row[0]),
          expanded: !!(ctx.director && (ctx.director[row[0]] || ctx.director[row[0] + "En"])),
        };
      }),
      expandBusy: !!directorBusy[ctx.directorKey],
      expandedAny: !!ctx.director,
      frameUrl: frameUrlOf(master),
    }, esc);
  }

  function lightChecksFor(sc, ctx) {
    var rows = [];
    var mismatch = ctx.cand.indoor ? "" : slotSunMismatch(sc.slot, ctx.sun);
    if (mismatch) rows.push({ bad: true, text: mismatch });
    var idx = WS.scenes.indexOf(sc);
    if (idx > 0) {
      var edge = lightEdge(WS.scenes[idx - 1], sc, transitionOf(sc));
      if (edge.label && edge.status !== "skip") rows.push({ bad: edge.status === "jump", text: "与上一场：" + edge.label });
    }
    return rows;
  }

  function frameUrlOf(master) {
    var id = master && master.spatial && master.spatial.frameId;
    if (!id) return "";
    if (state.blobs[id]) return state.blobs[id];
    if (state.masterStore && !frameLoading[id]) {
      frameLoading[id] = true;
      state.masterStore.getBlob(id).then(function (data) {
        if (data) { state.blobs[id] = data; if (state.tab === "assets" || state.tab === "publish") renderPanel(false); }
      }).catch(function () {});
    }
    return "";
  }
  var frameLoading = {};

  function lockSpace(sc, cand) {
    return commitMaster(sc, {
      type: "lock-candidate", candidateId: candidateKey(cand),
      place: { name: cand.name, lng: cand.lnglat[0], lat: cand.lnglat[1], poiId: cand.poiId || "" },
    }, false);
  }

  function setPromptPlatform(id) {
    state.promptPlatform = id;
    renderPanel(false);
    if (state.mcpOpen) renderMcpDrawer();
    showToast("已切换为「" + platformLabel(state.promptPlatform) + "」Prompt 格式");
  }

  function setDockTab(tab) {
    state.dockTab = tab;
    var dock = document.getElementById("sceneMasterDock");
    if (!dock) return;
    dock.querySelectorAll("[data-dock-pane]").forEach(function (pane) { pane.hidden = pane.getAttribute("data-dock-pane") !== tab; });
    dock.querySelectorAll("[data-dock-tab]").forEach(function (btn) {
      btn.setAttribute("aria-selected", String(btn.getAttribute("data-dock-tab") === tab));
    });
    dock.scrollTop = 0;
  }

  function bindSpatialDock(host) {
    var dock = host.querySelector("#sceneMasterDock");
    if (!dock) return;
    dock.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    dock.addEventListener("click", function (e) {
      var tabBtn = e.target.closest("[data-dock-tab]");
      if (tabBtn) { setDockTab(tabBtn.getAttribute("data-dock-tab")); return; }
      var plat = e.target.closest("[data-plat]");
      if (plat) { setPromptPlatform(plat.getAttribute("data-plat")); return; }
      var cand = e.target.closest("[data-dock-cand]");
      if (cand) { viewCandidate(activeMasterScene(), +cand.getAttribute("data-dock-cand")); return; }
      var sc = activeMasterScene();
      var ctx = shotContext(sc);
      if (!ctx) return;
      if (e.target.closest("#lockSpaceBtn")) {
        lockSpace(sc, ctx.cand);
        renderPanel(false);
      }
      var copy = e.target.closest("[data-space-copy]");
      if (copy) {
        var which = copy.getAttribute("data-space-copy");
        copyText(which === "environment" ? ctx.compiled.environment
          : which === "all" ? comicPromptsText(ctx) : shotPromptFor(ctx, which));
        showToast("已复制「" + platformLabel(state.promptPlatform) + "」正向 Prompt");
      }
      var copyNeg = e.target.closest("[data-space-copy-neg]");
      if (copyNeg) {
        var negText = formatNegativePrompt(ctx.compiled, state.promptPlatform, copyNeg.getAttribute("data-space-copy-neg"));
        if (negText) { copyText(negText); showToast("已复制负向词"); }
      }
      if (e.target.closest("[data-space-expand]")) expandDirector(sc.id);
      if (e.target.closest("[data-space-sub]")) findSubstitutes(sc.id);
    });
    dock.addEventListener("change", function (e) {
      if (!e.target.hasAttribute("data-space-frame")) return;
      var sc = activeMasterScene();
      var file = e.target.files && e.target.files[0];
      if (!sc || !file) return;
      readImageFile(file).then(function (url) {
        var id = newImageId();
        persistBlob(id, url);
        commitMaster(sc, { type: "set-spatial", values: { frameId: id } }, true);
        showToast("已放入漫剧成片，打卡海报会用它做主图");
      }).catch(function (err) { showToast(err.message); });
    });
    dock.addEventListener("change", function (e) {
      // 画风 / 角色外观是全剧设定，不依赖当前场能否选到景，先处理
      var bibleField = e.target.getAttribute("data-bible-field");
      if (bibleField) {
        state.comicBible[bibleField] = e.target.value;
        saveComicBible(state.comicBible);
        renderPanel(false);
        return;
      }
      var sc = activeMasterScene();
      var ctx = shotContext(sc);
      if (!ctx) return;
      var values = {};
      if (e.target.hasAttribute("data-space-visible")) {
        var id = e.target.getAttribute("data-space-visible");
        values.markKey = ctx.cameraKey;
        values.seen = ctx.marks.filter(function (m) {
          return m.id === id ? e.target.checked : m.visibility === "confirmed";
        }).map(function (m) { return m.id; });
      } else {
        var field = e.target.getAttribute("data-space-field");
        if (!field) return;
        values[field] = e.target.value;
        if (field === "material") values.materialKey = candidateKey(ctx.cand);
      }
      commitMaster(sc, { type: "set-spatial", values: values }, true);
      if (Object.hasOwn(values, "transition")) refreshComicRoads();
    });
  }

  function renderAssetsPanel() {
    var pos = ensureCanvasNodePos(false);
    var statusCounts = { risk: 0, routed: 0, unknown: 0, cut: 0 };
    for (var ei = 1; ei < WS.scenes.length; ei++) {
      statusCounts[edgeStory(WS.scenes[ei - 1], WS.scenes[ei]).status]++;
    }
    var contHtml = '<span class="cont-inline' + (statusCounts.risk || statusCounts.unknown ? '' : ' is-ok') +
      '">已查 ' + statusCounts.routed + ' · 待核对 ' + statusCounts.unknown + ' · 风险 ' + statusCounts.risk + ' · 切场 ' + statusCounts.cut + '</span>';

    var nodesHtml = WS.scenes.map(function (sc, idx) {
      var p = pos[sc.id];
      var active = sc.id === state.activeSceneId;
      var master = ensureMaster(sc);
      if (sc.pendingLocation || !(sc.candidates && sc.candidates.length)) {
        return (
          '<article class="shot-node is-pending' + (active ? " is-active" : "") + '" data-node-id="' + sc.id + '" style="left:' + f1(p.x) + "px;top:" + f1(p.y) + 'px;">' +
          '<div class="node-head" data-node-drag="' + sc.id + '"><div class="node-head-left"><span class="node-no">镜 0' + sc.no + '</span><span class="node-title">' + esc(sc.name) + '</span></div>' +
          '<span class="status-chip status-chip--warn">待选景</span></div>' +
          '<div class="node-body"><p class="master-muted">这场还没落到高德地点，留在画布上。条件写在右侧场景母版，不会用业态分数凑一个景。</p></div></article>'
        );
      }
      var prev = idx ? WS.scenes[idx - 1] : null;
      var story = prev ? edgeStory(prev, sc) : null;
      var hasErr = !!(story && story.isErr);
      var ctx = shotContext(sc);
      if (!ctx) return "";
      var cand = ctx.cand;
      var when = sc.storyTime || sc.time;
      var plate = guidePlate(sc, ctx);
      var plateLive = !!state.spatialCaptures[captureKey(sc, ctx)];
      var badge = hasErr
        ? '<span class="status-chip status-chip--err">检查转场</span>' : "";
      var thumb3d = plate
        ? '<div class="thumb-img thumb-img--shot" style="background-image:url(\'' + esc(plate) + '\')"></div>'
        : '<div class="thumb-3d">' + build3dAngleSvg(ctx.shot.az, when) + "</div>";

      return (
        '<article class="shot-node' + (active ? " is-active" : "") + (hasErr ? " is-error" : "") + '" ' +
        'data-node-id="' + sc.id + '" style="left:' + f1(p.x) + "px;top:" + f1(p.y) + "px;--node-color:" + sc.color + ';">' +
        (sc.no > 1 ? '<span class="node-port node-port--in" aria-hidden="true"></span>' : "") +
        (sc.no < WS.scenes.length ? '<span class="node-port node-port--out" aria-hidden="true"></span>' : "") +
        '<div class="node-head" data-node-drag="' + sc.id + '" title="拖动卡片调整画布布局">' +
        '<div class="node-head-left">' +
        '<span class="node-no">镜 0' + sc.no + "</span>" +
        '<span class="node-title">' + esc(cand.name) + "</span>" +
        "</div>" +
        badge +
        '<span class="node-master">' + (master.lockedCandidateId === candidateKey(cand) || state.demoAdopted === sc.id + "|" + candidateKey(cand) ? "已采用" : "候选") + "</span>" +
        "</div>" +
        '<div class="node-body">' +
        '<div class="dual-thumb">' +
        '<div class="thumb-box">' +
        '<div class="thumb-img' + (selectedPhoto(cand) ? "" : " is-empty") + '" style="' + photoStyle(null, cand) + '">' +
        (selectedPhoto(cand) ? "" : '<span class="thumb-empty">' + (mockOn() ? "演示模式未取照片" : "高德暂无照片") + "</span>") +
        '<span class="thumb-poi-tag">' + esc(isMockCandidate(cand, mockOn()) ? "演示数据" : cand.poiId || "无 POI 编号") + "</span></div>" +
        '<div class="thumb-cap"><span>' + (cand.photo ? (cand.source === "amap-js" && !isMockCandidate(cand, mockOn()) ? "高德 POI 照片 · 仅参考" : "样例配图 · 未核实机位") : "没有 POI 照片") + '</span>' +
        ((cand.photos || []).length > 1
          ? '<button type="button" class="photo-step" data-photo-step="' + sc.id + '" title="换一张高德 POI 照片">' +
            ((state.photoPick[candidateKey(cand)] || 0) % cand.photos.length + 1) + "/" + cand.photos.length + " ▸</button>" : "") +
        '</div>' +
        "</div>" +
        '<div class="thumb-box">' +
        thumb3d +
        '<div class="thumb-cap"><span>' + (plateLive ? "高德 3D 地图 · 非街景" : "机位方位示意 · 非实景") + "</span></div>" +
        "</div>" +
        "</div>" +
        '<div class="node-cands">' + comicCandButtons(sc) + "</div>" +
        '<button type="button" class="fly-cam-btn" data-fly-cam="' + sc.id + '">高德 3D 机位视角</button>' +
        continuityCardHtml(sc) +
        '<div class="node-foot">' +
        '<div class="node-meta-pills">' +
        '<span class="node-meta-pill">' + esc(when || "时段未定") + "</span>" +
        '<span class="node-meta-pill">' + esc(sceneSource(cand)) + "</span>" +
        "</div>" +
        '<div class="node-actions">' +
        '<button type="button" class="copy-btn" data-node-sub="' + sc.id + '" title="按周边 500m 业态向量，向高德检索风貌最接近的地点">找同风貌平替</button>' +
        '<button type="button" class="copy-btn" data-copy-prompt="' + sc.id + '">复制空间段</button>' +
        "</div></div></div></article>"
      );
    }).join("");

    return (
      '<div class="canvas-topbar">' +
      '<div class="canvas-top-left">' +
      '<h1>AI 漫剧 · 空间分镜画布</h1>' +
      '<span class="canvas-project-name">《' + esc(WS.project.title) + '》' + (state.recall.source === "seed" ? ' · 内置样例' : '') + '</span>' +
      contHtml +
      "</div>" +
      '<div class="canvas-top-mid" role="group" aria-label="Prompt 平台格式">' +
      COMIC_PLATFORMS.map(function (item) {
        return '<button type="button" class="plat-btn' + (state.promptPlatform === item.id ? " is-active" : "") + '" data-plat="' + item.id + '">' + esc(item.label) + "</button>";
      }).join("") +
      "</div>" +
      '<div class="canvas-top-right">' +
      locationSettingsHtml(true) +
      '<button type="button" class="ghost-btn" id="lock3dBtn">批量截取高德 3D</button>' +
      '<button type="button" class="ghost-btn" data-dl-assets="1">下载空间分镜包</button>' +
      "</div></div>" +
      '<div class="canvas-viewport" id="canvasViewport">' +
      '<div class="canvas-world" id="canvasWorld">' +
      '<svg class="canvas-edges-svg" id="canvasEdgesSvg" viewBox="0 0 3000 1200"></svg>' +
      '<div class="canvas-edge-badges" id="canvasEdgeBadges"></div>' +
      nodesHtml +
      "</div>" +
      '<div class="canvas-zoom-bar" aria-label="画布视角控制">' +
      '<button type="button" class="cz-btn" id="canvasZoomOutBtn" title="缩小画布">−</button>' +
      '<span class="cz-pct" id="canvasZoomPct">' + Math.round(state.canvasZoom * 100) + "%</span>" +
      '<button type="button" class="cz-btn" id="canvasZoomInBtn" title="放大画布">+</button>' +
      '<span class="cz-sep" aria-hidden="true"></span>' +
      '<button type="button" class="cz-btn" id="canvasFitBtn">适配居中</button>' +
      '<button type="button" class="cz-btn" id="canvasArrangeBtn">整理节点</button>' +
      "</div>" +
      '<div class="canvas-minimap" aria-label="联动空间小地图">' +
      '<div class="minimap-head">' +
      '<span title="高德 GCJ-02 坐标"><i class="live-dot"></i>空间小地图</span>' +
      '<button type="button" class="minimap-expand-btn" id="expandCanvasMapBtn">展开全景 ⤢</button>' +
      "</div>" +
      '<div class="minimap-body" id="canvasMinimapBody">' + buildMinimapSvg() + "</div>" +
      "</div>" +
      renderSpatialDock() +
      "</div>"
    );
  }

  function bindAssetsCanvasEvents(host) {
    var vp = host.querySelector("#canvasViewport");
    var edgesSvg = host.querySelector("#canvasEdgesSvg");
    var edgeBadges = host.querySelector("#canvasEdgeBadges");
    if (!vp) return;

    renderCanvasEdgesInto(edgesSvg, edgeBadges);

    if (!state.canvasInited) {
      requestAnimationFrame(function () { fitCanvas(false); });
    } else {
      applyCanvasWorldTransform(false);
    }

    var miniHost = host.querySelector("#canvasMinimapBody");
    if (miniHost) bindMinimapEvents(miniHost);

    // 平台 Prompt 格式切换：画布、Dock、MCP 抽屉和导出都按这个平台
    host.querySelectorAll(".canvas-top-mid [data-plat]").forEach(function (btn) {
      btn.addEventListener("click", function () { setPromptPlatform(btn.getAttribute("data-plat")); });
    });

    host.querySelectorAll("[data-node-sub]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        findSubstitutes(btn.getAttribute("data-node-sub"));
      });
    });

    var weightToggle = host.querySelector("#comicWeightToggle");
    if (weightToggle) {
      weightToggle.addEventListener("click", function () {
        state.comicWeightsOpen = !state.comicWeightsOpen;
        renderPanel(false);
      });
    }
    host.querySelectorAll("input[data-cw]").forEach(function (input) {
      input.addEventListener("input", function () {
        var key = input.getAttribute("data-cw");
        state.comicWeights[key] = +input.value;
        var val = host.querySelector('[data-cw-val="' + key + '"]');
        if (val) val.textContent = input.value;
        var toggle = host.querySelector("#comicWeightToggle");
        var w = state.comicWeights;
        if (toggle) toggle.textContent = "出片权重 " + w.open + "/" + w.style + "/" + w.visit + "/" + w.continuity;
        repaintComicCandidates(host);
      });
    });
    var lock3d = host.querySelector("#lock3dBtn");
    if (lock3d) lock3d.addEventListener("click", captureAllComicFrames);

    bindNodeCandClicks(host);

    host.querySelectorAll("[data-photo-step]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var sc = getScene(btn.getAttribute("data-photo-step"));
        var cand = sc && activeCandidate(sc);
        if (!cand || !(cand.photos || []).length) return;
        var key = candidateKey(cand);
        state.photoPick[key] = ((state.photoPick[key] || 0) + 1) % cand.photos.length;
        renderPanel(false);
      });
    });

    host.querySelectorAll("[data-node-mcp]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        focusCanvasNode(btn.getAttribute("data-node-mcp"));
        state.mcpTab = "server";
        state.mcpToolPreview = "lenspin_get_storyboard";
        setMcpOpen(true);
      });
    });

    // 展开全景地图
    var expandMapBtn = host.querySelector("#expandCanvasMapBtn");
    if (expandMapBtn) {
      expandMapBtn.addEventListener("click", function () {
        state.canvasMapPeek = true;
        setMcpOpen(false);
        applyLayoutChrome(true);
        renderMapOverlay();
        showToast("全景只看地理；穿帮请回画布红弧「一键替换」");
      });
    }

    // 画布缩放与整理按钮
    var zIn = host.querySelector("#canvasZoomInBtn");
    var zOut = host.querySelector("#canvasZoomOutBtn");
    var zFit = host.querySelector("#canvasFitBtn");
    var zArr = host.querySelector("#canvasArrangeBtn");
    function zoomCanvas(factor) {
      var next = Math.max(CANVAS_MIN_ZOOM, Math.min(1.4, state.canvasZoom * factor));
      var mx = (vp.clientWidth - dockReserve()) * 0.5;
      var my = vp.clientHeight * 0.42;
      state.canvasPanX = mx - ((mx - state.canvasPanX) / state.canvasZoom) * next;
      state.canvasPanY = my - ((my - state.canvasPanY) / state.canvasZoom) * next;
      state.canvasZoom = next;
      applyCanvasWorldTransform(true);
    }
    if (zIn) zIn.addEventListener("click", function () { zoomCanvas(1.14); });
    if (zOut) zOut.addEventListener("click", function () { zoomCanvas(0.88); });
    if (zFit) zFit.addEventListener("click", function () { fitCanvas(true); });
    if (zArr) {
      zArr.addEventListener("click", function () {
        ensureCanvasNodePos(true);
        renderPanel(false);
        requestAnimationFrame(function () { fitCanvas(true); });
        showToast("已整理 " + WS.scenes.length + " 个场次");
      });
    }

    // 画布拖拽平移 + 滚轮缩放
    var panning = false, sx = 0, sy = 0, ox = 0, oy = 0;
    vp.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".shot-node, .edge-badge, .canvas-zoom-bar, .canvas-minimap, .master-dock")) return;
      panning = true;
      vp.classList.add("is-panning");
      sx = e.clientX;
      sy = e.clientY;
      ox = state.canvasPanX;
      oy = state.canvasPanY;
      vp.setPointerCapture(e.pointerId);
    });
    vp.addEventListener("pointermove", function (e) {
      if (!panning) return;
      state.canvasPanX = ox + (e.clientX - sx);
      state.canvasPanY = oy + (e.clientY - sy);
      applyCanvasWorldTransform(false);
    });
    function endPan() {
      panning = false;
      vp.classList.remove("is-panning");
    }
    vp.addEventListener("pointerup", endPan);
    vp.addEventListener("pointercancel", endPan);

    vp.addEventListener("wheel", function (e) {
      if (e.target.closest(".node-prompt-input, .master-dock")) return;
      e.preventDefault();
      var rect = vp.getBoundingClientRect();
      var factor = e.deltaY < 0 ? 1.07 : 0.93;
      var next = Math.max(CANVAS_MIN_ZOOM, Math.min(1.4, state.canvasZoom * factor));
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      state.canvasPanX = mx - ((mx - state.canvasPanX) / state.canvasZoom) * next;
      state.canvasPanY = my - ((my - state.canvasPanY) / state.canvasZoom) * next;
      state.canvasZoom = next;
      applyCanvasWorldTransform(false);
    }, { passive: false });

    // 分镜节点点击选中 + 标题栏拖拽重排（连线实时重绘）
    host.querySelectorAll(".shot-node").forEach(function (nodeEl) {
      var id = nodeEl.getAttribute("data-node-id");
      nodeEl.addEventListener("click", function (e) {
        if (e.target.closest("button")) return;
        focusCanvasNode(id);
      });

      var handle = nodeEl.querySelector("[data-node-drag]");
      if (!handle) return;
      var dragging = false, nsx = 0, nsy = 0, nox = 0, noy = 0;
      handle.addEventListener("pointerdown", function (e) {
        if (e.target.closest("button")) return;
        e.stopPropagation();
        dragging = true;
        nodeEl.classList.add("is-dragging");
        focusCanvasNode(id);
        var cur = ensureCanvasNodePos(false)[id];
        nsx = e.clientX;
        nsy = e.clientY;
        nox = cur.x;
        noy = cur.y;
        handle.setPointerCapture(e.pointerId);
      });
      handle.addEventListener("pointermove", function (e) {
        if (!dragging) return;
        var pos = ensureCanvasNodePos(false)[id];
        pos.x = Math.max(12, nox + (e.clientX - nsx) / state.canvasZoom);
        pos.y = Math.max(12, noy + (e.clientY - nsy) / state.canvasZoom);
        nodeEl.style.left = f1(pos.x) + "px";
        nodeEl.style.top = f1(pos.y) + "px";
        renderCanvasEdgesInto(edgesSvg, edgeBadges);
      });
      function endNodeDrag() {
        dragging = false;
        nodeEl.classList.remove("is-dragging");
      }
      handle.addEventListener("pointerup", endNodeDrag);
      handle.addEventListener("pointercancel", endNodeDrag);
    });
    bindSpatialDock(host);
  }

  function activeMasterScene() {
    return getScene(state.activeSceneId) || WS.scenes[0];
  }

  /* ------------------------------------------------------------ MCP 对接与外部工作流导出抽屉 */
  function buildStoryboardPayload() {
    var edges = WS.scenes.slice(1).map(function (sc, index) { return edgeStory(WS.scenes[index], sc); });
    return {
      schema: "lenspin.storyboard.v1",
      project: WS.project.title,
      city: WS.project.city,
      platform: state.projectMode === "comic" ? "spatial-zh" : state.promptPlatform,
      coordinateSystem: "GCJ-02",
      shootDate: state.shootDate,
      continuity: {
        passed: edges.filter(function (e) { return e.status === "routed"; }).length,
        total: edges.length, hasAlert: edges.some(function (e) { return e.isErr; }),
        unknown: edges.filter(function (e) { return e.status === "unknown"; }).length,
        cuts: edges.filter(function (e) { return e.status === "cut"; }).length,
      },
      unresolved: WS.scenes.filter(function (sc) { return sc.pendingLocation; }).map(function (sc) {
        return { sceneId: sc.id, scene: sc.scriptNo, name: sc.name, action: sc.beat || sc.mood || "" };
      }),
      shots: WS.scenes.map(function (sc, shotIdx) {
        var ctx = shotContext(sc);
        if (!ctx) return null;
        var cand = ctx.cand;
        var ll = candLngLat(sc, cand);
        var when = sc.storyTime || sc.time;
        var aim = ctx.aim;
        var storyShot = shotIdx ? edges[shotIdx - 1] : null;
        var plate = guidePlate(sc, ctx);
        var legacy = state.projectMode !== "comic" ? compileVisualPrompt({
          scene: sc, cand: cand, camAz: ctx.shot.az, sun: ctx.sun, city: currentCityName(), platform: state.promptPlatform,
        }) : null;
        return {
          shot: sc.no,
          sceneId: sc.id,
          name: cand.name,
          poiId: cand.poiId || "",
          source: sceneSource(cand),
          adopted: ensureMaster(sc).lockedCandidateId === candidateKey(cand),
          location: { lon: ll[0], lat: ll[1] },
          timeWindow: when,
          cameraAzimuth: cand.indoor ? null : ctx.shot.az,
          cameraName: ctx.shot.name || "",
          camera: { source: cand.indoor ? "unknown" : ctx.shot.fallback ? "estimated" : "amap-poi", ll: ctx.shot.ll, poiId: ctx.shot.poiId || "" },
          target: { name: cand.targetName || (cand === sc.candidates[0] && sc.targetName) || cand.name, lon: aim[0], lat: aim[1] },
          sun: { azimuth: Math.round(ctx.sun.az), altitude: +ctx.sun.alt.toFixed(1), lightType: ctx.light, source: "solar-estimate" },
          continuity: storyShot ? {
            pass: storyShot.status === "routed" ? true : storyShot.isErr ? false : null, status: storyShot.status,
            distanceToPrevKm: storyShot.skip ? null : +storyShot.km.toFixed(1),
            minutes: storyShot.mins, walk: storyShot.label, geo: storyShot.geo, source: storyShot.source || "unknown",
          } : { pass: null, status: "first" },
          landmarks: ctx.marks,
          reverseShot: { facing: ctx.compiled.facing, reverse: ctx.compiled.reverse },
          prompts: ctx.compiled,
          guideFile: plate ? "guides/scene-" + sc.scriptNo + ".png" : "",
          guideReady: !!plate,
          guideKind: state.spatialCaptures[captureKey(sc, ctx)] ? "amap-3d-map" : "bearing-diagram",
          referencePhoto: selectedPhoto(cand) || "",
          prompt: legacy ? formatPromptForPlatform(sc, state.promptPlatform) : ctx.compiled.environment,
          positive: legacy ? legacy.positive : ctx.compiled.environment,
          negative: legacy ? legacy.negative : ctx.compiled.negative.establishing,
          shotPrompts: legacy ? null : {
            platform: state.promptPlatform,
            establishing: shotPromptFor(ctx, "establishing"),
            facing: shotPromptFor(ctx, "facing"),
            reverse: shotPromptFor(ctx, "reverse"),
          },
          anchors: legacy ? null : ctx.compiled.anchors,
          fills: legacy ? null : ctx.compiled.fills,
          lightMirror: legacy ? "" : ctx.compiled.mirror,
        };
      }).filter(Boolean),
    };
  }

  /* ------------------------------------------------------------ 服务端（Go 后端，可选）
     同源托管时 API_BASE 为空字符串；file:// 或 ?api=xxx 时用指定地址；都不通时退回旧的 Node MCP（127.0.0.1:8787）。
     MCP_BASE 只用于展示给外部客户端的绝对地址。 */
  var API_BASE = resolveApiBase();
  var MCP_BASE = API_BASE || (location.origin && location.origin !== "null" ? location.origin : "http://127.0.0.1:8787");

  function resolveApiBase() {
    try {
      var override = new URLSearchParams(location.search).get("api");
      if (override) return override.replace(/\/+$/, "");
    } catch (e) { /* 忽略非法 query */ }
    if (location.protocol === "file:") return "http://127.0.0.1:8787";
    return "";
  }

  // 探测 /health：只接受返回 JSON 且 ok 的服务（Go 后端或旧 Node MCP）
  function probeHealth(base) {
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 2500);
    return fetch(base + "/health", ctrl ? { signal: ctrl.signal } : undefined).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (json) {
      clearTimeout(timer);
      if (!json || !json.ok) return null;
      return json;
    }).catch(function () {
      clearTimeout(timer);
      return null;
    });
  }

  function probeServer() {
    var candidates = [API_BASE];
    if (API_BASE !== "http://127.0.0.1:8787") candidates.push("http://127.0.0.1:8787");
    return candidates.reduce(function (chain, base) {
      return chain.then(function (found) {
        if (found) return found;
        return probeHealth(base).then(function (caps) { return caps ? { base: base, caps: caps } : null; });
      });
    }, Promise.resolve(null)).then(function (found) {
      if (found) {
        API_BASE = found.base;
        MCP_BASE = found.base || location.origin;
        state.serverCaps = found.caps;
      } else {
        state.serverCaps = null;
      }
      return state.serverCaps;
    });
  }

  function serverIsGo() {
    return !!(state.serverCaps && state.serverCaps.backend === "go");
  }

  // 大模型配置：只用使用者在浏览器里填的 Key（直连）；没填完整时走本地规则
  function llmConfigFor() {
    return { key: readKey("llm"), baseUrl: readKey("llmBaseUrl"), model: readKey("llmModel") };
  }

  var AMAP_IMAGE_HOST = /(^|\.)(amap\.com|autonavi\.com|alicdn\.com)$/i;
  // 高德图床没有给 Canvas 开 CORS，导出海报前走后端图片代理，避免画布被污染
  function posterImageSrc(url) {
    if (!url) return "";
    var abs = /^\/\//.test(url) ? "https:" + url : url;
    if (!/^https?:\/\//i.test(abs)) return abs;
    if (!serverIsGo() || !state.serverCaps.imageProxy) return abs;
    var host = (abs.match(/^https?:\/\/([^\/?#:]+)/i) || [])[1] || "";
    if (!AMAP_IMAGE_HOST.test(host)) return abs;
    return API_BASE + "/api/image-proxy?url=" + encodeURIComponent(abs);
  }

  function pushWebhook(url, payload) {
    if (serverIsGo()) {
      return fetch(API_BASE + "/api/webhook/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url, payload: payload }),
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error(data.error || "服务端推送失败（HTTP " + res.status + "）");
          return { ok: !!data.ok, status: data.status || 0 };
        });
      });
    }
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(function (res) {
      return { ok: res.ok, status: res.status };
    }).catch(function () {
      throw new Error("无法直连目标地址（跨域或未启动），已可点右侧复制 cURL");
    });
  }

  function buildMcpClientConfig(client) {
    var url = MCP_BASE + "/mcp";
    if (client === "cli") {
      return (
        "# 1. 直接运行 lenspin CLI Skill（详见 gaode/planA/cli/SKILL.md）\n" +
        "node gaode/planA/cli/lenspin.mjs --preset shanghai --out ./lenspin-out --amap-key \"$AMAP_WEB_KEY\"\n\n" +
        "# 2. 或启动寻镜对外 MCP 并通过 JSON-RPC 调用\n" +
        "PORT=8788 node gaode/planA/mcp/server.mjs\n" +
        "curl -s " + url + " \\\n" +
        "  -H 'Content-Type: application/json' \\\n" +
        "  -H 'Accept: application/json, text/event-stream' \\\n" +
        "  -d '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}'"
      );
    }
    if (client === "dify") {
      return JSON.stringify({
        transport: "streamable-http",
        server_url: url,
        tools: ["lenspin_select_locations", "lenspin_get_storyboard", "lenspin_check_continuity", "lenspin_export_amap_checkin"],
      }, null, 2);
    }
    var keyName = client === "libtv" ? "lenspin-spatial-scenes" : "lenspin";
    return JSON.stringify({
      mcpServers: (function () {
        var o = {};
        o[keyName] = { url: url };
        return o;
      })(),
    }, null, 2);
  }

  function buildMcpToolPayload(toolName) {
    var sb = buildStoryboardPayload();
    if (toolName === "lenspin_check_continuity") {
      return JSON.stringify({
        tool: "lenspin_check_continuity",
        project: sb.project,
        summary: sb.continuity,
        edges: WS.scenes.slice(1).map(function (sc, idx) {
          var prev = WS.scenes[idx];
          var storyEdge = edgeStory(prev, sc);
          return {
            fromShot: prev.no,
            toShot: sc.no,
            pass: !storyEdge.isErr,
            distance: storyEdge.label,
            action: storyEdge.isErr ? "recommend_replace_with_nearby_poi" : "keep",
          };
        }),
      }, null, 2);
    }
    if (toolName === "lenspin_export_amap_checkin") {
      return JSON.stringify({
        tool: "maps_schema_personal_map",
        title: "《" + WS.project.title + "》漫剧同款真实打卡地图",
        points: sb.shots.map(function (s) {
          return { name: s.name, poiId: s.poiId, lon: s.location.lon, lat: s.location.lat };
        }),
      }, null, 2);
    }
    return JSON.stringify({ tool: "lenspin_get_storyboard", result: sb }, null, 2);
  }

  function buildComfyQueueJson() {
    var sb = buildStoryboardPayload();
    return {
      workflow: "lenspin_comfyui_batch_v1",
      project: sb.project,
      batch: sb.shots.map(function (s) {
        return {
          shot_id: "shot_0" + s.shot,
          poi_id: s.poiId,
          positive_prompt: s.positive || s.prompt || "",
          negative_prompt: s.negative || "",
          camera_meta: { azimuth_deg: s.cameraAzimuth, sun_azimuth_deg: s.sun.azimuth, light_type: s.sun.lightType },
        };
      }),
    };
  }

  function buildMarkdownPrompts() {
    var sb = buildStoryboardPayload();
    return (
      "# 《" + sb.project + "》AI 漫剧空间分镜 Prompt（" + platformLabel(state.promptPlatform) + "格式）\n\n" +
      sb.shots.map(function (s) {
        return (
          "## 镜 0" + s.shot + " · " + s.name + "（高德 POI: " + s.poiId + "）\n" +
          "- 时段与光影：" + s.timeWindow + (s.cameraAzimuth == null ? "" : " · 机位 " + s.cameraAzimuth + "°") + (s.sun.lightType ? " · " + s.sun.lightType + "（几何推算）" : "") + "\n" +
          (s.shotPrompts
            ? "- 高德事实：" + (s.anchors || []).join(" / ") + "\n- 画面补全：" + (s.fills || []).join(" / ") + "\n" +
              (s.lightMirror ? "- 正反打光比：" + s.lightMirror + "\n" : "") +
              "- 建立镜头：\n" + s.shotPrompts.establishing + "\n- 人物正打：\n" + s.shotPrompts.facing + "\n- 人物反打：\n" + s.shotPrompts.reverse + "\n"
            : "- 提示词：\n" + s.prompt + "\n")
        );
      }).join("\n")
    );
  }

  // 只有高德预报覆盖了拍摄日，天气才写进 Prompt；否则宁可不写，也不把今天的天气安在拍摄日上
  function shootDayWeather() {
    var pack = state.weatherPack;
    if (!pack || !pack.coversDate || !pack.summary || pack.summary === "天气未返回") return "";
    return state.isRain ? (pack.rainSummary || pack.summary) : pack.summary;
  }

  function weatherLabel() {
    var pack = state.weatherPack;
    if (pack && pack.summary && pack.summary !== "天气未返回") {
      if (state.isRain && pack.coversDate) return pack.rainSummary || pack.summary;
      return pack.summary + (pack.coversDate ? "" : " · 预报未覆盖拍摄日");
    }
    return state.isRain ? WS.project.weatherRain : WS.project.weatherClear;
  }

  function weatherTitle() {
    var pack = state.weatherPack;
    if (amapCfg().mock) return "天气来自前端 mock，没有请求高德。";
    if (!pack || pack.liveError) return "打开后改选室内备选。天气还没从高德返回。";
    var when = pack.queriedAt ? "查询于 " + String(pack.queriedAt).slice(0, 16).replace("T", " ") : "";
    if (!pack.coversDate) return "高德预报没有覆盖 " + state.shootDate + "。" + when;
    return (pack.rainOnDate ? "拍摄日预报有降水。" : "拍摄日预报没有降水。") + when;
  }

  function recallNote() {
    if (amapCfg().mock) {
      return readKey("amapWeb")
        ? "当前是模拟地图（没填高德 JS Key）：地点和天气是本地样例；路线、专属地图和千舆客流用你的 Web 服务 Key 查真实接口。"
        : "当前是模拟模式，没有请求高德：地点、天气、路网和客流都是本地模拟数据。在「设置」里填入自己的高德 Key 后改为真实查询。";
    }
    if (state.recall.source === "recorded") {
      return "这是录制于 " + (state.recall.queriedAt || "更早") + " 的高德回放，不是刚刚的实时查询。";
    }
    if (state.recall.source === "live") {
      return "地点、周边和路网来自这次高德查询" + (state.recall.queriedAt ? "（" + state.recall.queriedAt + "）" : "") + "。角标只计已经返回的调用。";
    }
    if (state.weatherPack && state.weatherPack.queriedAt) {
      return "天气来自高德 " + state.weatherPack.queriedAt + "。地点仍是内置样例，进入勘景页检索后改为实时召回。";
    }
    return "当前是内置样例。进入勘景页检索后，地点、后勤、业态和路网改为高德实时结果；失败时回放最近一次成功记录。";
  }

  function setParseProgress(on, text, pct) {
    var box = document.getElementById("parseProgress");
    var step = document.getElementById("parseProgressStep");
    var bar = document.getElementById("parseProgressBar");
    if (box) box.hidden = !on;
    if (step && text) step.textContent = text;
    if (bar && pct != null) bar.style.width = pct + "%";
  }

  function dumpRoads() {
    var out = [];
    Object.keys(roadCache).forEach(function (key) {
      var hit = roadCache[key];
      if (!hit || hit.status !== "ok") return;
      var bits = key.split(">");
      if (bits.length !== 2) return;
      out.push({
        from: bits[0].split(",").map(Number),
        to: bits[1].split(",").map(Number),
        hit: hit,
      });
    });
    return out;
  }

  function restoreSnapshot(snap) {
    applyRecall({ scenes: snap.scenes, queriedAt: snap.recordedAt }, {
      city: snap.city || WS.project.city, title: snap.title, scriptText: snap.scriptText, source: "recorded", note: "录制回放",
    });
    (snap.roads || []).forEach(function (item) {
      if (item.from && item.to && item.hit) storeRoad(item.from, item.to, item.hit);
    });
    invalidatePlan();
    if (state.projectMode === "live") solveJointSelection();
    renderAll(false);
  }

  function requestMissing(jobs) {
    var pending = (jobs || []).filter(function (job) {
      var hit = roadOf(job.fromLl, job.toLl);
      return !(hit && (hit.status === "ok" || hit.status === "error"));
    });
    if (!pending.length || state.roadAbort) return Promise.resolve();
    var chunks = [];
    var i;
    for (i = 0; i < pending.length; i += 6) chunks.push(pending.slice(i, i + 6));
    var chain = Promise.resolve();
    chunks.forEach(function (chunk, idx) {
      chain = chain.then(function () {
        if (state.roadAbort) return;
        setAmapBadge("loading", "路网 " + Math.min(pending.length, (idx + 1) * 6) + "/" + pending.length);
        return requestRoads(chunk).then(function () {
          var note = roadFailureNote();
          if (note && /安全密钥|不能调用|INVALID|USERKEY|Web 服务/.test(note)) state.roadAbort = true;
        });
      });
    });
    return chain;
  }

  function ensureMatrixThenSolve() {
    if (state.projectMode === "comic") return refreshComicRoads();
    var token = (state.matrixToken || 0) + 1;
    state.matrixToken = token;
    state.roadAbort = false;
    var jobs = matrixJobs(WS.scenes, state.isRain);
    return requestMissing(jobs).then(function () {
      if (token !== state.matrixToken) return;
      solveJointSelection();
      return requestMissing(jobsFromBlocks(getPlan().blocks));
    }).then(function () {
      if (token !== state.matrixToken) return;
      solveJointSelection();
      renderAll(false);
      if (amapMap) setAmapBadge("on", "高德 JS API " + ((window.AMap && window.AMap.v) || "") + " · 3D");
    });
  }

  function refreshComicRoads() {
    var pairs = [];
    for (var i = 1; i < WS.scenes.length; i++) {
      var from = activeCandidate(WS.scenes[i - 1]);
      if (!from || transitionOf(WS.scenes[i]) === "cut") continue;
      // 备选也要算步行，推荐和风险才有依据
      WS.scenes[i].candidates.forEach(function (to) {
        if (!comicRoads.has(routeKey(from.lnglat, to.lnglat))) pairs.push({ fromLl: from.lnglat, toLl: to.lnglat });
      });
    }
    if (!pairs.length) return Promise.resolve();
    return workspaceApi.fetchRouteMatrix(pairs, { walkOnly: true }).then(function () {
      if (state.projectMode !== "comic") return;
      if (state.tab === "assets") renderPanel(false);
      renderMapOverlay();
      if (state.traceOpen) renderTraceDrawer();
      else syncTraceChrome();
    });
  }

  var districtToken = 0;
  function refreshDistrict() {
    if (!amapMap) return Promise.resolve();
    var token = ++districtToken;
    var city = currentCityName();
    var isCurrent = function () { return token === districtToken && currentCityName() === city; };
    return drawDistrict(amapMap, city, isCurrent).then(function (rings) {
      if (isCurrent()) state.districtRings = rings || [];
    }).catch(function () {
      if (isCurrent()) state.districtRings = [];
    });
  }

  function refreshWeather() {
    var project = WS.project;
    var city = currentCityName();
    var date = state.shootDate;
    return amapScriptReady.then(function () {
      if (!window.AMap) return null;
      return fetchCityWeather(city, date);
    }).then(function (pack) {
      if (!pack || project !== WS.project || city !== currentCityName() || date !== state.shootDate) return null;
      state.weatherPack = pack;
      if (pack.summary && pack.summary !== "天气未返回") WS.project.weatherClear = pack.summary;
      if (pack.rainSummary) WS.project.weatherRain = pack.rainSummary;
      if (!state.weatherManual && pack.coversDate && pack.rainOnDate !== state.isRain) {
        state.isRain = !!pack.rainOnDate;
        var vp = document.getElementById("mapViewport");
        if (vp) vp.classList.toggle("is-rain", state.isRain);
        if (amapMap) amapMap.setMapStyle(state.isRain ? "amap://styles/grey" : (amapCfg().mapStyle || "amap://styles/light"));
      }
      return pack;
    }).catch(function () { return null; });
  }

  function bootLiveLayers() {
    var start = function () { addBuildingLayer(amapMap); };
    if (window.AMap && !window.AMap.Buildings) window.AMap.plugin(["AMap.Buildings"], start);
    else start();
    if (state.showSatellite) setSatelliteLayer(amapMap, true);
    if (state.showTraffic) setTrafficLayer(amapMap, true);
    refreshDistrict();
    refreshWeather().then(function () { if (currentScriptStep().ready) return ensureMatrixThenSolve(); });
  }

  function applyRecall(built, meta) {
    WS.scenes = built.scenes;
    state.masters = {};
    WS.project.city = meta.city;
    WS.project.title = meta.title || meta.city + " · " + built.scenes.length + " 幕";
    state.resultScript = meta.scriptText || WS.project.scriptText;
    state.resultKey = null;
    reattachMasters();
    state.activeSceneId = built.scenes[0].id;
    state.pins = {};
    state.guideCache = {};
    state.spatialCaptures = {};
    state.canvasNodePos = null;
    state.canvasInited = false;
    state.adopted = false;
    state.personalMap = null;
    state._sun = null;
    state.recall = { source: meta.source || "live", queriedAt: built.queriedAt, note: meta.note || "" };
    clearRoadCache();
    invalidatePlan();
  }

  function runScriptRecall(targetTab) {
    if (!currentScriptStep().canParse) return;
    var text = WS.project.scriptText;
    var city = currentCityName();
    var scope = state.scopeMode;
    var area = state.areaText;
    var ring = state.pickPath;
    if (scope === "polygon" && (!ring || ring.length < 3)) {
      showToast("先在地图上框选取景范围，或清除框选后按区域召回");
      return;
    }
    var inputKey = currentScriptKey();
    var example = activePresets().find(function (item) { return item.city === city && item.scriptText === text; });
    var title = example && (example.title || example.label);
    if (!title && city === "上海" && text === liveExampleText) title = "外滩晨昏";
    var token = ++state.parseToken;
    var comic = targetTab === "assets";
    state.parsingKey = inputKey;
    syncScriptStepChrome();
    renderPanel(false);
    setParseProgress(true, "正在拆分场次", 8);
    workspaceApi.recallScriptLocations(text, {
      llm: comic && example ? null : llmConfigFor(),
      onParsed: function (parsed) {
        if (token === state.parseToken) setParseProgress(true, parsed.source === "llm" ? "大模型已拆场，开始地点检索" : (amapCfg().mock ? "规则拆场 · 开始模拟检索" : "规则拆场 · 开始高德检索"), 16);
      },
      context: async function () {
        await refreshDistrict();
        if (token !== state.parseToken) throw new Error("剧本输入已更改");
        var geo = area && scope !== "polygon" ? await geocodeInCity(city, area) : null;
        if (token !== state.parseToken) throw new Error("剧本输入已更改");
        if (comic && area && scope !== "polygon" && !geo) throw new Error("高德未找到片区「" + area + "」");
        var scopeRing = scope === "polygon" && ring && ring.length >= 3 ? ring : null;
        return {
          city: city, comic: comic, scopeRing: scopeRing,
          polygon: scopeRing ? new AMap.Polygon({ path: scopeRing }) : null,
          areaCenter: geo ? new AMap.LngLat(geo.lnglat[0], geo.lnglat[1]) : null,
          rings: state.districtRings,
          keepPending: comic,
          onProgress: function (msg) { if (token === state.parseToken) setParseProgress(true, msg, 58); },
        };
      },
    }).then(function (pack) {
      if (token !== state.parseToken) return;
      if (!pack.built.scenes.length) throw new Error((pack.built.missing || []).join("、") || "没有召回到地点");
      applyRecall(pack.built, { city: city, title: title, scriptText: text, source: "live", note: pack.parsed.llmError || "" });
      state.liveMerchants = null;
      if (!comic) fetchNearbyMerchants(city, WS.scenes).then(function (shops) {
        if (token !== state.parseToken) return;
        state.liveMerchants = shops || [];
        if (state.tab === "publish" || state.tab === "schedule") renderPanel(false);
      }).catch(function () { if (token === state.parseToken) state.liveMerchants = []; });
      if (comic) {
        saveSnapshot({ source: "live", city: city, title: WS.project.title, scriptText: text, inputKey: inputKey, scenes: WS.scenes, roads: [], weather: state.weatherPack }, "comic");
        finishScriptStep(inputKey);
        var matched = WS.scenes.length - pack.built.missing.length;
        showToast((amapCfg().mock ? "mock 找到 " : "高德找到 ") + matched + " 场候选，" + pack.built.missing.length + " 场待选景");
        return;
      }
      setParseProgress(true, "求解前拉取相邻场次路网", 82);
      return ensureMatrixThenSolve().then(function () {
        if (token !== state.parseToken) return;
        var snap = saveSnapshot({
          source: "live",
          city: city,
          title: WS.project.title,
          scriptText: text,
          inputKey: inputKey,
          scenes: WS.scenes,
          roads: dumpRoads(),
          weather: state.weatherPack,
        });
        state.recall.queriedAt = snap.recordedAt;
        state.recall.source = "live";
        finishScriptStep(inputKey);
        var miss = pack.built.missing.length ? "。未命中：" + pack.built.missing.join("、") : "";
        var llmNote = pack.parsed.source === "rules" && pack.parsed.llmError ? "。大模型不可用，已改用规则拆场" : "";
        showDecisionToast((amapCfg().mock ? "已用 mock 检索 " : "已用高德检索 ") + WS.scenes.length + " 幕并完成联合选点" + miss + llmNote);
      });
    }).catch(function (err) {
      if (token !== state.parseToken) return;
      state.parsingKey = null;
      setParseProgress(false);
      var snap = loadSnapshot(comic ? "comic" : "live");
      if (snap && (snap.inputKey === inputKey ||
          (!snap.inputKey && scope === "city" && !area && snap.city === city && snap.scriptText === text))) {
        restoreSnapshot(snap);
        finishScriptStep(inputKey);
        showToast("检索失败（" + (err.message || "未知原因") + "），已回放录制于 " + snap.recordedAt);
        return;
      }
      state.recallFailKey = inputKey;
      syncScriptStepChrome();
      renderPanel(false);
      showToast("检索失败（" + (err.message || "未知原因") + "）。可在勘景页调整取景条件后重试");
    });
  }

  // 检索结果落地后只刷新当前页，不强制跳页：用户可能在检索期间已切回剧本页
  function finishScriptStep(inputKey) {
    state.resultKey = inputKey;
    state.parsingKey = null;
    state.recallFailKey = null;
    setParseProgress(false);
    renderAll(false);
    centerMap(false); // 换了城市后地点才到齐，按新候选点重新取景
    if (state.tab === "assets") refreshComicRoads();
  }

  // quiet：「一键展示」清场用，只还原天气，不弹对比浮层与提示
  function toggleRain(quiet) {
    var turningOn = !state.isRain;
    var before = snapshotShotBoard();
    state.isRain = turningOn;
    state.weatherManual = true;
    state.pins = {};
    state.routePreview = null;
    state.adopted = false;
    state.personalMap = null;
    hideRainShift();
    var vp = document.getElementById("mapViewport");
    if (vp) {
      vp.classList.toggle("is-rain", state.isRain);
      vp.classList.remove("is-rain-flash");
      void vp.offsetWidth;
      vp.classList.add("is-rain-flash");
      setTimeout(function () { vp.classList.remove("is-rain-flash"); }, 820);
    }
    if (amapMap) amapMap.setMapStyle(state.isRain ? "amap://styles/grey" : (amapCfg().mapStyle || "amap://styles/light"));
    ensureMatrixThenSolve().then(function () {
      if (quiet === true) {
        renderMapSpots();
        return;
      }
      var after = snapshotShotBoard();
      state.rainShift = buildRainShift(before, after, turningOn);
      renderRainShift();
      renderMapSpots();
      clearTimeout(rainShiftTimer);
      rainShiftTimer = setTimeout(function () { hideRainShift(); }, 7800);
      showToast(turningOn ? "雨天预案已切换：室内备选与排期见地图浮层" : "已退出雨天预案：对比变化见地图浮层");
    });
  }

  function setMcpOpen(open) {
    state.mcpOpen = open;
    var drawer = document.getElementById("mcpDrawer");
    if (!drawer) return;
    drawer.classList.toggle("is-open", open);
    drawer.setAttribute("aria-hidden", open ? "false" : "true");
    var btn = document.getElementById("openMcpDrawerBtn");
    if (btn) btn.classList.toggle("is-on", open);
    if (open) {
      if (state.traceOpen) setTraceOpen(false);
      renderMcpDrawer();
    }
  }

  function renderMcpDrawer() {
    mcpRenderToken += 1;
    var body = document.getElementById("mcpDrawerBody");
    if (!body) return;
    var tabBtns = [
      { id: "server", label: "MCP Server" },
      { id: "export", label: "平台资产包" },
      { id: "webhook", label: "Webhook 推送" },
    ].map(function (t) {
      return '<button type="button" class="mcp-tab-btn' + (state.mcpTab === t.id ? " is-active" : "") + '" data-mcp-tab="' + t.id + '">' + t.label + "</button>";
    }).join("");

    var contentHtml = "";
    if (state.mcpTab === "server") {
      var clientBtns = [
        { id: "cursor", label: "Cursor / Claude" },
        { id: "libtv", label: "LibTV 漫剧" },
        { id: "dify", label: "Dify / n8n" },
        { id: "cli", label: "CLI Skill" },
      ].map(function (c) {
        return '<button type="button" class="seg-pill' + (state.mcpClient === c.id ? " is-active" : "") + '" data-mcp-client="' + c.id + '">' + c.label + "</button>";
      }).join("");

      var tools = [
        { id: "lenspin_select_locations", desc: "把剧本交进来，返回每幕命中的关键词、选中的点和拍摄顺序" },
        { id: "lenspin_get_storyboard", desc: "返回当前画布的 POI、机位朝向、太阳高度角和提示词" },
        { id: "lenspin_check_continuity", desc: "校验同集相邻镜头地理距离与跨区穿帮，返回邻近替换建议" },
        { id: "lenspin_export_amap_checkin", desc: "把当前定稿点位打成高德 personal_map 点位包，不代发高德请求" },
      ].map(function (tl) {
        return (
          '<button type="button" class="mcp-tool-btn' + (state.mcpToolPreview === tl.id ? " is-active" : "") + '" data-mcp-tool="' + tl.id + '">' +
          "<code>" + tl.id + "</code><span>" + tl.desc + "</span></button>"
        );
      }).join("");

      contentHtml =
        '<div class="mcp-card">' +
        '<div class="mcp-card-head"><strong>1. 本机对外 MCP</strong><span class="status-chip status-chip--off" id="mcpLiveChip">检测中</span></div>' +
        '<p class="mcp-card-desc">其他 AI 把剧本交给 <code>lenspin_select_locations</code>。服务没开时，在仓库根目录执行 <code>node gaode/planA/mcp/server.mjs</code>。</p>' +
        '<p class="mcp-endpoint" id="mcpEndpoint">' + esc(MCP_BASE + "/mcp") + "</p>" +
        '<div class="pill-row" style="margin-bottom:9px;">' + clientBtns + "</div>" +
        '<pre class="mcp-code" id="mcpConfigCode">' + esc(buildMcpClientConfig(state.mcpClient)) + "</pre>" +
        '<div class="mcp-action-row">' +
        '<button type="button" class="uri-btn" id="copyMcpConfigBtn">复制接入配置</button>' +
        "</div></div>" +
        '<div class="mcp-card">' +
        '<div class="mcp-card-head"><strong>2. 实调工具</strong><span class="status-chip status-chip--ok">' + esc(platformLabel(state.promptPlatform)) + "</span></div>" +
        '<p class="mcp-card-desc">实调「按剧本选景」时，提交工作台里的剧本文本、拍摄日和四维权重。对不上候选池的地点会标未核验。</p>' +
        '<div class="mcp-tool-list">' + tools + "</div>" +
        '<pre class="mcp-code" id="mcpToolCode">正在连接本机 MCP…</pre>' +
        '<div class="mcp-action-row">' +
        '<button type="button" class="uri-btn" id="mcpCallToolBtn">实调当前工具</button>' +
        '<button type="button" class="uri-btn uri-btn--ghost" id="copyMcpPayloadBtn">复制返回 JSON</button>' +
        "</div></div>";
    } else if (state.mcpTab === "export") {
      var platPills = PLATFORMS.map(function (p) {
        return '<button type="button" class="seg-pill' + (state.promptPlatform === p.id ? " is-active" : "") + '" data-mcp-plat="' + p.id + '">' + esc(p.label) + "</button>";
      }).join("");
      contentHtml =
        '<div class="mcp-card">' +
        '<div class="mcp-card-head"><strong>目标生图 / 视频平台模板</strong></div>' +
        '<p class="mcp-card-desc">旧版格式仅用于真人剧工作台的外部对接。</p>' +
        '<div class="pill-row">' + platPills + "</div></div>" +
        '<div class="mcp-card">' +
        '<div class="mcp-card-head"><strong>一键导出到外部漫剧工具</strong></div>' +
        '<div style="display:flex;flex-direction:column;gap:8px;">' +
        '<div class="export-card"><div><strong>完整空间分镜包 (.json)</strong><span>含真实 poi_id、GCJ-02 坐标、3D 机位、太阳夹角与连续性结论</span></div><button type="button" class="ghost-btn" id="mcpDlStoryboardBtn">下载</button></div>' +
        '<div class="export-card"><div><strong>全集 Prompt 清单 (Markdown)</strong><span>按「' + esc(platformLabel(state.promptPlatform)) + '」格式整理，直接粘贴进即梦 / 可灵 / LibTV</span></div><button type="button" class="ghost-btn" id="mcpCopyMdBtn">复制</button></div>' +
        '<div class="export-card"><div><strong>ComfyUI 批量队列 (.json)</strong><span>含正负提示词与空间机位元数据，适配节点批处理</span></div><button type="button" class="ghost-btn" id="mcpDlComfyBtn">下载</button></div>' +
        "</div></div>";
    } else {
      var webhookVal = readKey("webhook");
      var payloadStr = JSON.stringify(buildStoryboardPayload(), null, 2);
      contentHtml =
        '<div class="mcp-card">' +
        '<div class="mcp-card-head"><strong>推送场景包到外部 Webhook / ComfyUI</strong></div>' +
        '<p class="mcp-card-desc">填写外部工作流接收地址，发送当前项目的空间数据。</p>' +
        '<input type="text" class="city-input" id="mcpWebhookInput" placeholder="https://your-workflow.local/webhook/lenspin" value="' + esc(webhookVal) + '" />' +
        '<div class="mcp-action-row">' +
        '<button type="button" class="uri-btn" id="mcpPushWebhookBtn">推送场景包 ↗</button>' +
        '<button type="button" class="uri-btn uri-btn--ghost" id="mcpCopyCurlBtn">复制 cURL</button>' +
        "</div></div>" +
        '<div class="mcp-card">' +
        '<div class="mcp-card-head"><strong>待发送 Scene Pack 载荷</strong></div>' +
        '<pre class="mcp-code">' + esc(payloadStr) + "</pre></div>";
    }

    var footerBanner =
      '<div class="mcp-amap-banner">' +
      "<div><strong>剧播后 · 高德打卡</strong><span>在发布页查看可提交的点位</span></div>" +
      '<button type="button" class="ghost-btn" id="mcpJumpPublishBtn">去发布 →</button>' +
      "</div>";

    body.innerHTML = '<div class="mcp-tabs">' + tabBtns + "</div>" + contentHtml + footerBanner;

    body.querySelectorAll("[data-mcp-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.mcpTab = b.getAttribute("data-mcp-tab");
        renderMcpDrawer();
      });
    });
    body.querySelectorAll("[data-mcp-client]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.mcpClient = b.getAttribute("data-mcp-client");
        renderMcpDrawer();
      });
    });
    body.querySelectorAll("[data-mcp-tool]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.mcpToolPreview = b.getAttribute("data-mcp-tool");
        renderMcpDrawer();
      });
    });
    body.querySelectorAll("[data-mcp-plat]").forEach(function (b) {
      b.addEventListener("click", function () {
        state.promptPlatform = b.getAttribute("data-mcp-plat");
        renderPanel(false);
        renderMcpDrawer();
        showToast("已切换为「" + platformLabel(state.promptPlatform) + "」Prompt 格式");
      });
    });

    var copyCfg = body.querySelector("#copyMcpConfigBtn");
    if (copyCfg) {
      copyCfg.addEventListener("click", function () {
        copyText(buildMcpClientConfig(state.mcpClient));
        showToast("已复制 MCP 客户端接入配置");
      });
    }
    var copyPay = body.querySelector("#copyMcpPayloadBtn");
    if (copyPay) {
      copyPay.addEventListener("click", function () {
        copyText(buildMcpToolPayload(state.mcpToolPreview));
        showToast("已复制 " + state.mcpToolPreview + " 返回 JSON");
      });
    }
    var dlSb = body.querySelector("#mcpDlStoryboardBtn");
    if (dlSb) dlSb.addEventListener("click", exportAssetsJson);

    var copyMd = body.querySelector("#mcpCopyMdBtn");
    if (copyMd) {
      copyMd.addEventListener("click", function () {
        copyText(buildMarkdownPrompts());
        showToast("已复制全集「" + platformLabel(state.promptPlatform) + "」Markdown 分镜 Prompt");
      });
    }
    var dlComfy = body.querySelector("#mcpDlComfyBtn");
    if (dlComfy) {
      dlComfy.addEventListener("click", function () {
        downloadJson("lenspin-comfyui-queue.json", buildComfyQueueJson());
        showToast("已导出 ComfyUI 批量队列 JSON");
      });
    }

    var whInput = body.querySelector("#mcpWebhookInput");
    var whPush = body.querySelector("#mcpPushWebhookBtn");
    var whCurl = body.querySelector("#mcpCopyCurlBtn");
    if (whInput) {
      whInput.addEventListener("input", function () {
        writeKey("webhook", whInput.value.trim());
      });
    }
    if (whPush && whInput) {
      whPush.addEventListener("click", function () {
        var url = whInput.value.trim();
        writeKey("webhook", url);
        if (!url) { showToast("请先填写外部 Webhook 接收地址"); return; }
        showToast("正在推送空间场景包到外部工作流…");
        pushWebhook(url, buildStoryboardPayload()).then(function (result) {
          if (result.ok) showToast("推送成功（HTTP " + result.status + "）");
          else showToast("目标返回 HTTP " + result.status + "，可改用 cURL 调试");
        }).catch(function (err) {
          showToast(err && err.message ? err.message : "推送失败，可改用 cURL 调试");
        });
      });
    }
    if (whCurl && whInput) {
      whCurl.addEventListener("click", function () {
        var url = whInput.value.trim() || "https://your-workflow.local/webhook/lenspin";
        var cmd = "curl -X POST " + JSON.stringify(url) + " \\\n  -H 'Content-Type: application/json' \\\n  -d '" + JSON.stringify(buildStoryboardPayload()) + "'";
        copyText(cmd);
        showToast("已复制场景包推送 cURL 命令");
      });
    }

    var jumpPub = body.querySelector("#mcpJumpPublishBtn");
    if (jumpPub) {
      jumpPub.addEventListener("click", function () {
        setMcpOpen(false);
        setTab("publish");
      });
    }
    var callBtn = body.querySelector("#mcpCallToolBtn");
    if (callBtn) {
      callBtn.addEventListener("click", function () {
        refreshMcpLive(mcpRenderToken, true);
      });
    }
    if (state.mcpTab === "server") refreshMcpLive(mcpRenderToken, false);
  }

  var mcpRenderToken = 0;

  function mcpRpc(method, params) {
    return fetch(API_BASE + "/mcp", {
      method: "POST",
      headers: Object.assign({
        "Content-Type": "application/json",
        "Accept": "application/json, text/event-stream",
      }, webKeyHeader()),
      body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method: method, params: params || {} }),
    }).then(function (res) {
      return res.json().then(function (body) {
        if (!res.ok || body.error) {
          var message = (body.error && body.error.message) || ("HTTP " + res.status);
          throw new Error(message);
        }
        return body;
      });
    });
  }

  function publishMcpSession() {
    var board = buildStoryboardPayload();
    board.shootDate = state.shootDate;
    return fetch(API_BASE + "/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        storyboard: board,
        shootDate: state.shootDate,
        isRain: state.isRain,
      }),
    }).then(function (res) {
      if (!res.ok) throw new Error("发布画布失败");
      return res.json();
    });
  }

  function mcpToolArguments(name) {
    if (name !== "lenspin_select_locations") return {};
    var box = document.getElementById("scriptTextarea");
    return {
      script: box ? box.value : (WS.project.scriptText || ""),
      shootDate: state.shootDate,
      isRain: state.isRain,
      weights: {
        fit: state.weights.fit,
        route: state.weights.route,
        rep: state.weights.rep,
        logistics: state.weights.logistics,
      },
    };
  }

  function callMcpTool(name) {
    return mcpRpc("tools/call", { name: name, arguments: mcpToolArguments(name) }).then(function (msg) {
      var content = msg.result && msg.result.content && msg.result.content[0];
      var text = content && content.text ? content.text : JSON.stringify(msg.result, null, 2);
      try { return JSON.stringify(JSON.parse(text), null, 2); }
      catch (e) { return text; }
    });
  }

  function setMcpDot(online) {
    state.mcpOnline = !!online;
    document.querySelectorAll("[data-mcp-dot]").forEach(function (dot) {
      dot.hidden = !state.mcpOnline;
    });
  }

  function refreshMcpLive(token, force) {
    var chip = document.getElementById("mcpLiveChip");
    var pre = document.getElementById("mcpToolCode");
    if (chip) {
      chip.textContent = "检测中";
      chip.className = "status-chip status-chip--off";
    }
    fetch(MCP_BASE + "/health").then(function (res) {
      if (!res.ok) throw new Error("offline");
      return res.json();
    }).then(function () {
      if (token !== mcpRenderToken && !force) return null;
      setMcpDot(true);
      if (chip) {
        chip.textContent = "在线";
        chip.className = "status-chip status-chip--ok";
      }
      return publishMcpSession();
    }).then(function (published) {
      if (!published) return null;
      if (token !== mcpRenderToken && !force) return null;
      if (pre) pre.textContent = "画布已发布，正在调用 " + state.mcpToolPreview + "…";
      return callMcpTool(state.mcpToolPreview);
    }).then(function (text) {
      if (!text) return;
      if (token !== mcpRenderToken && !force) return;
      if (pre) pre.textContent = text;
    }).catch(function () {
      setMcpDot(false);
      if (token !== mcpRenderToken && !force) return;
      if (chip) {
        chip.textContent = "未启动";
        chip.className = "status-chip status-chip--off";
      }
      if (pre) {
        pre.textContent = serverIsGo()
          ? "Go 后端已在 " + MCP_BASE + " 托管页面，但 MCP 没在听上游。\n\n请另开一个终端，在仓库根目录执行：\nPORT=8788 node gaode/planA/mcp/server.mjs\n\n（Go 后端的 MCP_UPSTREAM 默认指向 http://127.0.0.1:8788）"
          : "本机 MCP 没在听 " + MCP_BASE + "/mcp\n\n在仓库根目录执行：\nnode gaode/planA/mcp/server.mjs";
      }
    });
  }

  /* 没有地点照片时，用抽象地形作装饰，不把示意图当作实景。 */
  var SCRIPT_SCENE_ART =
    '<svg class="script-scene-art" viewBox="0 0 180 140" preserveAspectRatio="xMidYMid slice" focusable="false">' +
      '<path class="script-scene-grid" d="M22 0v140M56 0v140M90 0v140M124 0v140M158 0v140M0 19h180M0 53h180M0 87h180M0 121h180"/>' +
      '<path class="script-scene-orbit" d="M98 41a30 30 0 1 1 60 0 30 30 0 1 1-60 0Z"/>' +
      '<circle class="script-scene-sun" cx="128" cy="41" r="20"/>' +
      '<path class="script-scene-far" d="M0 77C23 66 40 77 63 77c35 0 47-27 79-21 17 3 26 9 38 7v77H0Z"/>' +
      '<path class="script-scene-near" d="M0 93c30-25 43-12 68-3 36 13 61 19 112-7v57H0Z"/>' +
      '<path class="script-scene-contours" d="M-3 104c33-26 46-13 70-4 36 13 65 21 117-6M-3 115c33-26 46-13 70-4 36 13 65 21 117-6M-3 126c33-26 46-13 70-4 36 13 65 21 117-6M-3 137c33-26 46-13 70-4 36 13 65 21 117-6"/>' +
      '<path class="script-scene-corners" d="M12 27V12h15m126 0h15v15M12 113v15h15m126 0h15v-15M49 34v10m-5-5h10"/>' +
    '</svg>';

  var SCRIPT_SCENE_PIN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 10c0 5-7 10-7 10s-7-5-7-10a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2.25"/></svg>';

  var SCRIPT_SCENE_EDIT =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 6 4 4M5 19l4.5-1 10-10a1.4 1.4 0 0 0 0-2l-1.5-1.5a1.4 1.4 0 0 0-2 0l-10 10L5 19Z"/></svg>';

  var SCRIPT_PERIODS = [
    { tone: "dawn", tag: "清晨", re: /晨光|清晨|日出|黎明|早晨|凌晨/ },
    { tone: "dusk", tag: "黄昏", re: /黄昏|日落|傍晚|夕阳|落日|余晖|暮色/ },
    { tone: "night", tag: "夜间", re: /夜景|夜晚|夜间|深夜|霓虹|华灯|夜色|晚间/ },
    { tone: "noon", tag: "白天", re: /午间|中午|正午|日间|白天|上午|下午/ },
  ];

  // 时段按场标、抬头、正文的顺序认；实景图只用已匹配到的样例场景，没有就不放图
  function detectSceneVisual(period, header, body) {
    var sources = [period, header, body];
    var found = null;
    for (var s = 0; s < sources.length && !found; s++) {
      found = SCRIPT_PERIODS.find(function (p) { return p.re.test(String(sources[s] || "")); });
    }
    function matched(text) {
      return WS.scenes.find(function (sc) { return sc.matchKey && text.indexOf(sc.matchKey) >= 0; });
    }
    var sc = matched(String(header || "")) || matched(header + " " + body);
    var cand = sc && sc.candidates && sc.candidates[0];
    return {
      tag: found ? found.tag : "",
      tone: found ? found.tone : "noon",
      photo: (sc && ((cand && cand.photo) || sc.photo)) || "",
    };
  }

  // 按场次抬头对上漫剧样例，改正文不会丢图；自己写的场次没有配图
  function comicSampleArt(header) {
    for (var i = 0; i < WS.comicPresets.length; i++) {
      var preset = WS.comicPresets[i];
      var headers = preset.scriptText.split("\n").filter(function (l) { return /^第\d+场/.test(l); });
      var at = headers.indexOf(header);
      if (at >= 0) return (preset.art && preset.art[at]) || "";
    }
    return "";
  }

  function parseScriptPreviewCards(text) {
    var raw = String(text || "").trim();
    if (!raw) return [];
    var blocks = raw.split(/\n\s*\n+/).map(function (b) { return b.trim(); }).filter(Boolean);
    if (blocks.length === 1 && /\n/.test(blocks[0])) {
      var byHeading = raw.split(/(?=(?:^|\n)\s*(?:第\s*[0-9０-９一二三四五六七八九十百零两]+\s*[幕场场景集]|INT\.|EXT\.|I\/E\.|内景|外景|SCENE))/gi)
        .map(function (b) { return b.trim(); }).filter(Boolean);
      if (byHeading.length > 1) blocks = byHeading;
    }
    return blocks.slice(0, 12).map(function (blk, idx) {
      var lines = blk.split(/\n/).map(function (l) { return l.trim(); }).filter(Boolean);
      var header = lines[0] || ("场景 " + (idx + 1));
      var rest = lines.slice(1);
      var slug = parseSlugLine(rest[0]);
      if (slug) rest = rest.slice(1);
      var split = splitShotLabels(rest);
      var body = split.prose.join(" ") || header;
      var vis = detectSceneVisual(slug && slug.period, header, blk);
      var cleanTitle = header
        .replace(/^第\s*[0-9０-９一二三四五六七八九十百零两]+\s*[幕场场景集]\s*[:：·.\-—]?\s*/i, "")
        .replace(/^(?:晨光|清晨|午间|日间|白天|黄昏|傍晚|夜间|夜景|夜晚)\s*[·.\-—:：]\s*/, "")
        .replace(/[（(][^）)]*[）)]\s*$/, "")
        .trim();
      if (!cleanTitle) cleanTitle = header;
      // 抬头括号里可能是地点（漫剧样例），也可能是时间窗说明（真人剧样例）
      var paren = (header.match(/[（(]([^）)]+)[）)]/) || [])[1] || "";
      var note = /时间窗|光影窗|夜景窗|倒叙/.test(paren) ? paren : "";
      var tags = [];
      if (note) tags.push(note);
      if (slug && slug.setting) tags.push(slug.setting);
      if (slug && slug.light) tags.push(slug.light);
      tags = tags.concat(split.shots.slice(0, 2));
      if (slug && slug.flashback && !/倒叙|闪回/.test(tags.join(""))) tags.push("闪回");
      if (slug && slug.hours) tags.push(slug.hours);
      return {
        no: String(idx + 1).padStart(2, "0"),
        header: header,
        lines: rest,
        time: [slug && slug.time, vis.tag].filter(Boolean).join(" "),
        tone: vis.tone,
        // 漫剧只用同画风的分镜配图，不混入真人实景照
        photo: state.projectMode === "comic" ? comicSampleArt(header) : vis.photo,
        title: cleanTitle,
        location: (note ? "" : paren) || (slug && slug.place) || "",
        tags: tags,
        excerpt: body,
      };
    });
  }

  function activePresets() {
    return state.projectMode === "comic" ? WS.comicPresets : WS.cityPresets;
  }

  function applyCityPreset(id) {
    var preset = null;
    activePresets().forEach(function (item) { if (item.id === id) preset = item; });
    if (!preset) return;
    state.presetId = preset.id;
    state.cities = [preset.city];
    state.province = preset.province || "";
    state.areaText = preset.areaText || "";
    if (preset.sunDay && !state.shootDateManual) {
      state.shootDate = upcomingDate(preset.sunDay);
      state._sun = null;
      syncShootDateInput();
    }
    WS.project.scriptText = preset.scriptText;
    state.scriptView = "preview";
    state.scriptFile = null;
    state.scriptChosen = true;
    state.scopeMode = "city";
    state.pickPath = null;
    scriptInputChanged();
    refreshDistrict();
    renderPanel(false);
    showToast("已选择《" + (preset.title || preset.label) + "》。点击「进入" + (state.projectMode === "comic" ? "分镜画布" : "勘景排期") + "」继续。");
  }

  /* 态 3A · 剧本输入（居中宽画布双列布局，支持剧本预览卡片 / 原文编辑与模式选择） */
  function renderScriptPanel() {
    var st = scriptStats(WS.project.scriptText);
    var isComic = state.projectMode === "comic";
    var isRaw = state.scriptView === "raw";
    var step = currentScriptStep();
    var preset = activePresets().find(function (item) { return item.scriptText === WS.project.scriptText; });
    var exampleTitle = preset ? (preset.title || preset.label) :
      (!isComic && WS.project.scriptText === liveExampleText ? "外滩晨昏" : "");
    var scriptNote = preset ? (preset.note || "") : (!isComic && WS.project.scriptText === liveExampleText ? (WS.cityPresets[0].note || "") : "");
    var nextPage = isComic ? "分镜画布" : "勘景排期";
    var ctaLabel = "进入" + nextPage + " →";
    var scriptName = state.scriptFile ? state.scriptFile.name : (exampleTitle ? "《" + exampleTitle + "》" : "自定义剧本");
    var fileChip = state.scriptFile
      ? '<div class="file-chip"><span class="file-chip-ico">▤</span><div><strong>' + esc(state.scriptFile.name) + "</strong><span>" +
        formatBytes(state.scriptFile.size) + " · 已读取 " + st.chars + ' 字</span></div><button type="button" class="file-chip-x" id="removeScriptFileBtn" title="移除文件，保留当前文本">×</button></div>'
      : "";

    var cards = parseScriptPreviewCards(WS.project.scriptText);
    var leftBodyHtml = "";
    if (isRaw) {
      leftBodyHtml =
        '<textarea class="script-box" id="scriptTextarea" placeholder="粘贴多场次剧本或分镜大纲，或直接拖拽文件到此处…">' + esc(WS.project.scriptText) + "</textarea>";
    } else if (cards.length) {
      leftBodyHtml =
        '<div class="script-preview-list">' +
        cards.map(function (c, idx) {
          var media = c.photo ? '<div class="script-scene-media" aria-hidden="true">' + SCRIPT_SCENE_ART +
            '<img class="script-scene-photo" alt="" decoding="async" src="' + esc(c.photo) + '" /></div>' : "";
          return (
            '<article class="script-scene-card script-scene-card--' + c.tone + (media ? "" : " script-scene-card--plain") + '">' +
            '<div class="script-scene-body">' +
            '<div class="script-scene-top">' +
            '<span class="script-scene-number">场次 <b>' + c.no + '</b></span>' +
            (c.time ? '<span class="scene-time-pill">' + esc(c.time) + "</span>" : "") +
            (c.location ? '<span class="scene-loc-meta">' + SCRIPT_SCENE_PIN + esc(c.location) + "</span>" : "") +
            "</div>" +
            '<h3 class="script-scene-title">' + esc(c.title) + "</h3>" +
            (c.tags.length ? '<ul class="script-scene-tags">' + c.tags.map(function (t) {
              return "<li>" + esc(t) + "</li>";
            }).join("") + "</ul>" : "") +
            '<p class="script-scene-desc">' + esc(c.excerpt) + "</p>" +
            "</div>" +
            media +
            '<button type="button" class="script-scene-edit" data-script-card="' + idx + '" aria-label="在原文中编辑：' + esc(c.title) +
            '" title="在原文中编辑这一场"><span class="script-scene-edit-icon">' + SCRIPT_SCENE_EDIT + "</span></button>" +
            "</article>"
          );
        }).join("") +
        "</div>";
    } else {
      leftBodyHtml =
        '<div class="script-empty-box">' +
        "<p>还没有场次</p>" +
        '<span>在左侧选一份样例剧本或上传剧本，这里会列出它的场次；也可切到「剧本原文」直接粘贴</span>' +
        '<button type="button" class="ghost-btn" data-script-view="raw">粘贴剧本原文</button>' +
        "</div>";
    }

    return (
      '<div class="p-head"><div>' +
      '<h1 class="p-title">以剧找景 · 剧本时空解构</h1>' +
      '<div class="p-sub">选一份剧本，右侧会拆出场次。进入' + nextPage + '后，由高德检索推荐地点。</div>' +
      "</div>" +
      "</div>" +
      '<div class="wide-two-col">' +
      /* 左：剧本 —— 选哪一份剧本（样例 / 上传），不涉及场次 */
      '<div class="wide-box script-pick-box" id="scriptDropZone">' +
      '<div class="wide-box-title"><span>剧本</span><span class="box-title-sub">选一份剧本</span></div>' +
      '<div class="section-label script-pick-label">样例剧本</div>' +
      '<div class="script-pick-list preset-row">' +
      activePresets().map(function (preset) {
        var selected = state.scriptChosen && state.presetId === preset.id;
        return '<button type="button" class="script-pick-item' + (selected ? " is-active" : "") + '" aria-pressed="' + selected + '" data-city-preset="' + esc(preset.id) + '">' +
          '<span class="script-pick-radio" aria-hidden="true"></span>' +
          '<span class="script-pick-text"><strong>' + esc(preset.title || preset.label) + "</strong><span>" +
          parseScriptPreviewCards(preset.scriptText).length + " 场</span></span></button>";
      }).join("") +
      "</div>" +
      '<div class="section-label script-pick-label">或上传自己的剧本</div>' +
      '<div class="upload-row">' +
      '<button type="button" class="upload-btn" id="uploadScriptBtn">' +
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>' +
      "上传剧本文件</button>" +
      '<span class="upload-hint">.txt .md .docx .fountain .srt .csv .json · 可拖拽到此处</span>' +
      '<input type="file" id="scriptFileInput" hidden accept=".txt,.md,.markdown,.docx,.fountain,.srt,.csv,.json,.rtf,text/plain" />' +
      "</div>" +
      fileChip +
      '<p class="script-current">当前剧本共 <b id="kvChars">' + st.chars + "</b> 字" +
      (scriptNote ? '<span class="script-current-note">' + esc(scriptNote) + "</span>" : "") +
      "</p>" +
      '<p class="master-muted" id="scriptStepHint" aria-live="polite">' + scriptStepHint(step) + '</p>' +
      '<button type="button" class="primary-btn" id="enterScheduleBtn" aria-describedby="scriptStepHint"' +
      (step.canEnter ? "" : " disabled") + '>' + ctaLabel + "</button>" +
      '<div class="drop-mask">松开鼠标，读取剧本文件</div>' +
      "</div>" +
      /* 右：场次 —— 只展示当前剧本拆出的场次，可切换卡片 / 原文 */
      '<div class="wide-box script-scenes-box">' +
      '<div class="wide-box-title">' +
      '<div class="script-box-head-left"><span>场次</span><em class="scene-count"><b id="kvScenes">' + cards.length + "</b> 场</em>" +
      '<div class="script-view-tabs" role="tablist" aria-label="场次显示模式">' +
      '<button type="button" class="script-view-tab' + (!isRaw ? " is-active" : "") + '" data-script-view="preview" role="tab" aria-selected="' + (!isRaw ? "true" : "false") + '">场次卡片</button>' +
      '<button type="button" class="script-view-tab' + (isRaw ? " is-active" : "") + '" data-script-view="raw" role="tab" aria-selected="' + (isRaw ? "true" : "false") + '">剧本原文</button>' +
      "</div></div>" +
      '<span class="box-title-sub">出自 ' + esc(scriptName) + "</span></div>" +
      leftBodyHtml +
      "</div></div>"
    );
  }

  /* 勘景页 · 取景设置（城市 / 取景范围 / 地图框选）：只影响高德检索，统一放在勘景页顶部 */
  // popover：漫剧画布顶栏用的弹出式版本，默认收起；勘景页用常展开的版本
  function locationSettingsHtml(popover) {
    return (
      '<details class="loc-box' + (popover ? " loc-box--popover" : "") + '" id="locBox"' + (popover ? "" : " open") + ">" +
      '<summary class="loc-head"><span>取景设置</span><span class="loc-hint">' + esc(recallShortStatus()) + "</span></summary>" +
      '<div class="loc-body">' +
      recallStatusHtml() +
      '<div class="section-label">目标城市</div>' +
      cityPickerHtml("script") +
      '<div class="section-label">取景范围（可选）</div>' +
      '<div class="area-row">' +
      '<input type="text" class="city-input area-input" id="scriptAreaInput" autocomplete="off" placeholder="区县 / 片区 / 地标，如 黄浦区、老街、鼓浪屿，留空则全城召回" value="' + esc(state.areaText) + '" />' +
      (state.scopeMode === "polygon" && state.pickPath
        ? '<button type="button" class="area-map-btn is-active" id="clearPolygonBtn" title="清除地图框选，恢复按区域检索">已框选 · 清除 ×</button>'
        : '<button type="button" class="area-map-btn" id="enterMapPickBtn" title="在地图上单击落点、双击结束画取景范围">地图框选 ↗</button>') +
      "</div>" +
      "</div></details>"
    );
  }

  function recallShortStatus() {
    if (state.parsingKey) return "检索中…";
    if (currentScriptStep().ready) return "已推荐 " + WS.scenes.length + " 幕 · 改动后自动重新检索";
    return "待检索 · 改动后自动检索";
  }

  /* 勘景页检索状态：检索中 / 需框选 / 失败可重试 / 已推荐 */
  function recallStatusHtml() {
    var step = currentScriptStep();
    if (state.parsingKey) {
      return '<div class="recall-status is-loading"><i></i><span>正在高德检索「' + esc(currentCityName()) + "」并推荐地点…</span></div>";
    }
    if (step.ready) {
      return '<div class="recall-status is-ok"><span>已推荐 ' + WS.scenes.length + " 幕地点，下方可逐幕替换候选</span></div>";
    }
    if (state.scopeMode === "polygon" && (!state.pickPath || state.pickPath.length < 3)) {
      return '<div class="recall-status is-warn"><span>请在地图上框选取景范围，或切回按区域检索</span></div>';
    }
    if (state.recallFailKey && state.recallFailKey === currentScriptKey()) {
      return '<div class="recall-status is-error"><span>检索失败，可调整取景条件后重试</span>' +
        '<button type="button" class="ghost-btn" id="retryRecallBtn">重新检索</button></div>';
    }
    return '<div class="recall-status"><span>等待检索</span></div>';
  }

  /* 态 3B · 剧播后发布与交付中心。观众顺序按剧情出场，不按拍摄顺序。 */
  function selectionSig() {
    if (state.projectMode === "comic") {
      return currentProjectKey() + "|" + publishStops().stops.map(function (s) {
        return [s.scriptNo, s.poiId, s.ll.join(","), s.caption].join(":");
      }).join("|");
    }
    return WS.scenes.map(function (sc) {
      var idx = state.projectMode === "comic" && sc.comicCandidate != null
        ? "c" + sc.comicCandidate
        : (state.isRain ? sc.rainCandidate : sc.selectedCandidate);
      return sc.id + ":" + idx + ":" + sc.status;
    }).join("|");
  }

  function audienceStops(plan) {
    var blocks = plan.blocks.slice().sort(function (a, b) {
      return (a.scene.scriptNo || 0) - (b.scene.scriptNo || 0);
    });
    var stops = [];
    blocks.forEach(function (b) {
      var cand = (state.projectMode === "comic" && b.scene.comicCandidate != null) ? (activeCandidate(b.scene) || b.cand) : b.cand;
      var poi = cand.poiId || b.scene.poiId;
      stops.push({
        kind: "scene",
        name: cand.name,
        poiId: poi,
        verified: poiVerified(poi),
        ll: cand.lnglat,
        scriptNo: b.scene.scriptNo,
        caption: pilgrimageForStop(b.scene, cand),
      });
      var merchants = (state.liveMerchants && state.liveMerchants.length) ? state.liveMerchants : WS.nearbyMerchants;
      merchants.forEach(function (m) {
        if (m.bind !== b.scene.id) return;
        var mll = m.ll || merchantLngLat(m);
        if (mll && cand.lnglat && distKm(mll, cand.lnglat) > 0.8) return;
        stops.push({
          kind: "shop",
          name: m.name,
          poiId: m.poiId || "",
          verified: poiVerified(m.poiId),
          ll: m.ll || merchantLngLat(m),
          scriptNo: b.scene.scriptNo,
          caption: "顺路 · " + m.category + (m.rating ? " · ★" + m.rating : ""),
        });
      });
    });
    return stops;
  }

  function personalMapLines(stops) {
    var usable = stops.filter(function (s) { return s.verified && s.ll; });
    var lines = [];
    for (var i = 0; i < usable.length; i += 16) {
      var chunk = usable.slice(i, i + 16);
      var title = "剧情游览 · " + chunk.filter(function (s) { return s.kind === "scene"; }).map(function (s) {
        return "第" + s.scriptNo + "幕" + (state.projectMode === "comic" ? " " + s.caption : "");
      }).join("→");
      lines.push({
        title: title.slice(0, 40),
        pointInfoList: chunk.map(function (s) {
          return { name: s.name, lon: +Number(s.ll[0]).toFixed(6), lat: +Number(s.ll[1]).toFixed(6), poiId: s.poiId };
        }),
      });
    }
    return lines;
  }

  function freshPersonalMap() {
    var pm = state.personalMap;
    if (!pm || pm.sig !== selectionSig()) return null;
    return pm;
  }

  function generatePersonalMap() {
    if (state.projectMode !== "comic" && (!state.adopted || state.adoptedSig !== selectionSig())) {
      showToast("先确认这些点位是剧组实际采用的");
      return;
    }
    var stops = publishStops().stops;
    var lines = personalMapLines(stops);
    var count = lines.reduce(function (sum, line) { return sum + line.pointInfoList.length; }, 0);
    if (count < 2) {
      showToast("带高德 poi_id 的点少于 2 个，不能生成专属地图");
      return;
    }
    var sig = selectionSig();
    var pending = { status: "loading", sig: sig };
    state.personalMap = pending;
    renderPanel(false);
    requestAnimationFrame(function () {
      var hero = document.getElementById("qrHeroCard");
      if (hero) hero.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    var title = "《" + WS.project.title + (state.projectMode === "comic" ? "》剧后打卡" : "》剧中同款");
    workspaceApi.createPersonalMap({ orgName: title, lineList: lines }).then(function (body) {
      if (state.personalMap !== pending || sig !== selectionSig()) return;
      if (body.ok && body.link) state.personalMap = { status: "ready", link: body.link, sig: sig };
      else state.personalMap = { status: "error", error: body.error || "专属地图没有返回链接", sig: sig };
      renderPanel(false);
      requestAnimationFrame(function () {
        var hero = document.getElementById("qrHeroCard");
        if (hero) hero.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      showToast(state.personalMap.status === "ready" ? "高德专属地图已生成" : "专属地图未生成，单点导航仍可用");
    }).catch(function () {
      if (state.personalMap !== pending || sig !== selectionSig()) return;
      state.personalMap = { status: "error", error: "本机服务没有连上，无法调用高德专属地图", sig: sig };
      renderPanel(false);
      showToast("专属地图失败，同屏 URI 兜底可用");
    });
  }

  function renderPublishPanel() {
    if (state.projectMode === "comic") return renderComicPublish();
    var plan = getPlan();
    if (state.adopted && state.adoptedSig !== selectionSig()) {
      state.adopted = false;
      state.personalMap = null;
    }
    var km = plan.km.toFixed(1);
    var pub = publishStops();
    var stops = pub.stops;
    var official = stops.filter(function (s) { return s.verified; });
    var first = stops.filter(function (s) { return s.kind === "scene"; })[0];
    var fallbackUri = first ? amapMarkerUri(first.ll, first.name) : buildAmapUri();
    var fallbackNav = first ? amapNavUri(first.ll, first.name) : fallbackUri;
    var pm = freshPersonalMap();
    var mapLink = pm && pm.status === "ready" ? pm.link : "";
    var isLoading = !!(pm && pm.status === "loading");
    var isError = !!(pm && pm.status === "error");
    var qrText = mapLink || fallbackUri;
    var sceneStops = stops.filter(function (s) { return s.kind === "scene"; });
    var shopCount = stops.length - sceneStops.length;
    var routeChips = sceneStops.map(function (s, idx) {
      return (idx ? '<span class="phone-route-sep" aria-hidden="true">›</span>' : "") +
        '<span class="phone-route-step">第' + esc(String(s.scriptNo)) + "幕</span>";
    }).join("");
    var navIcon = '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';
    var rows = stops.map(function (s) {
      var navHref = esc(amapNavUri(s.ll, s.name));
      var mapHref = esc(amapMarkerUri(s.ll, s.name));
      var badgeHtml = s.verified
        ? '<span class="phone-badge phone-badge--ok">已收录</span>'
        : '<span class="phone-badge phone-badge--muted">仅单点</span>';
      if (s.kind === "shop") {
        var shopParts = String(s.caption || "").split(/\s*·\s*/).filter(function (p) { return p && p !== "顺路"; });
        var rating = "";
        var cats = [];
        shopParts.forEach(function (p) {
          if (/^★/.test(p)) rating = p;
          else cats.push(p);
        });
        return '<div class="phone-stop phone-stop--shop">' +
          '<div class="phone-stop-top">' +
          '<div class="phone-stop-title"><span class="phone-shop-tag">顺路</span><strong>' + esc(s.name) + "</strong></div>" +
          (rating ? '<span class="phone-shop-rate">' + esc(rating) + "</span>" : badgeHtml) +
          "</div>" +
          '<div class="phone-stop-foot phone-stop-foot--shop">' +
          '<span class="phone-shop-meta">' + esc(cats.join(" · ") || "顺路商户") + (s.verified ? " · 专属地图" : " · 仅导航") + "</span>" +
          '<div class="phone-links">' +
          '<a class="phone-link" href="' + mapHref + '" target="_blank" rel="noopener">查看</a>' +
          '<a class="phone-link phone-link--nav" href="' + navHref + '" target="_blank" rel="noopener">' + navIcon + "导航</a>" +
          "</div></div></div>";
      }
      var parts = String(s.caption || "").split(/\s*·\s*/).filter(Boolean);
      var standText = parts[0] || "";
      var lightTag = "";
      var capTag = "";
      parts.slice(1).forEach(function (p) {
        if (/^承接/.test(p)) capTag = p;
        else if (!lightTag) lightTag = p;
        else standText += " · " + p;
      });
      var noLabel = String(s.scriptNo || "").padStart(2, "0");
      return '<div class="phone-stop">' +
        '<div class="phone-stop-top">' +
        '<div class="phone-stop-title"><span class="phone-stop-no">' + esc(noLabel) + '</span><strong>' + esc(s.name) + "</strong></div>" +
        badgeHtml +
        "</div>" +
        (standText ? '<p class="phone-stop-desc">' + esc(standText) + "</p>" : "") +
        '<div class="phone-stop-foot">' +
        '<div class="phone-stop-tags">' +
        (lightTag ? '<span class="phone-tag">' + esc(lightTag) + "</span>" : "") +
        (capTag ? '<span class="phone-tag phone-tag--cap">' + esc(capTag) + "</span>" : "") +
        "</div>" +
        '<div class="phone-links">' +
        '<a class="phone-link" href="' + mapHref + '" target="_blank" rel="noopener">高德查看</a>' +
        '<a class="phone-link phone-link--nav" href="' + navHref + '" target="_blank" rel="noopener">' + navIcon + "导航</a>" +
        "</div></div></div>";
    }).join("");
    var heroClass = "qr-hero-card" + (mapLink ? " is-ready" : isError ? " is-error" : isLoading ? " is-loading" : "");
    var pillClass = "qr-pill" + (mapLink ? "" : isError ? " qr-pill--warn" : isLoading ? " qr-pill--load" : " qr-pill--warn");
    var pillText = mapLink
      ? "专属地图 · 可扫码唤端"
      : isLoading
        ? "正在生成…"
        : isError
          ? "生成失败 · URI 兜底已就绪"
          : "尚未生成 · 可先扫第一站";
    var heroTitle = mapLink
      ? "扫码立刻打开整张剧中同款地图"
      : isLoading
        ? "正在向高德申请专属地图…"
        : "扫码打开「" + esc(first ? first.name : "第一站") + "」";
    var heroDesc = mapLink
      ? "大码优先：手机扫码直接拉起高德 App 专属地图，点位按剧情序排布。"
      : isLoading
        ? "通常 1–2 秒返回。若本机 MCP 未启动或 Key 无效，会立刻切到 URI 兜底。"
        : "专属地图未就绪时，二维码与下方按钮都指向高德 URI 第一站，保证演示不断档。";
    var qrBox = mapLink && /^https?:\/\/.+\.(png|jpg|jpeg|webp)(\?|$)/i.test(mapLink)
      ? '<img alt="高德专属地图二维码" src="' + esc(mapLink) + '"/>'
      : buildQrSvg(qrText);
    var fallbackBlock = (!mapLink || isError)
      ? (
        '<div class="qr-fallback">' +
        "<strong>" + (isError ? "高德专属地图未返回 · 同屏 URI 兜底" : "URI 唤端兜底（始终可用）") + "</strong>" +
        "<p>" + (isError ? esc(pm.error) + "。" : "") +
        "评委可直接点开或复制下方链接，在手机唤起高德查看「" + esc(first ? first.name : "第一站") + "」。</p>" +
        '<div class="qr-fallback-actions">' +
        '<a class="uri-btn" href="' + esc(fallbackUri) + '" target="_blank" rel="noopener">打开第一站</a>' +
        '<a class="uri-btn uri-btn--ghost" href="' + esc(fallbackNav) + '" target="_blank" rel="noopener">导航到此点</a>' +
        "</div>" +
        '<div class="qr-fallback-uri" id="fallbackUriText">' + esc(fallbackUri) + "</div>" +
        '<div class="qr-fallback-actions" style="margin-top:8px;">' +
        '<button type="button" class="uri-btn uri-btn--ghost" id="copyFallbackUriBtn">复制 URI</button>' +
        '<button type="button" class="uri-btn uri-btn--ghost" data-copy-map-schema="1">复制点位参数</button>' +
        "</div></div>"
      )
      : "";
    var primaryOpen = mapLink
      ? (
        '<div class="qr-open-primary">' +
        '<a class="uri-btn" href="' + esc(mapLink) + '" target="_blank" rel="noopener">打开高德剧中同款地图</a>' +
        "</div>"
      )
      : "";

    return (
      '<div class="p-head"><div>' +
      '<span class="p-kicker">剧播后 · 高德剧中同款地图</span>' +
      '<h1 class="p-title">发布《' + esc(WS.project.title) + "》打卡地图与方案包</h1>" +
      '<div class="p-sub">观众版按剧情出场顺序，不按拍摄顺序。点位名保持高德 POI。没有 poi_id 的点不会写进专属地图。</div>' +
      "</div>" +
      '<button type="button" class="modal-close" id="closePublishBtn" aria-label="返回工作台">×</button>' +
      "</div>" +
      '<div class="wide-two-col publish-grid">' +
      '<div class="phone-shell" aria-label="高德观众端预览">' +
      '<div class="phone-app">' +
      '<div class="phone-status" aria-hidden="true"><span class="phone-time">9:41</span><span class="phone-island"></span><span class="phone-signals"><i></i><i></i><i></i><b class="phone-batt"></b></span></div>' +
      '<div class="phone-app-head">' +
      '<div class="phone-app-brand"><span class="phone-brand-pill"><i class="phone-brand-dot"></i>高德 · 剧中同款</span><span class="phone-count-pill">' + sceneStops.length + " 处取景" + (shopCount ? " · " + shopCount + " 顺路" : "") + "</span></div>" +
      '<strong class="phone-app-title">《' + esc(WS.project.title) + "》</strong>" +
      '<div class="phone-route"><span class="phone-route-label">剧情序</span><div class="phone-route-seq">' + routeChips + "</div></div>" +
      "</div>" +
      '<div class="phone-stops">' + rows + "</div>" +
      '<div class="phone-app-foot">' +
      '<a class="phone-cta" href="' + esc(mapLink || fallbackUri) + '" target="_blank" rel="noopener">' +
      navIcon + (mapLink ? "打开高德剧中同款地图" : "在高德查看第一站") + "</a>" +
      '<span class="phone-home-bar" aria-hidden="true"></span>' +
      "</div></div></div>" +
      "<div>" +
      '<div class="' + heroClass + '" id="qrHeroCard">' +
      '<div class="qr-hero-top">' +
      '<div class="qr-box' + (isLoading ? " is-spin" : "") + '">' + qrBox + "</div>" +
      '<div class="qr-meta">' +
      '<span class="' + pillClass + '">' + pillText + "</span>" +
      "<h4>" + heroTitle + "</h4>" +
      "<p>" + heroDesc + "</p>" +
      "</div></div>" +
      primaryOpen +
      fallbackBlock +
      '<label class="adopt-check"><input type="checkbox" id="adoptedCheck"' + (state.adopted ? " checked" : "") +
      "> 确认以上点位为剧组实际采用</label>" +
      '<div class="qr-actions">' +
      '<button type="button" class="uri-btn" id="makePersonalMapBtn"' + (state.adopted ? "" : " disabled") + ">" +
      (isLoading ? "生成中…" : mapLink ? "重新生成地图" : "生成剧中同款地图") + "</button>" +
      '<a class="uri-btn uri-btn--ghost" href="' + esc(fallbackUri) + '" target="_blank" rel="noopener">打开第一站</a>' +
      '<button type="button" class="uri-btn uri-btn--ghost" data-copy-map-schema="1">复制点位参数</button>' +
      '<button type="button" class="uri-btn uri-btn--ghost" data-open-callsheet="1">预览通告单</button>' +
      '<button type="button" class="uri-btn uri-btn--ghost" data-dl-csv="1">离线打卡清单</button>' +
      "</div>" +
      '<p class="swap-note">可写入专属地图 ' + official.length + " / " + stops.length + " 个点。" +
      ((state.liveMerchants && state.liveMerchants.length) ? "顺路餐饮和酒店来自取景点 300m 内的高德检索，带真实 poi_id。" : "顺路商户还在检索；没有 poi_id 的点只提供导航。") + "</p>" +
      "</div>" +
      '<div class="wide-box" style="margin-top:12px;">' +
      '<div class="wide-box-title"><span>制作端交付</span><span style="font-size:11px;color:var(--ink-3);font-weight:500;">沙盘里程 ' + km + " km</span></div>" +
      '<div style="display:flex;flex-direction:column;gap:10px;">' +
      '<div class="export-card"><div><strong>外联清单与排期表</strong><span>POI 电话、营业窗、300m 后勤。通告单里分开导航到拍摄场地、集合点和停车入口。</span></div>' +
      '<div style="display:flex;gap:6px;"><button type="button" class="ghost-btn" data-dl-csv="1">CSV</button><button type="button" class="ghost-btn" data-dl-schedule="1">JSON</button></div></div>' +
      '<div class="export-card"><div><strong>AI 分镜空间参考资产包</strong><span>构图底图、画面 Prompt、正反打和同款机位打卡说明，打成一个 ZIP</span></div><button type="button" class="ghost-btn" data-dl-assets="1">下载 ZIP</button></div>' +
      '<div class="export-card"><div><strong>平替参考册</strong><span>原址、类目和附近替代点</span></div><button type="button" class="ghost-btn" data-dl-ref="1">下载 JSON</button></div>' +
      '<div class="export-card"><div><strong>MCP 对接 <i class="mcp-live-dot" data-mcp-dot' + (state.mcpOnline ? "" : " hidden") + ' title="本机寻镜服务在线"></i></strong><span>其他 AI 提交剧本，取回每幕选景和拍摄顺序。绿点表示本机寻镜服务在线。</span></div><button type="button" class="ghost-btn' + (state.mcpOpen ? " is-on" : "") + '" id="openMcpDrawerBtn">打开</button></div>' +
      "</div></div></div></div>"
    );
  }

  /* 保留滚动位置，切 Tab 时才归零 */
  function renderPanel(resetScroll) {
    var host = document.getElementById("panelContent");
    var prevScroll = host.scrollTop;

    if (state.tab === "schedule") host.innerHTML = renderSchedulePanel();
    else if (state.tab === "reference") host.innerHTML = renderReferencePanel();
    else if (state.tab === "assets") host.innerHTML = renderAssetsPanel();
    else if (state.tab === "script") host.innerHTML = renderScriptPanel();
    else host.innerHTML = renderPublishPanel();

    bindPanelEvents(host);
    host.scrollTop = resetScroll ? 0 : prevScroll;
  }

  function bindCheckin(host) {
    if (state.projectMode !== "comic") return;
    host.querySelectorAll("[data-space-verify]").forEach(function (el) {
      el.addEventListener("click", function () {
        var box = el.closest(".checkin-scene").querySelector("[data-space-confirm-box]");
        if (box) box.hidden = !box.hidden;
      });
    });
    host.querySelectorAll("[data-space-publish]").forEach(function (el) {
      el.addEventListener("click", function () {
        var sc = getScene(el.getAttribute("data-space-publish"));
        var row = comicPublication(sc);
        if (!row) return;
        var mode = el.getAttribute("data-space-mode");
        commitMaster(sc, { type: "set-spatial", values: { publication: {
          mode: mode, placeKey: publicationPlaceKey(row.ctx), cameraKey: mode === "replica" ? row.ctx.cameraKey : "",
        } } }, true);
      });
    });
    host.querySelectorAll("[data-space-card]").forEach(function (el) {
      el.addEventListener("click", function () {
        var sc = getScene(el.getAttribute("data-space-card"));
        showToast("正在生成打卡海报…");
        renderComicPoster(sc).then(function (url) {
          downloadDataUrl("lenspin-poster-" + sc.scriptNo + ".png", url);
          showToast("已下载打卡海报");
        }).catch(function (err) { showToast(err.message || "打卡海报未能生成"); });
      });
    });
    var tourBtn = host.querySelector("#makeTourPageBtn");
    if (tourBtn) tourBtn.addEventListener("click", createLiveTourPage);
    var overviewBtn = host.querySelector("#downloadOverviewPosterBtn");
    if (overviewBtn) overviewBtn.addEventListener("click", function () {
      var payload = buildCurrentTourPayload();
      if (!payload.stops.length) { showToast("还没有公开的取景地"); return; }
      showToast("正在生成全剧路线总览长图…");
      renderTourOverviewDataUrl(payload).then(function (url) {
        downloadDataUrl("lenspin-tour-overview.png", url);
        showToast("已下载全剧路线总览长图");
      }).catch(function (err) { showToast(err.message || "总览长图未能生成"); });
    });
    var promoZipBtn = host.querySelector("#downloadPromoKitZip");
    if (promoZipBtn) promoZipBtn.addEventListener("click", function () {
      var payload = buildCurrentTourPayload();
      if (!payload.stops.length) { showToast("还没有公开的取景地"); return; }
      showToast("正在打包文旅宣发物料包…");
      var jobs = WS.scenes.filter(function (sc) { var row = comicPublication(sc); return row && row.card; });
      Promise.all([
        renderTourOverviewDataUrl(payload),
        Promise.all(jobs.map(function (sc) {
          return renderComicPoster(sc).then(function (url) {
            return { name: "posters/" + sc.scriptNo + "-" + sc.name + ".png", data: dataUrlBytes(url) };
          });
        })),
      ]).then(function (results) {
        var copy = buildPromoCopy(payload);
        var files = [
          { name: "00-全剧路线总览长图.png", data: dataUrlBytes(results[0]) },
          { name: "tour-card.html", data: renderOfflineTourHtml(payload) },
          { name: "xiaohongshu-copy.md", data: copy.xiaohongshu },
          { name: "wechat-copy.md", data: copy.wechat },
          { name: "tour-data.json", data: JSON.stringify(payload, null, 2) },
        ].concat(results[1]);
        downloadZip("lenspin-tourism-promo-kit.zip", files);
        showToast("已下载文旅宣发物料包（含总览长图、分场海报、巡礼页与文案）");
      }).catch(function (err) { showToast(err.message || "宣发物料包未能生成"); });
    });
    var posterZip = host.querySelector("#downloadPosterZip");
    if (posterZip) posterZip.addEventListener("click", function () {
      var jobs = WS.scenes.filter(function (sc) { var row = comicPublication(sc); return row && row.card; });
      if (!jobs.length) { showToast("还没有公开的场次"); return; }
      showToast("正在生成 " + jobs.length + " 张海报…");
      Promise.all(jobs.map(function (sc) {
        return renderComicPoster(sc).then(function (url) {
          return { name: "poster/" + sc.scriptNo + "-" + sc.name + ".png", data: dataUrlBytes(url) };
        });
      })).then(function (files) {
        downloadZip("lenspin-posters.zip", files);
        showToast("已下载 " + files.length + " 张打卡海报");
      }).catch(function (err) { showToast(err.message || "海报没有生成"); });
    });
  }

  function bindPanelEvents(host) {
    bindCheckin(host);
    var exportReplay = host.querySelector("#exportReplayBtn");
    if (exportReplay) {
      exportReplay.addEventListener("click", function () {
        var body = downloadSnapshot({
          source: state.recall.source,
          city: currentCityName(),
          scriptText: WS.project.scriptText,
          scenes: WS.scenes,
          roads: dumpRoads(),
          weather: state.weatherPack,
        });
        saveSnapshot(body);
        showToast("已导出带回放时间戳的 JSON");
      });
    }
    var rainBtn = host.querySelector("#toggleRainBtn");
    if (rainBtn) {
      rainBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        toggleRain();
      });
    }
    var openMcpBtn = host.querySelector("#openMcpDrawerBtn");
    if (openMcpBtn) {
      openMcpBtn.addEventListener("click", function () {
        setMcpOpen(!state.mcpOpen);
      });
    }

    host.querySelectorAll("[data-fly-cam]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        flyToCamera(btn.getAttribute("data-fly-cam"));
      });
    });

    var logiBtn = host.querySelector("#logiLayerBtn");
    if (logiBtn) {
      logiBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        toggleLogistics();
      });
    }

    host.querySelectorAll("[data-open-callsheet]").forEach(function (btn) {
      btn.addEventListener("click", function () { openCallSheet(); });
    });
    var adoptedBox = host.querySelector("#adoptedCheck");
    if (adoptedBox) {
      adoptedBox.addEventListener("change", function () {
        state.adopted = adoptedBox.checked;
        state.adoptedSig = selectionSig();
        if (!state.adopted) state.personalMap = null;
        renderPanel(false);
      });
    }
    var makeMapBtn = host.querySelector("#makePersonalMapBtn");
    if (makeMapBtn) {
      makeMapBtn.addEventListener("click", function () { generatePersonalMap(); });
    }
    var copyFallback = host.querySelector("#copyFallbackUriBtn");
    if (copyFallback) {
      copyFallback.addEventListener("click", function () {
        var text = (document.getElementById("fallbackUriText") || {}).textContent || "";
        if (!text) return;
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            showToast("已复制高德 URI 兜底链接");
          }).catch(function () {
            showToast(text);
          });
        } else {
          showToast(text);
        }
      });
    }

    host.querySelectorAll("[data-publish-sheet]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.publishSheet = btn.getAttribute("data-publish-sheet");
        renderPanel(false);
      });
    });

    host.querySelectorAll("[data-select-scene]").forEach(function (el) {
      el.addEventListener("click", function (e) {
        if (e.target.closest("[data-copy-prompt]")) return;
        selectScene(el.getAttribute("data-select-scene"));
      });
    });

    host.querySelectorAll("[data-open-ref]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openAltFinder(btn.getAttribute("data-open-ref"));
      });
    });
    host.querySelectorAll("[data-back-schedule]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (state.refSceneId) state.activeSceneId = state.refSceneId;
        setTab(state.projectMode === "comic" ? "assets" : "schedule");
      });
    });
    host.querySelectorAll("[data-preview-swap]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        previewSwap(btn.getAttribute("data-preview-swap"), +btn.getAttribute("data-cand-idx"));
      });
    });
    host.querySelectorAll("[data-confirm-swap]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        commitPreview();
      });
    });
    host.querySelectorAll("[data-cancel-swap]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        cancelPreview();
      });
    });

    host.querySelectorAll("[data-status-scene]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sc = getScene(btn.getAttribute("data-status-scene"));
        sc.status = btn.getAttribute("data-set-status");
        state.routePreview = null;
        state.adopted = false;
        state.personalMap = null;
        if (sc.status === "不可用") delete state.pins[sc.id];
        solveJointSelection();
        renderAll(false);
        showDecisionToast(sc.name + " · 场地状态已更新为「" + sc.status + "」");
      });
    });

    host.querySelectorAll("[data-query-crowd]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var targets = crowdQueryTargets();
        if (targets.length) loadCrowd(targets);
      });
    });

    host.querySelectorAll("[data-toggle-hot]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var sc = getScene(btn.getAttribute("data-toggle-hot"));
        var cand = sc && sc.candidates[+btn.getAttribute("data-cand-idx")];
        if (!cand) return;
        cand.crowdHot = !cand.crowdHot;
        var cur = state.isRain ? sc.rainCandidate : sc.selectedCandidate;
        if (sc.candidates[cur] === cand) sc.crowdHot = cand.crowdHot;
        state.routePreview = null;
        state.adopted = false;
        state.personalMap = null;
        solveJointSelection();
        renderAll(false);
        showDecisionToast(cand.name + " · 已标记为" + (cand.crowdHot ? "热门（需避峰）" : "低密度"));
      });
    });

    host.querySelectorAll("input[data-peak]").forEach(function (input) {
      input.addEventListener("change", function () {
        var s = parseFloat(host.querySelector('[data-peak="start"]').value);
        var e = parseFloat(host.querySelector('[data-peak="end"]').value);
        if (!Number.isFinite(s) || !Number.isFinite(e) || s < 0 || e > 24 || s >= e) {
          showToast("避峰时段需满足 0 ≤ 开始 < 结束 ≤ 24");
          renderPanel(false);
          return;
        }
        WS.project.peakStart = s;
        WS.project.peakEnd = e;
        WS.project.peakSource = "片区避峰配置（手动调整）";
        state.routePreview = null;
        state.adopted = false;
        state.personalMap = null;
        solveJointSelection();
        renderAll(false);
        showDecisionToast("避峰时段已改为 " + fmtHour(s) + "–" + fmtHour(e) + "，排期已重算");
      });
    });

    host.querySelectorAll("[data-auto-swap]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sc = getScene(btn.getAttribute("data-auto-swap"));
        var cur = state.isRain ? sc.rainCandidate : sc.selectedCandidate;
        var nextIdx = (cur + 1) % sc.candidates.length;
        state.pins[sc.id] = nextIdx;
        if (state.isRain) sc.rainCandidate = nextIdx;
        else sc.selectedCandidate = nextIdx;
        state.routePreview = null;
        state.adopted = false;
        state.personalMap = null;
        sc.status = "可拍";
        solveJointSelection();
        renderAll(false);
        showDecisionToast("已切至「" + sc.candidates[nextIdx].name + "」并重算排期");
      });
    });

    host.querySelectorAll("[data-jump-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setTab(btn.getAttribute("data-jump-tab"));
      });
    });

    var baseBtn = host.querySelector("#baselineToggleBtn");
    if (baseBtn) {
      baseBtn.addEventListener("click", function () {
        state.showBaseline = !state.showBaseline;
        renderPanel(false);
        renderMapOverlay();
      });
    }

    bindCityPicker(host, "script");

    var areaInput = host.querySelector("#scriptAreaInput");
    if (areaInput) {
      areaInput.addEventListener("input", function () {
        state.areaText = areaInput.value.trim();
        scriptInputChanged();
      });
      bindAutoComplete(areaInput, currentCityName(), function (name) {
        state.areaText = name;
        scriptInputChanged();
      }).catch(function () {});
    }

    bindScriptUpload(host);

    host.querySelectorAll("[data-city-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        applyCityPreset(btn.getAttribute("data-city-preset"));
      });
    });

    var clearPolygonBtn = host.querySelector("#clearPolygonBtn");
    if (clearPolygonBtn) {
      clearPolygonBtn.addEventListener("click", function () {
        state.scopeMode = "city";
        state.pickPath = null;
        state.mapPickMode = false;
        scriptInputChanged();
        renderPanel(false);
        renderMapOverlay();
      });
    }

    var pickBtn = host.querySelector("#enterMapPickBtn");
    if (pickBtn) {
      pickBtn.addEventListener("click", function () {
        var project = WS.project;
        state.scopeMode = "polygon";
        state.mapPickMode = true;
        scriptInputChanged();
        applyLayoutChrome(true);
        renderMapOverlay();
        if (amapMap) {
          startDrawPolygon(amapMap, function (path) {
            if (WS.project !== project || state.scopeMode !== "polygon") return;
            state.pickPath = path;
            scriptInputChanged();
            showToast("已画好 " + path.length + " 个顶点。点「完成并返回勘景」后，会在这个多边形里检索");
          }).catch(function () {
            showToast("多边形工具没有就绪");
          });
          showToast("在地图上单击画多边形，双击结束");
        } else {
          showToast("高德地图还没就绪，暂时不能画多边形");
        }
      });
    }

    host.querySelectorAll("[data-script-view]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var box = host.querySelector("#scriptTextarea");
        if (box) WS.project.scriptText = box.value;
        state.scriptView = btn.getAttribute("data-script-view") === "raw" ? "raw" : "preview";
        renderPanel(false);
        if (state.scriptView === "raw") {
          var ta = document.getElementById("scriptTextarea");
          if (ta) ta.focus();
        }
      });
    });

    host.querySelectorAll("[data-script-card]").forEach(function (card) {
      card.addEventListener("click", function () {
        var picked = parseScriptPreviewCards(WS.project.scriptText)[Number(card.getAttribute("data-script-card"))];
        state.scriptView = "raw";
        renderPanel(false);
        var ta = document.getElementById("scriptTextarea");
        if (ta) focusScriptLine(ta, picked && picked.header);
      });
    });

    host.querySelectorAll(".script-scene-photo").forEach(function (photo) {
      function showPhoto() {
        photo.classList.toggle("is-loaded", photo.naturalWidth > 0);
      }
      if (photo.complete) showPhoto();
      else photo.addEventListener("load", showPhoto, { once: true });
    });

    // 剧本页只负责确认剧本并进入下一页，地点检索由下一页自动发起
    var enterBtn = host.querySelector("#enterScheduleBtn");
    if (enterBtn) {
      enterBtn.addEventListener("click", function () {
        var box = host.querySelector("#scriptTextarea");
        if (box) WS.project.scriptText = box.value;
        if (!currentScriptStep().canEnter) {
          showToast("请先粘贴剧本或上传剧本文件");
          return;
        }
        setTab(downstreamTab());
      });
    }

    var retryBtn = host.querySelector("#retryRecallBtn");
    if (retryBtn) {
      retryBtn.addEventListener("click", function () {
        state.recallFailKey = null;
        maybeAutoRecall();
      });
    }

    var closePub = host.querySelector("#closePublishBtn");
    if (closePub) {
      closePub.addEventListener("click", function () {
        setTab(state.prevTab || "schedule");
      });
    }

    if (state.tab === "assets") bindAssetsCanvasEvents(host);

    host.querySelectorAll("[data-copy-prompt]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var sc = getScene(btn.getAttribute("data-copy-prompt"));
        var origLabel = btn.textContent;
        copyText(formatPromptForPlatform(sc, state.promptPlatform));
        btn.textContent = "已复制";
        showToast("已复制「" + sc.name + "」" + platformLabel(state.promptPlatform) + "格式 Prompt");
        setTimeout(function () { btn.textContent = origLabel; }, 1400);
      });
    });

    host.querySelectorAll("[data-ref-mode]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        state.refMode = btn.getAttribute("data-ref-mode");
        renderPanel(false);
      });
    });

    host.querySelectorAll("[data-ref-preset]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var p = WS.reference.presets[+btn.getAttribute("data-ref-preset")];
        if (!p) return;
        state.refToken += 1;
        state.refLive = null;
        state.refMode = p.mode;
        state.refQuery = p.query;
        state.refCompareIdx = 0;
        state.refActiveTradeIdx = -1;
        renderAll(false);
        showToast("已载入样例：" + p.label);
      });
    });

    var refRun = host.querySelector("#refRunBtn");
    if (refRun) {
      refRun.addEventListener("click", function () {
        var inp = host.querySelector("#refQueryInput");
        var q = inp && inp.value.trim() ? inp.value.trim() : state.refQuery;
        state.refCompareIdx = 0;
        state.refActiveTradeIdx = -1;
        searchAmapPlaces(q);
      });
    }
    var refInput = host.querySelector("#refQueryInput");
    if (refInput) {
      bindAutoComplete(refInput, currentCityName(), function (name) {
        state.refQuery = name;
        state.refCompareIdx = 0;
        searchAmapPlaces(name);
      }).catch(function () {});
      refInput.addEventListener("input", function () {
        state.refQuery = refInput.value;
        state.refCompareIdx = 0;
        state.refActiveTradeIdx = -1;
        var box = host.querySelector("#refResults");
        if (box) {
          box.innerHTML = referenceResultsHtml(activeReference());
          bindRefResultClicks(host);
        }
        renderMapOverlay();
      });
    }
    bindRefResultClicks(host);

    function bindRefResultClicks(root) {
      root.querySelectorAll("[data-trade-idx]").forEach(function (row) {
        row.addEventListener("click", function () {
          var idx = +row.getAttribute("data-trade-idx");
          state.refActiveTradeIdx = state.refActiveTradeIdx === idx ? -1 : idx;
          var box = root.querySelector("#refResults");
          if (box) {
            box.innerHTML = referenceResultsHtml(activeReference());
            bindRefResultClicks(root);
          }
          renderMapOverlay();
        });
      });
      root.querySelectorAll("[data-ref-idx]").forEach(function (card) {
        card.addEventListener("click", function (e) {
          if (e.target.closest("button")) return;
          state.refCompareIdx = +card.getAttribute("data-ref-idx");
          var box = root.querySelector("#refResults");
          if (box) {
            box.innerHTML = referenceResultsHtml(activeReference());
            bindRefResultClicks(root);
          }
          renderMapOverlay();
        });
      });
      root.querySelectorAll("[data-inject-scene]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var sceneId = btn.getAttribute("data-inject-scene");
          var idx = +btn.getAttribute("data-inject-idx");
          if (!getScene(sceneId) || !Number.isFinite(idx)) return;
          state.refSceneId = sceneId;
          state.activeSceneId = sceneId;
          setTab("schedule");
          previewSwap(sceneId, idx);
        });
      });
      root.querySelectorAll("[data-live-alt]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          previewLiveAlt(+btn.getAttribute("data-live-alt"));
        });
      });
    }

    host.querySelectorAll("[data-dl-schedule]").forEach(function (btn) {
      btn.addEventListener("click", exportScheduleJson);
    });
    host.querySelectorAll("[data-dl-assets]").forEach(function (btn) {
      btn.addEventListener("click", exportAssetsJson);
    });
    host.querySelectorAll("[data-dl-ref]").forEach(function (btn) {
      btn.addEventListener("click", exportReferenceJson);
    });
    host.querySelectorAll("[data-copy-map-schema]").forEach(function (btn) {
      btn.addEventListener("click", copyPersonalMapSchema);
    });
    host.querySelectorAll("[data-dl-csv]").forEach(function (btn) {
      btn.addEventListener("click", exportOutreachCsv);
    });

    var weightToggle = host.querySelector("#weightToggle");
    if (weightToggle) {
      weightToggle.addEventListener("click", function () {
        state.weightsOpen = !state.weightsOpen;
        var card = host.querySelector(".weight-card");
        if (card) card.classList.toggle("is-open", state.weightsOpen);
      });
    }
    host.querySelectorAll("input[data-w]").forEach(function (input) {
      input.addEventListener("input", function () {
        var key = input.getAttribute("data-w");
        state.weights[key] = +input.value;
        var val = host.querySelector('[data-w-val="' + key + '"]');
        if (val) val.textContent = input.value;
        var summary = host.querySelector(".weight-toggle span");
        if (summary) {
          summary.textContent = state.weights.fit + "/" + state.weights.route + "/" + state.weights.rep + "/" + state.weights.logistics;
        }
        liveResortCandidates(host);
      });
      input.addEventListener("change", function () {
        state.pins = {};
        state.routePreview = null;
        state.adopted = false;
        state.personalMap = null;
        solveJointSelection();
        renderAll(false);
        pulseMapScores();
        showDecisionToast("已按权重搜索 " + state.solveCombos + " 组并重算排期（" + state.lastSolveMs + " ms）");
      });
    });
  }

  function liveCallLedger() {
    var calls = [];
    var pack = state.weatherPack;
    if (pack && !pack.liveError && pack.summary && pack.summary !== "天气未返回") {
      calls.push({
        name: "天气",
        ms: "",
        detail: currentCityName() + " · " + pack.summary,
        ok: true,
      });
    }
    var plan = getPlan();
    if (state.projectMode === "comic") {
      for (var ci = 1; ci < WS.scenes.length; ci++) {
        var fromScene = WS.scenes[ci - 1];
        var toScene = WS.scenes[ci];
        var fromCand = activeCandidate(fromScene);
        var toCand = activeCandidate(toScene);
        if (!fromCand || !toCand || transitionOf(toScene) === "cut") continue;
        var walk = comicRoads.get(routeKey(fromCand.lnglat, toCand.lnglat));
        if (!walk || walk.status === "loading") continue;
        calls.push({
          name: walk.source === "mock" ? "模拟步行" : "步行",
          real: walk.source === "direction-v5",
          ms: walk.status === "ok" ? (walk.ms || 1) + "ms" : "",
          detail: fromCand.name + " → " + toCand.name + (walk.status === "ok"
            ? " · " + walk.minutes + "′ / " + Number(walk.km).toFixed(1) + " km" : " · 未返回"),
          ok: walk.status === "ok",
        });
      }
    } else {
      for (var i = 1; i < plan.blocks.length; i++) {
        var from = plan.blocks[i - 1];
        var to = plan.blocks[i];
        var hit = roadOf(from.cand.lnglat, to.cand.lnglat);
        if (!hit) continue;
        var label = hit.source === "mock" ? "模拟路线" : (hit.source === "js-walking" || hit.mode === "walk" ? "步行" : (hit.source === "direction-v5" ? "路径规划 2.0" : "驾车路网"));
        if (hit.status === "ok") {
          calls.push({
            name: label,
            ms: (hit.ms || 1) + "ms",
            detail: from.cand.name + " → " + to.cand.name + " · " + hit.minutes + "′ / " + hit.km.toFixed(1) + " km",
            ok: true,
            simulated: hit.source === "mock",
            real: hit.source === "direction-v5",
          });
        } else if (hit.status === "error") {
          calls.push({
            name: label,
            ms: "",
            detail: from.cand.name + " → " + to.cand.name + " · 未返回",
            ok: false,
          });
        }
      }
    }
    plan.blocks.forEach(function (b) {
      if (!b.cand.liveCounts) return;
      calls.push({
        name: "周边检索",
        ms: "",
        detail: b.cand.name + " · poi " + (b.cand.poiId || "—") + capacityTraceText(b.cand) + " · 光影未做通视",
        ok: true,
      });
    });
    if (state.refLive && state.refLive.status === "ready" && state.refLive.origin) {
      calls.push({
        name: "地点检索",
        ms: (state.refLive.ms || 1) + "ms",
        detail: state.refLive.origin.name,
        ok: true,
      });
    }
    plan.blocks.forEach(function (b) {
      var crowd = b.cand.crowd;
      if (!crowd || (crowd.status !== "ready" && crowd.status !== "error")) return;
      var win = b.cand.peakWindow;
      var real = !!readKey("amapWeb");
      calls.push({
        name: real ? "千舆客流" : "模拟客流",
        ms: "",
        detail: b.cand.name + (crowd.status === "ready"
          ? " · " + (win ? "高峰 " + fmtHour(win.start) + "–" + fmtHour(win.end) : "无高峰") + " · " + crowdSourceLabel(crowd)
          : " · " + crowd.error),
        ok: crowd.status === "ready",
        real: real,
        simulated: !real,
      });
    });
    // 模拟地图下的检索、天气与步行都是本地假数据，只有带 Web 服务 Key 的后端路线算高德返回
    calls.forEach(function (c) {
      if (mockOn() && !c.real) c.simulated = true;
    });
    state.traceStats = {
      live: calls.filter(function (c) { return c.ok && !c.simulated; }).length,
      simulated: calls.filter(function (c) { return c.ok && c.simulated; }).length,
    };
    return calls;
  }

  function syncTraceChrome(list) {
    list = list || liveCallLedger();
    var sub = document.getElementById("traceDrawerSub");
    var stats = state.traceStats || { live: 0 };
    if (sub) {
      sub.textContent = stats.live
        ? "高德已返回 " + stats.live + " 次。" + (state.projectMode === "comic" ? "漫剧路线来自步行规划。" : "淘汰原因在候选列表下方，不在这里重复。")
        : (stats.simulated ? "以下 " + stats.simulated + " 条是模拟数据，没有请求高德。在设置里填入自己的 Key 后改为真实调用。" : "还没有高德返回。解析或重算路网后，调用会出现在这里。");
    }
    return list;
  }

  /* ------------------------------------------------------------ 高德调用账本（不再重复光影、后勤和淘汰文案） */
  function renderTraceDrawer() {
    var body = document.getElementById("traceDrawerBody");
    var list = syncTraceChrome();
    var statsNow = state.traceStats || { live: 0 };
    var rows = list.length
      ? list.map(function (c) {
        return (
          '<div class="trace-item">' +
          '<div class="trace-top"><span class="trace-api">' + esc(c.name) + '</span><span class="trace-ms">' + esc(c.ms || (c.ok ? "已返回" : "未返回")) + "</span></div>" +
          '<div class="trace-res">' + esc(c.detail) + "</div>" +
          "</div>"
        );
      }).join("")
      : '<p class="trace-demo-note">账本是空的。完成一次高德检索或路网返回后，这里只列出接口名、耗时和起终点。</p>';
    var boundaryCard =
      '<div class="trace-item">' +
      '<div class="trace-top"><span class="trace-api">计算口径与边界</span><span class="trace-ms">未做通视 · 单次路网</span></div>' +
      '<div class="trace-reason">光影仅基于 GCJ-02 太阳几何与开阔 POI 方位角，未接入 DEM/DSM，<b>未做楼宇通视/遮挡校验</b>（外滩等高楼密集区需现场确认）。路网为高德查询时刻单次预估耗时，不做分时段路况预测。逐小时客流是与拍摄日同星期几的历史驻留人数（没填 Web 服务 Key 时是模拟曲线），不是拍摄日实时客流；没有客流数据的点按片区避峰时段。</div>' +
      "</div>";
    body.innerHTML =
      '<div class="trace-stats">' +
      "<span>已返回 " + (statsNow.live || 0) + " 次</span>" +
      '<button type="button" class="ghost-btn" id="exportReplayBtn" style="margin-left:auto;">导出回放</button></div>' +
      boundaryCard +
      rows;

    var exportReplay = body.querySelector("#exportReplayBtn");
    if (exportReplay) {
      exportReplay.addEventListener("click", function () {
        var bodySnap = downloadSnapshot({
          source: state.recall.source,
          city: currentCityName(),
          scriptText: WS.project.scriptText,
          scenes: WS.scenes,
          roads: dumpRoads(),
          weather: state.weatherPack,
        });
        saveSnapshot(bodySnap);
        showToast("已导出带回放时间戳的 JSON");
      });
    }
  }

  function setTraceOpen(open) {
    state.traceOpen = open;
    var drawer = document.getElementById("traceDrawer");
    drawer.classList.toggle("is-open", open);
    drawer.setAttribute("aria-hidden", open ? "false" : "true");
    document.getElementById("topTraceBtn").classList.toggle("is-on", open);
    document.getElementById("topTraceBtn").setAttribute("aria-pressed", open ? "true" : "false");
    if (open) {
      if (state.mcpOpen) setMcpOpen(false);
      renderTraceDrawer();
    }
  }

  /* ------------------------------------------------------------ 目标城市：先省份，再该省城市 */
  function provinceByName(name) {
    var list = WS.provinces || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === name) return list[i];
    }
    return null;
  }

  function currentProvince() {
    return state.province || "";
  }

  function optionList(items, selected, placeholder) {
    var html = '<option value="">' + esc(placeholder || "不限") + "</option>";
    (items || []).forEach(function (name) {
      if (!name) return;
      html += '<option value="' + esc(name) + '"' + (name === selected ? " selected" : "") + ">" + esc(name) + "</option>";
    });
    return html;
  }

  function selectedCities() {
    return state.cities.filter(function (name) { return !!name; });
  }

  function chosenCityHtml() {
    var list = selectedCities();
    if (!list.length) {
      return '<span class="city-chosen-empty">还没有城市。从上方选择，或在下方直接添加，可以选多个。</span>';
    }
    return list.map(function (name) {
      return '<button type="button" class="city-chip" data-city-remove="' + esc(name) + '" title="移除 ' + esc(name) + '">' + esc(name) + "<i>×</i></button>";
    }).join("");
  }

  function cityListNames() {
    var prov = provinceByName(state.province);
    return prov ? prov.cities.filter(function (name) { return !!name; }) : [];
  }

  function cityCountText() {
    var n = selectedCities().length;
    return n ? n + " 个" : "未选";
  }

  function cityPickerHtml(prefix) {
    return (
      '<div data-city-picker="' + prefix + '">' +
      '<div class="city-pair">' +
      '<label class="city-field"><span>省份</span>' +
      '<select class="city-input" id="' + prefix + 'Province">' +
      optionList((WS.provinces || []).map(function (p) { return p && p.name; }), currentProvince(), "不限") +
      "</select></label>" +
      '<label class="city-field"><span>城市</span>' +
      '<select class="city-input" id="' + prefix + 'City"' + (state.province ? "" : " disabled") + ">" +
      optionList(cityListNames(), "", state.province ? "选择后加入" : "先选省份") +
      "</select></label></div>" +
      '<div class="city-chosen-head"><span>已选城市</span><em data-city-count>' + cityCountText() + "</em></div>" +
      '<div class="city-chosen" data-city-chosen>' + chosenCityHtml() + "</div>" +
      '<div class="city-search">' +
      '<input type="text" class="city-input" id="' + prefix + 'CityInput" autocomplete="off" placeholder="列表中没有时直接添加，可多次添加" />' +
      '<button type="button" class="city-apply-btn" id="' + prefix + 'CityApplyBtn">添加</button>' +
      "</div></div>"
    );
  }

  function refreshCityPickers() {
    document.querySelectorAll("[data-city-picker]").forEach(function (box) {
      var chosen = box.querySelector("[data-city-chosen]");
      if (chosen) chosen.innerHTML = chosenCityHtml();
      var count = box.querySelector("[data-city-count]");
      if (count) count.textContent = cityCountText();
      var provSel = box.querySelector("select[id$='Province']");
      var citySel = box.querySelector("select[id$='City']");
      if (provSel) provSel.value = state.province || "";
      if (citySel) {
        citySel.disabled = !state.province;
        citySel.innerHTML = optionList(cityListNames(), "", state.province ? "选择后加入" : "先选省份");
      }
    });
    scriptInputChanged();
    if (state.tab === "schedule") renderPanel(false);
  }

  function addCity(name) {
    if (!name || name === "不限") return false;
    if (state.cities.indexOf(name) >= 0) {
      showToast("「" + name + "」已在已选列表里");
      return false;
    }
    state.cities.push(name);
    refreshCityPickers();
    showToast("已加入「" + name + "」，共 " + state.cities.length + " 个城市");
    return true;
  }

  function removeCity(name) {
    var i = state.cities.indexOf(name);
    if (i < 0) return;
    state.cities.splice(i, 1);
    refreshCityPickers();
    showToast(state.cities.length ? "已移除「" + name + "」，还剩 " + state.cities.length + " 个" : "已清空已选城市");
  }

  function bindCityPicker(root, prefix) {
    var box = root.querySelector('[data-city-picker="' + prefix + '"]');
    var provSel = root.querySelector("#" + prefix + "Province");
    var citySel = root.querySelector("#" + prefix + "City");
    var input = root.querySelector("#" + prefix + "CityInput");
    var btn = root.querySelector("#" + prefix + "CityApplyBtn");
    if (!box || !provSel || !citySel) return;

    box.addEventListener("click", function (e) {
      var rm = e.target.closest("[data-city-remove]");
      if (rm) removeCity(rm.getAttribute("data-city-remove"));
    });
    provSel.addEventListener("change", function () {
      state.province = provSel.value || "";
      refreshCityPickers();
      showToast(state.province ? "从「" + state.province + "」选择城市加入，已选列表会保留" : "省份不限，可直接输入城市");
    });
    citySel.addEventListener("change", function () {
      var val = citySel.value;
      if (!val) return;
      addCity(val);
    });
    if (btn && input) {
      var commit = function () {
        var val = normalizeCity(input.value);
        if (!val || val === "不限") { showToast("请输入要添加的城市"); return; }
        if (addCity(val)) input.value = "";
      };
      btn.addEventListener("click", commit);
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
      });
    }
  }

  function normalizeCity(raw) {
    var v = String(raw || "").trim().replace(/\s+/g, "");
    if (!v) return "";
    // 去掉常见后缀，保持「上海市 → 上海」，但区县、州盟等原样保留
    if (v.length > 2 && /市$/.test(v) && !/地级市$/.test(v)) v = v.replace(/市$/, "");
    return v;
  }

  /* ------------------------------------------------------------ 设置：高德 Key / 大模型地址、模型与 Key（仅存本机 localStorage） */
  var KEY_STORE = {
    amap: "lenspin.amapKey",
    amapSec: "lenspin.amapSecurityJsCode",
    amapWeb: "lenspin.amapWebKey",
    llm: "lenspin.llmKey",
    llmBaseUrl: "lenspin.llmBaseUrl",
    llmModel: "lenspin.llmModel",
    webhook: "lenspin.webhookUrl",
  };

  function readKey(name) {
    try { return localStorage.getItem(KEY_STORE[name]) || ""; } catch (err) { return ""; }
  }

  function writeKey(name, value) {
    try {
      if (value) localStorage.setItem(KEY_STORE[name], value);
      else localStorage.removeItem(KEY_STORE[name]);
      return true;
    } catch (err) {
      return false;
    }
  }

  // 供后续接入高德 Web 服务 / 大模型调用时读取
  window.LENSPIN_SETTINGS = {
    getAmapKey: function () { return readKey("amap"); },
    getLlmKey: function () { return readKey("llm"); },
    getLlmBaseUrl: function () { return readKey("llmBaseUrl"); },
    getLlmModel: function () { return readKey("llmModel"); },
  };

  function llmStatus() {
    var key = readKey("llm");
    var url = readKey("llmBaseUrl");
    var model = readKey("llmModel");
    if (key && url && model) return "已配置";
    if (key || url || model) return "未填完整";
    return "可选 · 未启用";
  }

  function refreshSettingsStatus() {
    var amap = readKey("amap") || amapCfg().key;
    var llm = llmStatus();
    var setState = function (id, text, ready) {
      var el = document.getElementById(id);
      if (!el) return;
      el.textContent = text;
      el.classList.toggle("is-set", ready);
      el.classList.toggle("is-partial", text === "未填完整");
    };
    setState("amapKeyState", amap ? "已配置" : "未填 · 模拟地图", !!amap);
    var sec = readKey("amapSec");
    setState("amapSecState", sec ? "已配置" : "未配置", !!sec);
    var web = readKey("amapWeb");
    setState("amapWebKeyState", web ? "已配置" : "未填 · 模拟数据", !!web);
    var llmReady = llm === "已配置";
    setState("llmKeyState", llm, llmReady);
    var dot = document.getElementById("settingsDot");
    if (dot) dot.hidden = !!amap;
  }

  function setSettingsOpen(open) {
    var modal = document.getElementById("settingsModal");
    modal.hidden = !open;
    if (!open) return;
    document.getElementById("amapKeyInput").value = readKey("amap");
    document.getElementById("amapSecInput").value = readKey("amapSec");
    document.getElementById("amapWebKeyInput").value = readKey("amapWeb");
    document.getElementById("llmBaseUrlInput").value = readKey("llmBaseUrl");
    document.getElementById("llmModelInput").value = readKey("llmModel");
    document.getElementById("llmKeyInput").value = readKey("llm");
    ["amapKeyInput", "amapSecInput", "amapWebKeyInput", "llmKeyInput"].forEach(function (id) { document.getElementById(id).type = "password"; });
    document.querySelectorAll("[data-eye]").forEach(function (b) { b.textContent = "显示"; });
    refreshSettingsStatus();
    setTimeout(function () { document.getElementById("amapKeyInput").focus(); }, 0);
  }

  function initSettings() {
    var close = function () { setSettingsOpen(false); };
    document.getElementById("settingsBtn").addEventListener("click", function () {
      setSettingsOpen(true);
    });
    document.getElementById("settingsCloseBtn").addEventListener("click", close);
    document.getElementById("settingsCancelBtn").addEventListener("click", close);
    document.getElementById("settingsMask").addEventListener("click", close);

    document.querySelectorAll("[data-eye]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var input = document.getElementById(btn.getAttribute("data-eye"));
        var show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.textContent = show ? "隐藏" : "显示";
      });
    });

    document.getElementById("settingsSaveBtn").addEventListener("click", function () {
      var amap = document.getElementById("amapKeyInput").value.trim();
      var amapSec = document.getElementById("amapSecInput").value.trim();
      var amapWeb = document.getElementById("amapWebKeyInput").value.trim();
      var llmUrl = document.getElementById("llmBaseUrlInput").value.trim().replace(/\/+$/, "");
      var llmModel = document.getElementById("llmModelInput").value.trim();
      var llm = document.getElementById("llmKeyInput").value.trim();
      var prevWeb = readKey("amapWeb");
      var prevSec = readKey("amapSec");
      var prevAmap = readKey("amap");
      var ok = writeKey("amap", amap) && writeKey("amapSec", amapSec) && writeKey("amapWeb", amapWeb) && writeKey("llmBaseUrl", llmUrl) && writeKey("llmModel", llmModel) && writeKey("llm", llm);
      if (ok && amapWeb !== prevWeb) {
        clearRoadCache();
        clearCrowdData();
        state.personalMap = null;
        if (state.tab === "schedule") ensurePlanRoads();
      }
      refreshSettingsStatus();
      if (!ok) { showToast("浏览器禁止本地存储，设置未能保存"); return; }
      close();
      var reloadHint = (amap !== prevAmap || amapSec !== prevSec) ? "JS Key 和安全密钥刷新页面后生效。" : "";
      var any = amap || amapSec || amapWeb || llmUrl || llmModel || llm;
      showToast(any ? "设置已保存（仅存于本机浏览器）。" + reloadHint : "未填写任何内容");
    });

    document.getElementById("settingsClearBtn").addEventListener("click", function () {
      writeKey("amap", "");
      writeKey("amapSec", "");
      writeKey("amapWeb", "");
      writeKey("llm", "");
      writeKey("llmBaseUrl", "");
      writeKey("llmModel", "");
      clearRoadCache();
      clearCrowdData();
      state.personalMap = null;
      document.getElementById("amapKeyInput").value = "";
      document.getElementById("amapSecInput").value = "";
      document.getElementById("amapWebKeyInput").value = "";
      document.getElementById("llmBaseUrlInput").value = "";
      document.getElementById("llmModelInput").value = "";
      document.getElementById("llmKeyInput").value = "";
      refreshSettingsStatus();
      showToast("已清除本机保存的全部设置。刷新页面后回到模拟地图。");
    });

    refreshSettingsStatus();
  }

  /* ------------------------------------------------------------ 剧本文件上传（本地解析，不上传服务器） */
  function formatBytes(n) {
    if (n < 1024) return n + " B";
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
    return (n / 1024 / 1024).toFixed(1) + " MB";
  }

  function scriptStats(text) {
    var t = String(text || "");
    var chars = t.replace(/\s/g, "").length;
    var scenes = (t.match(/(?:^|\n)\s*第\s*[0-9０-９一二三四五六七八九十百零两]+\s*[幕场场景集]/g) || []).length;
    if (!scenes) scenes = (t.match(/(^|\n)\s*(INT\.|EXT\.|I\/E\.|内景|外景|场景|SCENE)/gi) || []).length;
    if (!scenes && chars) scenes = Math.min(24, t.split(/\n\s*\n|\n/).filter(function (l) { return l.trim().length > 6; }).length);
    return { chars: chars, scenes: scenes, pois: scenes * 3 };
  }

  function refreshScriptStats() {
    var box = document.getElementById("scriptTextarea");
    if (!box) return;
    var st = scriptStats(box.value);
    var set = function (id, v) { var el = document.getElementById(id); if (el) el.textContent = v; };
    set("kvScenes", parseScriptPreviewCards(box.value).length); // 与右侧场次卡片同一套切分，数量一致
    set("kvChars", st.chars);
  }

  function decodeTextBuffer(buf) {
    var text = new TextDecoder("utf-8").decode(buf);
    if (text.indexOf("\uFFFD") >= 0) {
      try { text = new TextDecoder("gbk").decode(buf); } catch (err) { /* 保持 utf-8 结果 */ }
    }
    return text.replace(/^\uFEFF/, "");
  }

  function readDocxText(buf) {
    var dv = new DataView(buf);
    var u8 = new Uint8Array(buf);
    var eocd = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return Promise.reject(new Error("不是有效的 .docx 文件"));
    var count = dv.getUint16(eocd + 10, true);
    var p = dv.getUint32(eocd + 16, true);
    var entry = null;
    for (var n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var csize = dv.getUint32(p + 20, true);
      var nlen = dv.getUint16(p + 28, true);
      var elen = dv.getUint16(p + 30, true);
      var clen = dv.getUint16(p + 32, true);
      var lho = dv.getUint32(p + 42, true);
      var name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      if (name === "word/document.xml") { entry = { method: method, csize: csize, lho: lho }; break; }
      p += 46 + nlen + elen + clen;
    }
    if (!entry) return Promise.reject(new Error("未找到文档正文"));
    var ln = dv.getUint16(entry.lho + 26, true);
    var le = dv.getUint16(entry.lho + 28, true);
    var start = entry.lho + 30 + ln + le;
    var raw = u8.slice(start, start + entry.csize);

    var xmlPromise;
    if (entry.method === 0) {
      xmlPromise = Promise.resolve(new TextDecoder().decode(raw));
    } else if (entry.method === 8 && typeof DecompressionStream === "function") {
      var stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      xmlPromise = new Response(stream).text();
    } else {
      return Promise.reject(new Error("当前浏览器不支持解析 .docx，请另存为 .txt"));
    }
    return xmlPromise.then(function (xml) {
      var doc = new DOMParser().parseFromString(xml, "application/xml");
      var paras = doc.getElementsByTagName("w:p");
      var out = [];
      for (var k = 0; k < paras.length; k++) {
        var runs = paras[k].getElementsByTagName("w:t");
        var line = "";
        for (var r = 0; r < runs.length; r++) line += runs[r].textContent;
        out.push(line);
      }
      return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    });
  }

  function loadScriptFile(file) {
    if (!file) return;
    var mode = state.projectMode;
    var project = WS.project;
    var name = file.name || "未命名";
    var ext = (name.split(".").pop() || "").toLowerCase();
    if (file.size > 8 * 1024 * 1024) { showToast("文件超过 8 MB，请精简后再上传"); return; }
    if (ext === "pdf" || ext === "doc") {
      showToast("暂不支持 ." + ext + "，请另存为 .docx 或 .txt 后上传");
      return;
    }
    showToast("正在读取「" + name + "」…");
    file.arrayBuffer().then(function (buf) {
      return ext === "docx" ? readDocxText(buf) : decodeTextBuffer(buf);
    }).then(function (text) {
      if (ext === "rtf") text = text.replace(/\\par[d]?/g, "\n").replace(/\{[^}]*\}|\\[a-z]+-?\d* ?/gi, "").trim();
      if (!String(text).trim()) { showToast("文件内容为空或无法识别文本"); return; }
      project.scriptText = String(text);
      if (project !== WS.project) {
        var saved = modeWorkspaces[mode];
        if (saved.project === project) {
          saved.values.scriptFile = { name: name, size: file.size };
          saved.values.scriptView = "preview";
          saved.values.scriptChosen = true;
          saved.values.presetId = "";
        }
        return;
      }
      state.scriptFile = { name: name, size: file.size };
      state.scriptView = "preview";
      state.scriptChosen = true;
      state.presetId = "";
      scriptInputChanged();
      renderPanel(false);
      showToast("已读取「" + name + "」· 识别 " + parseScriptPreviewCards(WS.project.scriptText).length + " 个场次");
    }).catch(function (err) {
      showToast("读取失败：" + (err && err.message ? err.message : "文件无法解析"));
    });
  }

  function bindScriptUpload(host) {
    var input = host.querySelector("#scriptFileInput");
    var btn = host.querySelector("#uploadScriptBtn");
    var zone = host.querySelector("#scriptDropZone");
    var box = host.querySelector("#scriptTextarea");
    if (!input || !btn || !zone) return;

    btn.addEventListener("click", function () { input.click(); });
    input.addEventListener("change", function () {
      if (input.files && input.files[0]) loadScriptFile(input.files[0]);
      input.value = "";
    });
    if (box) {
      box.addEventListener("input", function () {
        WS.project.scriptText = box.value;
        state.scriptChosen = true;
        state.presetId = "";
        scriptInputChanged();
        refreshScriptStats();
      });
    }

    var depth = 0;
    zone.addEventListener("dragenter", function (e) { e.preventDefault(); depth++; zone.classList.add("is-drag"); });
    zone.addEventListener("dragover", function (e) { e.preventDefault(); });
    zone.addEventListener("dragleave", function () { depth = Math.max(0, depth - 1); if (!depth) zone.classList.remove("is-drag"); });
    zone.addEventListener("drop", function (e) {
      e.preventDefault();
      depth = 0;
      zone.classList.remove("is-drag");
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) loadScriptFile(f);
    });

    var rm = host.querySelector("#removeScriptFileBtn");
    if (rm) rm.addEventListener("click", function () { state.scriptFile = null; renderPanel(false); });
  }

  function bindNodeCandClicks(host) {
    host.querySelectorAll("[data-node-cand]").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var sc = getScene(btn.getAttribute("data-node-cand"));
        var idx = +btn.getAttribute("data-node-cand-idx");
        if (!sc || !sc.candidates[idx]) return;
        if (state.projectMode === "comic") {
          sc.comicCandidate = idx;
          lockSpace(sc, sc.candidates[idx]);
          state.camView = null;
        }
        else {
          state.pins[sc.id] = idx;
          if (state.isRain) sc.rainCandidate = idx;
          else sc.selectedCandidate = idx;
        }
        state.activeSceneId = sc.id;
        state.guideCache = {};
        renderAll(false);
        refreshComicRoads();
        showDecisionToast("第 " + sc.no + " 场已采用「" + sc.candidates[idx].name + "」");
      });
    });
  }

  function repaintComicCandidates(host) {
    host.querySelectorAll(".shot-node").forEach(function (node) {
      var sc = getScene(node.getAttribute("data-node-id"));
      var box = node.querySelector(".node-cands");
      if (box && sc) box.innerHTML = comicCandButtons(sc);
      var scoreEl = node.querySelector(".node-score");
      if (scoreEl && sc) {
        var ctx = shotContext(sc);
        if (ctx) scoreEl.textContent = ctx.score;
      }
    });
    bindNodeCandClicks(host);
  }

  function captureAllComicFrames() {
    if (state.captureBusy) return;
    var scenes = WS.scenes.slice();
    if (!amapMap) { showToast("高德 3D 未加载；继续使用地图方位示意"); return; }
    state.captureBusy = true;
    var i = 0;
    var count = 0;
    var activeScene = state.activeSceneId;
    showToast("正在按机位飞跃高德 3D，逐镜截取构图底图");
    function finish() {
      state.captureBusy = false;
      state.activeSceneId = activeScene;
      state.camView = null;
      state.canvasMapPeek = false;
      amapMap.setRotation(0);
      amapMap.setPitch(state.is3d ? AMAP_PITCH_3D : 0);
      state.guideCache = {};
      applyLayoutChrome(true);
      renderAll(false);
      showToast("截取 " + count + " 张高德 3D 地图；无截图的场次使用方位示意");
    }
    function step() {
      if (state.tab !== "assets" || !state.captureBusy || WS.scenes[0] !== scenes[0]) { state.captureBusy = false; return; }
      if (i >= scenes.length) { finish(); return; }
      var sc = scenes[i];
      var ctx = shotContext(sc);
      if (!ctx || ctx.cand.indoor) { i += 1; step(); return; }
      var key = captureKey(sc, ctx);
      state.activeSceneId = sc.id;
      state.is3d = true;
      state.canvasMapPeek = true;
      state.camView = {
        sceneId: sc.id,
        name: ctx.shot.name || ctx.cand.name,
        az: ctx.shot.az,
        ll: ctx.shot.ll,
        target: ctx.aim,
        captureKey: key,
      };
      applyLayoutChrome(true);
      renderMapOverlay();
      applyCamView(false);
      setTimeout(function () {
        var current = state.tab === "assets" && state.camView && state.camView.captureKey === key && shotContext(sc);
        if (current && captureKey(sc, current) === key) {
          var url = captureMapPng();
          if (url) { state.spatialCaptures[key] = url; count++; }
        }
        i += 1;
        step();
      }, 1100);
    }
    step();
  }

  async function fixContinuity(sceneId) {
    var sc = getScene(sceneId);
    if (!sc) return;
    var idx = WS.scenes.indexOf(sc);
    var prev = idx > 0 ? WS.scenes[idx - 1] : null;
    var prevLl = prev ? candLngLat(prev) : null;
    var selected = activeCandidate(sc);
    if (!prev || prev.pendingLocation || !selected || transitionOf(sc) === "cut") return;
    var previous = activeCandidate(prev);
    var options = sc.candidates.filter(function (c) { return c !== selected && distKm(prevLl, c.lnglat) <= 8; });
    await workspaceApi.fetchRouteMatrix(options.map(function (c) { return { fromLl: prevLl, toLl: c.lnglat }; }), { walkOnly: true });
    if (getScene(sceneId) !== sc || activeCandidate(sc) !== selected || activeCandidate(prev) !== previous || state.tab !== "assets") return;
    var before = comicRoads.get(routeKey(prevLl, selected.lnglat));
    var story = edgeStory(prev, sc);
    var styleFix = story.reason === "style";
    var prevMix = candidateMix(previous, prev);
    var curCos = styleCosine(prevMix, candidateMix(selected, sc));
    var maxMins = styleFix ? 25 : (before && before.status === "ok" ? before.minutes : Infinity);
    var matches = options.map(function (cand) {
      return { cand: cand, road: comicRoads.get(routeKey(prevLl, cand.lnglat)), cos: styleCosine(prevMix, candidateMix(cand, sc)) };
    }).filter(function (row) {
      if (!row.road || row.road.status !== "ok") return false;
      if (styleFix) return row.road.minutes <= maxMins && row.cos != null && (curCos == null || row.cos > curCos);
      return row.road.minutes < maxMins;
    }).sort(function (a, b) {
      if (styleFix) return (b.cos || 0) - (a.cos || 0) || a.road.minutes - b.road.minutes;
      return a.road.minutes - b.road.minutes || scoredCandidate(sc, b.cand, prev).score - scoredCandidate(sc, a.cand, prev).score;
    });
    if (!matches.length) {
      showToast(styleFix ? "候选里没有风貌更接近的点。可以点「找同风貌平替」向高德再检索" : "没有查到步行更短的替代点，保留原选景");
      return;
    }
    var best = matches[0];
    sc.comicCandidate = sc.candidates.indexOf(best.cand);
    lockSpace(sc, best.cand);
    state.guideCache = {};
    if (state.canvasMapPeek) {
      state.canvasMapPeek = false;
      applyLayoutChrome(true);
    }
    renderAll(false);
    refreshComicRoads();
    showToast("已换到「" + best.cand.name + "」，距上一场" + mockText("高德步行") + " " + best.road.minutes + " 分钟" +
      (styleFix && best.cos != null ? "，周边业态相似度 " + Math.round(best.cos * 100) + "%" : ""));
  }

  var substituteBusy = {};
  function findSubstitutes(sceneId) {
    var sc = getScene(sceneId);
    var cand = sc && activeCandidate(sc);
    if (!sc || !cand || substituteBusy[sceneId]) return;
    substituteBusy[sceneId] = true;
    showToast("正在向高德检索同风貌平替…");
    Promise.resolve(amapScriptReady).then(function () {
      return findStyleSubstitutes(currentCityName(), sc, cand, { rings: state.districtRings });
    }).then(function (pack) {
      substituteBusy[sceneId] = false;
      if (getScene(sceneId) !== sc) return;
      if (!pack.subs.length) {
        showToast(pack.error || "没有找到业态相近的平替");
        return;
      }
      var have = {};
      sc.candidates.forEach(function (c) { have[c.poiId || c.name] = true; });
      var added = 0;
      pack.subs.forEach(function (row) {
        if (have[row.cand.poiId || row.cand.name]) return;
        sc.candidates.push(row.cand);
        added += 1;
      });
      state.guideCache = {};
      renderAll(false);
      showToast("已加入 " + added + " 个同风貌平替候选，最像的相似度 " + (pack.subs[0].cosine == null ? "未知" : Math.round(pack.subs[0].cosine * 100) + "%"));
    }).catch(function (err) {
      substituteBusy[sceneId] = false;
      showToast("平替检索失败：" + (err && err.message || "未知原因"));
    });
  }

  /* ------------------------------------------------------------ 底部电影时间线排期条（态 1 专属） */
  var TL_START = 5;
  var TL_END = 22;

  function renderTimeline() {
    var dock = document.getElementById("timelineDock");
    dock.classList.toggle("is-hidden", state.tab !== "schedule");

    var sun = computeSunAt(state.scrubHour);
    document.getElementById("tlTimecode").textContent = fmtHour(state.scrubHour);
    document.getElementById("tlPhase").textContent =
      sun.phase + (sun.alt > -5 ? " · 太阳方位 " + Math.round(sun.az) + "° · 仰角 " + sun.alt.toFixed(1) + "°" : " · 日落后夜景窗口");

    var ticks = [];
    for (var h = 6; h <= 20; h += 2) {
      var tp = ((h - TL_START) / (TL_END - TL_START)) * 100;
      ticks.push('<span style="left:' + tp.toFixed(2) + '%;">' + ("0" + h).slice(-2) + "</span>");
    }
    ticks.push('<span style="right:0;transform:none;">22</span>');
    document.getElementById("tlTicks").innerHTML = ticks.join("");

    var svg = document.getElementById("tlSunSvg");
    var pct = function (hh) { return ((hh - TL_START) / (TL_END - TL_START)) * 1000; };
    var samples = [];
    for (var i = 0; i <= 68; i++) {
      var t = TL_START + ((TL_END - TL_START) * i) / 68;
      var alt = computeSunAt(t).alt;
      var y = 40 - ((alt + 8) / 72) * 34;
      samples.push({ t: t, x: pct(t), y: Math.max(3, Math.min(40, y)), alt: alt });
    }
    var d = samples.map(function (s, idx) { return (idx ? "L " : "M ") + s.x.toFixed(1) + " " + s.y.toFixed(1); }).join(" ");
    var bands = "";
    var run = null;
    function bandKind(sample) {
      if (sample.alt >= -6 && sample.alt < 0) return "blue";
      if (sample.alt >= 5 && sample.alt <= 25 && (sample.t < 9.5 || sample.t > 15)) return "gold";
      return "";
    }
    samples.forEach(function (sample) {
      var kind = bandKind(sample);
      if (kind && run && run.kind === kind) run.b = sample.x;
      else {
        if (run) bands += '<rect x="' + run.a.toFixed(1) + '" y="0" width="' + Math.max(0, run.b - run.a).toFixed(1) + '" height="44" fill="' + run.fill + '"/>';
        run = kind ? { kind: kind, a: sample.x, b: sample.x, fill: kind === "blue" ? "rgba(214,226,255,0.62)" : "rgba(255,224,189,0.62)" } : null;
      }
    });
    if (run) bands += '<rect x="' + run.a.toFixed(1) + '" y="0" width="' + Math.max(0, run.b - run.a).toFixed(1) + '" height="44" fill="' + run.fill + '"/>';
    svg.setAttribute("viewBox", "0 0 1000 44");
    svg.innerHTML = bands +
      '<path d="' + d + ' L 1000 40 L 0 40 Z" fill="rgba(240, 138, 30, 0.08)"/>' +
      '<path d="' + d + '" fill="none" stroke="#f08a1e" stroke-width="1.8" opacity="0.72"/>';

    var plan = getPlan();
    var span = TL_END - TL_START;
    function lp(h) { return ((h - TL_START) / span) * 100; }
    var html = "";
    var peak0 = WS.project.peakStart || 10;
    var peak1 = WS.project.peakEnd || 17;
    var peakSrc = WS.project.peakSource || "片区避峰配置（可调）";
    var peakCand = activeCandidate(getScene(state.activeSceneId));
    if (peakCand && peakCand.crowdHot && peakCand.peakWindow && peakCand.crowd) {
      peak0 = peakCand.peakWindow.start;
      peak1 = peakCand.peakWindow.end;
      peakSrc = crowdSourceLabel(peakCand.crowd) + "客流";
    }
    html += '<div class="tl-peak" title="避峰时段来源：' + esc(peakSrc) + '" style="left:' + lp(peak0).toFixed(2) + "%;width:" + (lp(peak1) - lp(peak0)).toFixed(2) + '%;"><em>避峰 ' + fmtHour(peak0) + "–" + fmtHour(peak1) + " · " + esc(peakSrc) + "</em></div>";
    var activeSc = getScene(state.activeSceneId);
    var activeCand = activeCandidate(activeSc);
    parseOpens((activeCand && activeCand.openHours) || activeSc.openHours).forEach(function (seg) {
      var a = Math.max(seg[0], TL_START);
      var b = Math.min(seg[1], TL_END);
      if (b <= a) return;
      html += '<div class="tl-open" style="left:' + lp(a).toFixed(2) + "%;width:" + (lp(b) - lp(a)).toFixed(2) + '%;"></div>';
    });
    plan.blocks.forEach(function (b, idx) {
      if (!idx) return;
      var road = roadOf(plan.blocks[idx - 1].cand.lnglat, b.cand.lnglat);
      if (!road || road.status !== "ok") return;
      var w = (road.minutes / 60) / span * 100;
      var modeWord = roadModeWord(road);
      var tip = "高德" + modeWord + " " + road.minutes + " 分钟 · " + (road.km || 0).toFixed(1) + " km · 查询时刻预估";
      html += '<div class="tl-transit" title="' + esc(tip) + '" style="left:' + (lp(b.start) - w).toFixed(2) + "%;width:" + Math.max(w, 1.1).toFixed(2) + '%;"><span>' + modeWord + " " + road.minutes + "′</span></div>";
    });
    plan.blocks.forEach(function (b) {
      var width = ((b.end - b.start) / span) * 100;
      var cls = b.scene.id === state.activeSceneId ? " is-active" : "";
      if (!b.windowHit) cls += " is-miss";
      else if (b.hot && !b.peakHit) cls += " is-peak";
      html += (
        '<div class="tl-clip' + cls + '" data-clip-id="' + b.scene.id + '" title="' + esc(routeTitle(b)) + '" ' +
        'style="left:' + lp(b.start).toFixed(2) + "%;width:" + Math.max(width, 4.6).toFixed(2) + '%;--clip-color:' + b.scene.color +
        ";" + photoStyle(b.scene, b.cand) + '">' +
        "<span>原" + b.scene.scriptNo + "</span></div>"
      );
    });
    var clipsEl = document.getElementById("tlClips");
    clipsEl.innerHTML = html;
    var laneRight = [];
    clipsEl.querySelectorAll(".tl-transit span").forEach(function (span) {
      var rect = span.getBoundingClientRect();
      var lane = 0;
      while (laneRight[lane] != null && rect.left < laneRight[lane] + 4) lane += 1;
      laneRight[lane] = rect.right;
      if (lane) span.style.top = (-13 - lane * 15) + "px";
    });
    var note = document.getElementById("tlNote");
    if (note) {
      note.textContent = plan.blocks.length
        ? plan.blocks.map(function (b) { return "原" + b.scene.scriptNo + "→" + fmtHour(b.start); }).join("  ·  ")
        : "当天没有可拍场次";
    }
    var legsEl = document.getElementById("tlLegs");
    if (legsEl) {
      var legs = [];
      plan.blocks.forEach(function (b, idx) {
        if (!b.traffic || !idx) return;
        var prevBlock = plan.blocks[idx - 1];
        legs.push('<span class="tl-leg">原' + prevBlock.scene.scriptNo + "→原" + b.scene.scriptNo + " " + trafficInline(b.traffic, b.trafficKey) + "</span>");
      });
      legsEl.innerHTML = legs.join("");
    }

    clipsEl.querySelectorAll(".tl-clip").forEach(function (el) {
      el.addEventListener("click", function (e) {
        e.stopPropagation();
        selectScene(el.getAttribute("data-clip-id"));
      });
    });

    var phPct = ((state.scrubHour - TL_START) / (TL_END - TL_START)) * 100;
    document.getElementById("tlPlayhead").style.left = Math.max(0, Math.min(100, phPct)).toFixed(2) + "%";
  }

  // 拖动时间轴与「一键展示」的光影扫掠共用同一套刷新
  function applyScrubHour(hour) {
    state.scrubHour = hour;
    renderTimeline();
    renderMapOverlay();
    var readout = document.querySelector(".light-readout");
    if (readout && state.tab === "schedule") {
      var sc = getScene(state.activeSceneId);
      var cand = activeCandidate(sc);
      var rel = preferredShot(sc, state.scrubHour, cand).rel;
      var txt = readout.querySelector(".light-readout-left span:last-child");
      var bdg = readout.querySelector(".light-badge");
      if (txt) txt.textContent = rel.desc;
      if (bdg) bdg.textContent = rel.badge;
      var pick = document.querySelector(".cam-pick");
      var rows = document.querySelector(".cam-rows");
      if (pick) pick.innerHTML = cameraPickHtml(sc, state.scrubHour);
      if (rows) rows.innerHTML = cameraRowsHtml(sc, state.scrubHour);
    }
  }

  function initTimelineScrub() {
    var track = document.getElementById("tlTrack");
    var dragging = false;

    function updateFromClientX(clientX) {
      var rect = track.getBoundingClientRect();
      var ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      applyScrubHour(TL_START + ratio * (TL_END - TL_START));
    }

    track.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".tl-clip")) return;
      dragging = true;
      track.setPointerCapture(e.pointerId);
      updateFromClientX(e.clientX);
    });
    track.addEventListener("pointermove", function (e) {
      if (dragging) updateFromClientX(e.clientX);
    });
    track.addEventListener("pointerup", function () { dragging = false; });
    track.addEventListener("pointercancel", function () { dragging = false; });
  }

  /* ------------------------------------------------------------ 地图拖拽与滚轮缩放 */
  function initMapPanZoom() {
    var vp = document.getElementById("mapViewport");
    var canvas = document.getElementById("mapCanvas");
    var dragging = false;
    var picking = false;
    var sx = 0, sy = 0, ox = 0, oy = 0;

    function applyPick(e) {
      if (!state.pickDrag) return;
      var px = clientToCanvas(e);
      var ll = unproject(px[0], px[1]);
      var drag = state.pickDrag;
      var o = drag.origin;
      var dx = ll[0] - drag.start[0];
      var dy = ll[1] - drag.start[1];
      var next = { west: o.west, east: o.east, south: o.south, north: o.north };
      if (drag.mode === "move") {
        next = { west: o.west + dx, east: o.east + dx, south: o.south + dy, north: o.north + dy };
      } else if (drag.mode === "draw") {
        next = { west: drag.start[0], east: ll[0], north: drag.start[1], south: ll[1] };
      } else if (drag.mode === "nw") {
        next.west = ll[0]; next.north = ll[1];
      } else if (drag.mode === "ne") {
        next.east = ll[0]; next.north = ll[1];
      } else if (drag.mode === "sw") {
        next.west = ll[0]; next.south = ll[1];
      } else if (drag.mode === "se") {
        next.east = ll[0]; next.south = ll[1];
      }
      state.pickRect = next;
      renderPickRect();
      var layerText = document.getElementById("mapLayerText");
      if (layerText) layerText.textContent = "框选 " + rectAreaKm2(next).toFixed(2) + " km² · 命中 " + rectHits(next) + " 个候选点";
    }

    vp.addEventListener("pointerdown", function (e) {
      if (state.mapPickMode && !e.target.closest(".map-zoom-controls, .map-controls, .map-layer-pill, .timeline-dock, .stage-backdrop")) {
        var handle = e.target.closest("[data-pick-handle]");
        var onRect = e.target.closest("#mapPickRect");
        var px = clientToCanvas(e);
        var ll = unproject(px[0], px[1]);
        state.pickDrag = {
          mode: handle ? handle.getAttribute("data-pick-handle") : (onRect ? "move" : "draw"),
          start: ll,
          origin: { west: state.pickRect.west, east: state.pickRect.east, south: state.pickRect.south, north: state.pickRect.north },
        };
        picking = true;
        vp.setPointerCapture(e.pointerId);
        e.preventDefault();
        return;
      }
      if (e.target.closest(".map-spot, .map-controls, .map-zoom-controls, .timeline-dock, .map-alert-pill, .map-layer-pill, .stage-backdrop")) return;
      if (amapMap) return; // 平移交给高德地图自身手势
      dragging = true;
      vp.classList.add("is-dragging");
      canvas.style.transition = "none";
      sx = e.clientX;
      sy = e.clientY;
      ox = state.panX;
      oy = state.panY;
      vp.setPointerCapture(e.pointerId);
    });

    vp.addEventListener("pointermove", function (e) {
      if (picking) { applyPick(e); return; }
      if (!dragging) return;
      state.panX = ox + (e.clientX - sx);
      state.panY = oy + (e.clientY - sy);
      applyCanvasTransform();
    });

    function endDrag() {
      picking = false;
      state.pickDrag = null;
      dragging = false;
      vp.classList.remove("is-dragging");
    }
    vp.addEventListener("pointerup", endDrag);
    vp.addEventListener("pointercancel", endDrag);

    vp.addEventListener("wheel", function (e) {
      if (e.target.closest(".side-panel, .timeline-dock, .trace-drawer, .stage-backdrop")) return;
      if (amapMap) {
        if (state.mapPickMode) {
          e.preventDefault();
          amapMap.setZoom(amapMap.getZoom() + (e.deltaY < 0 ? 0.35 : -0.35));
        }
        return;
      }
      e.preventDefault();
      canvas.style.transition = "none";
      var factor = e.deltaY < 0 ? 1.08 : 0.92;
      var nextZoom = Math.max(0.62, Math.min(2.1, state.zoom * factor));
      var rect = vp.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      state.panX = mx - ((mx - state.panX) / state.zoom) * nextZoom;
      state.panY = my - ((my - state.panY) / state.zoom) * nextZoom;
      state.zoom = nextZoom;
      applyCanvasTransform();
    }, { passive: false });
  }

  /* ------------------------------------------------------------ 导出功能 */
  function copyText(str) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).catch(function () {});
    }
  }

  function downloadJson(filename, data) {
    var blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 800);
  }

  function csvCell(value) {
    var s = value == null ? "" : String(value);
    if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function outreachRows() {
    return getPlan().blocks.map(function (b) {
      var c = b.cand;
      var sc = b.scene;
      var ll = c.lnglat || candLngLat(sc, c);
      return [
        b.shootNo,
        sc.scriptNo,
        routeTitle(b),
        c.name,
        c.poiId || sc.poiId,
        ll[0],
        ll[1],
        c.phone || sc.phone,
        c.openHours || sc.openHours,
        fmtHour(b.start) + "–" + fmtHour(b.end),
        sc.status,
        sc.logistics.grade,
      ];
    });
  }

  function exportOutreachCsv() {
    var header = ["拍摄顺序", "原幕序", "路线标题", "点位", "POI", "经度", "纬度", "电话", "营业时间", "建议时段", "场地状态", "后勤等级"];
    var lines = [header].concat(outreachRows()).map(function (row) {
      return row.map(csvCell).join(",");
    });
    var blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "lenspin-checkin-list.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 800);
    showToast("已下载离线打卡清单 CSV");
  }

  function exportScheduleJson() {
    var plan = getPlan();
    var base = getBaseline();
    downloadJson("lenspin-schedule.json", {
      project: WS.project.title,
      city: currentCityName(),
      cities: state.cities.slice(),
      boundary: {
        visibilityChecked: false,
        visibilityNote: "光影基于 GCJ-02 太阳几何与高德开阔 POI 方位角，未接入 DEM/DSM，未做楼宇通视校验，高楼街区需现场核验遮挡。",
        trafficNote: "路网耗时为高德查询时刻单次预估，不做拍摄日分时段路况预测；避峰优先用点位的历史（或模拟）逐小时客流，没有时用片区时段配置。",
        peakWindow: [WS.project.peakStart || 10, WS.project.peakEnd || 17],
      },
      optimized: { days: plan.days, km: +plan.km.toFixed(2), transitMin: plan.transit, peakHits: plan.peakHits, peakTotal: plan.peakTotal, windowHits: plan.windowHits, windowTotal: plan.windowTotal },
      baseline: { days: base.days, km: +base.km.toFixed(2), transitMin: base.transit },
      shootOrder: plan.blocks.map(function (b) { return b.scene.scriptNo; }),
      scenes: plan.blocks.map(function (b) {
        var c = b.cand;
        var sc = b.scene;
        return {
          shootNo: b.shootNo,
          scriptNo: sc.scriptNo,
          routeTitle: routeTitle(b),
          time: fmtHour(b.start) + "–" + fmtHour(b.end),
          poiId: c.poiId || sc.poiId,
          name: c.name,
          lon: c.lnglat[0],
          lat: c.lnglat[1],
          status: sc.status,
          openHours: c.openHours || sc.openHours,
          phone: c.phone || sc.phone,
          windowHit: b.windowHit,
          peakHit: b.peakHit,
          crowd: c.crowd && c.crowd.status === "ready" ? {
            source: c.crowd.simulated ? "mock" : "qianyu",
            dataDate: c.crowd.dataDate,
            peakWindow: c.peakWindow ? [c.peakWindow.start, c.peakWindow.end] : null,
            hours: c.crowd.hours,
          } : null,
          logistics: sc.logistics,
        };
      }),
    });
    showToast("已导出外联清单与排期表 JSON");
  }

  function pilgrimageForStop(scene, cand) {
    var hour = toHours(scene.storyTime || scene.time);
    var shot = preferredShot(scene, hour, cand);
    var aim = (cand && cand.targetLnglat) || scene.targetLnglat || cand.lnglat;
    var sun = computeSunAt(hour, aim);
    return pilgrimageLine(scene, cand, shot.az, shot.name, sun);
  }

  function pilgrimageMarkdown(board) {
    var lines = ["# 《" + board.project + "》空间参考说明", "", "地图截图与方位示意不代表现场通视。光影来自太阳几何推算。公开打卡点请以发布页实际确认结果为准。", ""];
    (board.shots || []).forEach(function (shot) {
      lines.push("## 场 " + shot.shot + " · " + shot.name + " · " + shot.source + (shot.adopted ? " · 已采用" : " · 候选"));
      if (shot.cameraAzimuth != null) lines.push("- 方位：" + (shot.cameraName || "地点中心") + " · " + shot.cameraAzimuth + "°");
      if (shot.continuity.walk) lines.push("- 衔接：" + shot.continuity.walk);
      lines.push("- 地点编号：" + (shot.poiId || "无") + " · GCJ-02 " + shot.location.lon + "," + shot.location.lat);
      if (shot.guideFile) lines.push("- " + (shot.guideKind === "amap-3d-map" ? "高德 3D 地图" : "方位示意") + "：" + shot.guideFile);
      lines.push("");
    });
    (board.unresolved || []).forEach(function (scene) { lines.push("- 第 " + scene.scene + " 场待选景：" + scene.name); });
    return lines.join("\n");
  }

  function promptsText(board) {
    return (board.shots || []).map(function (shot) {
      var p = shot.shotPrompts || shot.prompts;
      return "场 " + shot.shot + " · " + shot.name + "\n空间段\n" + (shot.prompt || "") +
        "\n\n建立镜头\n" + p.establishing + "\n\n人物正打\n" + p.facing + "\n\n人物反打\n" + p.reverse + "\n";
    }).join("\n");
  }

  function exportAssetsJson() {
    var board = buildStoryboardPayload();
    var files = [
      { name: "storyboard.json", data: JSON.stringify(board, null, 2) },
      { name: "spatial-prompts.txt", data: promptsText(board) },
      { name: "spatial-notes.md", data: pilgrimageMarkdown(board) },
    ];
    WS.scenes.forEach(function (sc) {
      var ctx = shotContext(sc);
      if (!ctx) return;
      var plate = guidePlate(sc, ctx);
      if (!plate) return;
      files.push({
        name: "guides/scene-" + sc.scriptNo + ".png",
        data: dataUrlBytes(plate),
      });
    });
    downloadZip("lenspin-spatial-scenes.zip", files);
    showToast("已下载高德空间分镜包");
  }

  function exportReferenceJson() {
    var refBook = activeReference();
    downloadJson("lenspin-reference-book.json", {
      query: state.refQuery,
      mode: state.refMode,
      shootDate: state.shootDate,
      verifiedSpots: refBook.verifiedSpots,
      styleMetrics: refBook.metrics,
      substitutes: refBook.substitutes,
      tradeLabels: WS.tradeLabels,
      focusMix: refBook.pairs && refBook.pairs[refBook.focus],
    });
    showToast("已导出《对标取景参考册》JSON");
  }

  function copyPersonalMapSchema() {
    var stops = publishStops().stops;
    var schema = JSON.stringify({
      tool: "maps_schema_personal_map",
      orgName: "《" + WS.project.title + (state.projectMode === "comic" ? "》剧后打卡" : "》剧中同款"),
      order: "script",
      lineList: personalMapLines(stops),
      skipped: stops.filter(function (s) { return !s.verified; }).map(function (s) {
        return { name: s.name, reason: "没有高德 poi_id" };
      }),
    }, null, 2);
    copyText(schema);
    showToast("已复制剧情顺序的专属地图参数");
  }

  function focusScriptLine(ta, line) {
    var text = ta.value;
    var at = line ? text.indexOf(line) : -1;
    ta.focus({ preventScroll: true });
    if (at < 0) return;
    // 先只放入目标行之前的内容量出高度，再还原全文，滚动位置就落在这一场
    ta.value = text.slice(0, at);
    ta.style.flex = "none";
    ta.style.height = "0";
    var top = at ? ta.scrollHeight : 0;
    ta.style.flex = ta.style.height = "";
    ta.value = text;
    ta.setSelectionRange(at, at + line.length);
    ta.scrollTop = Math.max(0, top - 40);
  }

  /* ------------------------------------------------------------ 顶层工作态与模式切换 */
  function scriptStepHint(step) {
    if (!step.canEnter) return "先选择一个样例，或上传 / 编辑自己的剧本。";
    return "";
  }

  function syncScriptStepChrome() {
    var step = currentScriptStep();
    ["schedule", "assets"].forEach(function (tab) {
      var link = document.querySelector('.tn-tab[data-tab="' + tab + '"]');
      if (!link) return;
      var available = tab === downstreamTab() && step.canEnter;
      link.setAttribute("aria-disabled", available ? "false" : "true");
      link.title = available ? "进入" + (tab === "assets" ? "分镜画布" : "勘景排期") + "，由高德检索推荐地点" : "先选择剧本";
      if (available) {
        link.href = "#" + tab;
        link.removeAttribute("tabindex");
      } else {
        link.removeAttribute("href");
        link.tabIndex = -1;
      }
    });
    var enter = document.getElementById("enterScheduleBtn");
    if (enter) enter.disabled = !step.canEnter;
    var hint = document.getElementById("scriptStepHint");
    if (hint) hint.textContent = scriptStepHint(step);
    document.querySelectorAll("[data-city-preset]").forEach(function (btn) {
      var selected = state.scriptChosen && state.presetId === btn.getAttribute("data-city-preset");
      btn.classList.toggle("is-active", selected);
      btn.setAttribute("aria-pressed", String(selected));
    });
  }

  function syncRailModeChrome() {
    var isComic = state.projectMode === "comic";
    document.getElementById("app").setAttribute("data-mode", state.projectMode);
    var dateLabel = document.querySelector(".tn-date span");
    if (dateLabel) {
      dateLabel.textContent = isComic ? "光照日期" : "拍摄日";
      dateLabel.parentNode.title = dateLabel.textContent + "。太阳方位角和高度角按该日、点位经纬度、上海时区（UTC+8）用 NOAA 太阳位置公式计算";
    }

    var schedItem = document.querySelector('.tn-tab[data-tab="schedule"]');
    var assetsItem = document.querySelector('.tn-tab[data-tab="assets"]');
    if (schedItem) schedItem.hidden = isComic;
    if (assetsItem) assetsItem.hidden = !isComic;

    document.querySelectorAll(".tn-mode-btn").forEach(function (btn) {
      var on = btn.getAttribute("data-project-mode") === state.projectMode;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    syncScriptStepChrome();
  }

  function setProjectMode(mode, opts) {
    var next = mode === "comic" ? "comic" : "live";
    if (!activateWorkspace(next)) return;
    saveProjectMode(next);

    setTab(state.tab !== "script" && currentScriptStep().canEnter ? downstreamTab() : "script");
    if (opts && opts.fromRail) {
      showToast(next === "comic" ? "已切换至 AI 漫剧" : "已切换至真人剧");
    }
  }

  function applyLayoutChrome(animateMap) {
    var layout = currentLayout();
    document.getElementById("app").setAttribute("data-layout", layout);
    document.getElementById("app").setAttribute("data-tab", state.tab);
    document.getElementById("stageBackdrop").hidden = layout !== "center";

    syncRailModeChrome();

    // 左栏激活态
    document.querySelectorAll(".tn-tab").forEach(function (btn) {
      var on = btn.getAttribute("data-tab") === state.tab || (state.tab === "reference" && btn.getAttribute("data-tab") === "schedule");
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });

    // 右上角唯一主 CTA「发布与交付」激活态
    var pubBtn = document.getElementById("openPublishBtn");
    var isPub = state.tab === "publish";
    pubBtn.classList.toggle("is-active", isPub);
    pubBtn.setAttribute("aria-pressed", isPub ? "true" : "false");
    document.getElementById("publishBtnLabel").textContent = isPub ? "返回工作台" : "发布与交付";

    // 剧本输入页是起点，还没有可交付内容：顶栏隐藏「发布与交付」
    pubBtn.style.display = state.tab === "script" || !currentScriptStep().ready ? "none" : "";

    centerMap(!!animateMap);
  }

  var TAB_IDS = { script: 1, reference: 1, schedule: 1, assets: 1, publish: 1 };

  function tabFromHash() {
    var id = (location.hash || "").replace(/^#/, "");
    return Object.hasOwn(TAB_IDS, id) ? id : "script";
  }

  function writeTabHash(tab) {
    var next = "#" + tab;
    if (location.hash === next) return;
    history.pushState({ tab: tab }, "", next);
  }

  function setTab(tab, fromHash) {
    if (!Object.hasOwn(TAB_IDS, tab)) tab = "script";
    if ((tab === "schedule" || tab === "reference") && activateWorkspace("live")) {
      saveProjectMode("live");
    } else if (tab === "assets" && activateWorkspace("comic")) {
      saveProjectMode("comic");
    }
    if (tab !== "script" && !currentScriptStep().canEnter) {
      tab = "script";
      if (!fromHash) showToast("先选择剧本，再进入下一步");
    }
    if (tab !== "publish" && state.tab !== "publish") {
      state.prevTab = tab;
    } else if (tab === "publish" && state.tab !== "publish") {
      state.prevTab = state.tab;
    }
    state.tab = tab;
    state.mapPickMode = false;
    state.canvasMapPeek = false;
    state.camView = null;
    if (tab !== "schedule") hideRainShift();
    if (!fromHash) writeTabHash(tab);
    else if (location.hash !== "#" + tab) history.replaceState({ tab: tab }, "", "#" + tab);
    applyLayoutChrome(true);
    renderAll(true);
    if (tab === "assets" && currentScriptStep().ready) refreshComicRoads();
    // 进入勘景页（或漫剧分镜页）时，若当前取景条件还没有检索结果，自动发起高德检索
    maybeAutoRecall();
  }

  function renderAll(resetScroll) {
    invalidatePlan();
    renderPanel(!!resetScroll);
    renderMapSpots();
    renderMapOverlay();
    renderTimeline();
    renderRainShift();
    if (state.traceOpen) renderTraceDrawer();
    else syncTraceChrome();
    if (state.mcpOpen) renderMcpDrawer();
    ensurePlanRoads();
    ensureCrowd();
  }

  function toggleLogistics() {
    state.showLogisticsLayer = !state.showLogisticsLayer;
    if (state.tab !== "schedule") {
      setTab("schedule");
      return;
    }
    renderPanel(false);
    renderMapOverlay();
  }

  function clearCamView() {
    state.camView = null;
    if (amapMap) {
      amapMap.setRotation(0);
      amapMap.setPitch(state.is3d ? AMAP_PITCH_3D : 0);
    }
    renderMapOverlay();
    if (state.tab === "assets") renderPanel(false);
  }

  function flyToCamera(sceneId) {
    var sc = getScene(sceneId);
    if (!sc) return;
    var cand = activeCandidate(sc);
    if (!cand) return;
    var ctx = state.tab === "assets" ? shotContext(sc) : null;
    if (ctx && cand.indoor) { showToast("地图看不到室内机位，请用现场资料核对"); return; }
    var hour = state.tab === "assets" ? toHours(sc.storyTime || sc.time) : state.scrubHour;
    var shot = ctx ? ctx.shot : preferredShot(sc, hour, cand);
    var target = ctx ? ctx.aim : sc.targetLnglat || candLngLat(sc, cand);
    state.activeSceneId = sc.id;
    state.camView = {
      sceneId: sc.id,
      name: shot.name || cand.name,
      az: shot.az,
      ll: shot.ll,
      target: target,
      captureKey: ctx ? captureKey(sc, ctx) : "",
    };
    state.is3d = true;
    if (state.tab === "assets") state.canvasMapPeek = true;
    var btn = document.getElementById("toggle3dBtn");
    if (btn) {
      btn.classList.add("is-on");
      btn.setAttribute("aria-pressed", "true");
    }
    applyLayoutChrome(true);
    renderMapOverlay();
    showToast(amapMap
      ? "高德 3D 已按朝向 " + shot.az + "° 转向「" + (shot.name || cand.name) + "」"
      : "高德 3D 暂不可用，参考卡仍用机位示意");
  }

  function captureMapPng() {
    try {
      var source = document.querySelector("#amapContainer canvas");
      if (!source || !source.width || !source.height) return "";
      var canvas = document.createElement("canvas");
      canvas.width = 1280; canvas.height = 720;
      var ctx = canvas.getContext("2d", { willReadFrequently: true });
      var scale = Math.min(1280 / source.width, 720 / source.height);
      var w = source.width * scale, h = source.height * scale;
      ctx.drawImage(source, (1280 - w) / 2, (720 - h) / 2, w, h);
      var pixels = ctx.getImageData(624, 344, 32, 32).data;
      if (!pixels.some(function (value, i) { return i % 4 === 3 && value > 0; })) return "";
      ctx.font = "18px sans-serif";
      ctx.fillStyle = "#111827";
      ctx.fillRect(0, 682, 340, 38);
      ctx.fillStyle = "#ffffff";
      ctx.fillText("高德地图 · 3D 地图视角（非街景）", 12, 707);
      return canvas.toDataURL("image/png");
    } catch (err) {
      return "";
    }
  }

  function captureCamView() {
    var view = state.camView;
    if (!view) return;
    var sc = getScene(view.sceneId);
    var ctx = shotContext(sc);
    if (!ctx || captureKey(sc, ctx) !== view.captureKey) {
      showToast("机位已变，请重新打开高德 3D 视角");
      return;
    }
    var url = captureMapPng();
    if (url) state.spatialCaptures[view.captureKey] = url;
    state.canvasMapPeek = false;
    clearCamView();
    applyLayoutChrome(true);
    showToast(url ? "已保存高德 3D 地图截图（非街景）" : "高德截图未返回有效画面，继续使用方位示意");
  }

  function dayMarks() {
    var ll = projectCentroid();
    function cross(fromH, toH, target, dir) {
      var prev = computeSunAt(fromH, ll).alt;
      var step = 0.02;
      var h;
      for (h = fromH + step; h <= toH; h += step) {
        var alt = computeSunAt(h, ll).alt;
        if (dir === "up" && prev <= target && alt > target) return Math.round(h * 100) / 100;
        if (dir === "down" && prev > target && alt <= target) return Math.round(h * 100) / 100;
        prev = alt;
      }
      return null;
    }
    var sun = sunWindows();
    return {
      rise: cross(4, 9, 0, "up"),
      dusk: sun.duskStart,
      set: cross(15, 20, 0, "down"),
      blue: cross(15, 21, -6, "down"),
    };
  }

  function callSheetHtml() {
    var plan = getPlan();
    var marks = dayMarks();
    function hm(h) { return h == null ? "—" : fmtHour(h); }
    var weather = weatherLabel();
    var rows = plan.blocks.map(function (b) {
      var sc = b.scene;
      var cand = b.cand;
      var logi = sceneLogistics(sc, cand);
      var shot = preferredShot(sc, b.start, cand);
      var stops = crewStops(sc, cand, b.start);
      var nav = stops.map(function (s) {
        if (!s.ll) return "<div>" + esc(s.role) + "未标注</div>";
        var extra = s.note ? " · " + s.note : "";
        return '<div><a href="' + esc(amapNavUri(s.ll, s.name)) + '" target="_blank" rel="noopener">' + esc(s.role) +
          "</a><br><small>" + esc(s.name + extra) + "</small></div>";
      }).join("");
      return "<tr><td>" + b.shootNo + "</td><td>" + (sc.scriptNo || sc.no) + "</td><td>" +
        esc(fmtHour(b.start) + "–" + fmtHour(b.end)) + "</td><td>" + esc(cand.name) +
        "<br><small>" + esc(cand.poiId || sc.poiId || "—") + "</small></td><td class=\"crew-cell\">" + nav + "</td><td>" +
        esc(cand.openHours || sc.openHours || "—") + "</td><td>" +
        esc((shot.name || "机位") + " " + shot.az + "° · " + shot.rel.badge) + "</td><td>" +
        esc((logi.grade || "—") + " · 停车 " + (logi.parking || "—")) + "</td><td>" +
        esc(cand.phone || sc.phone || "—") + "</td></tr>";
    }).join("");
    var rainRows = state.isRain
      ? plan.blocks.filter(function (b) { return b.cand.indoor; }).map(function (b) {
        return "<tr><td>" + esc(b.scene.name) + "</td><td>" + esc(b.cand.name) + "</td><td>降雨室内备选</td></tr>";
      }).join("")
      : "";
    return '<article class="callsheet">' +
      "<header><p>寻镜 · 剧组单日通告单</p><h1>《" + esc(WS.project.title) + "》</h1>" +
      "<ul><li>拍摄日 " + esc(state.shootDate) + "</li><li>" + esc(currentCityName()) + "</li><li>" +
      esc(weather || "样例气象") + "</li><li>" + plan.days + " 天 · " + plan.km.toFixed(1) + " km</li></ul></header>" +
      "<section><h2>光线窗</h2><p>日出 " + hm(marks.rise) + " · 黄金逆光 " + hm(marks.dusk) +
      " · 日落 " + hm(marks.set) + " · 蓝调 " + hm(marks.blue) + "</p></section>" +
      "<table><thead><tr><th>实拍</th><th>原序</th><th>时段</th><th>锁定点</th><th>导航</th><th>营业</th><th>机位与光</th><th>300m 后勤</th><th>外联</th></tr></thead><tbody>" +
      rows + "</tbody></table>" +
      (rainRows ? "<h2>降雨 15 分钟室内备选</h2><table><thead><tr><th>原场</th><th>备选</th><th>备注</th></tr></thead><tbody>" + rainRows + "</tbody></table>" : "") +
      '<p class="callsheet-foot">导航分别打开拍摄场地、集合点和停车入口。转场耗时若已返回高德路网，是查询时刻预估，不是拍摄日交通预测。</p></article>';
  }

  function openCallSheet() {
    var modal = document.getElementById("callSheetModal");
    var body = document.getElementById("callSheetBody");
    if (!modal || !body) return;
    body.innerHTML = callSheetHtml();
    modal.hidden = false;
  }

  function closeCallSheet() {
    var modal = document.getElementById("callSheetModal");
    if (modal) modal.hidden = true;
  }

  function playParseProgress(done) {
    var box = document.getElementById("parseProgress");
    var step = document.getElementById("parseProgressStep");
    var bar = document.getElementById("parseProgressBar");
    var steps = [
      "MCP · maps_geo",
      "MCP · maps_text_search",
      "Web API 2.0 · POI 2.0",
      "Web API 2.0 · 路径规划 2.0",
      "联合选景 + 桶内排序",
    ];
    var token = (state.parseToken || 0) + 1;
    state.parseToken = token;
    if (box) box.hidden = false;
    var i = 0;
    function tick() {
      if (token !== state.parseToken) return;
      if (i >= steps.length) {
        if (box) box.hidden = true;
        done();
        return;
      }
      if (step) step.textContent = steps[i] + " · 演示回放，不发起外网请求";
      if (bar) bar.style.width = ((i + 1) / steps.length * 100) + "%";
      i += 1;
      setTimeout(tick, 240);
    }
    tick();
  }

  function initControls() {
    document.querySelectorAll(".tn-tab").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        if (btn.getAttribute("aria-disabled") !== "true" && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return;
        e.preventDefault();
        setTab(btn.getAttribute("data-tab"));
      });
    });
    document.querySelectorAll(".tn-mode-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var box = document.getElementById("scriptTextarea");
        if (box) WS.project.scriptText = box.value;
        setProjectMode(btn.getAttribute("data-project-mode"), { fromRail: true });
      });
    });
    window.addEventListener("hashchange", function () {
      var tab = tabFromHash();
      if (tab !== state.tab || location.hash !== "#" + tab) setTab(tab, true);
    });

    document.getElementById("openPublishBtn").addEventListener("click", function () {
      if (state.tab === "publish") setTab(state.prevTab || "schedule");
      else setTab("publish");
    });

    document.getElementById("stageBackdrop").addEventListener("click", function () {
      if (state.tab === "publish") setTab(state.prevTab || "schedule");
    });

    document.getElementById("layerActionBtn").addEventListener("click", function () {
      if (state.routePreview) {
        cancelPreview();
        return;
      }
      if (state.camView) {
        clearCamView();
        showToast("已恢复正北全景");
        return;
      }
      if (state.tab === "schedule" && state.showLogisticsLayer) {
        state.showLogisticsLayer = false;
        renderPanel(false);
        renderMapOverlay();
        return;
      }
      if (state.tab === "assets" && state.canvasMapPeek) {
        state.canvasMapPeek = false;
        applyLayoutChrome(true);
        renderMapOverlay();
        requestAnimationFrame(function () { applyCanvasWorldTransform(false); });
        return;
      }
      state.mapPickMode = false;
      applyLayoutChrome(true);
      renderPanel(false);
      renderMapOverlay();
      showToast("已锁定取景范围");
      maybeAutoRecall();
    });

    document.getElementById("layerCaptureBtn").addEventListener("click", function () {
      captureCamView();
    });
    document.getElementById("logiMapBtn").addEventListener("click", function () {
      toggleLogistics();
    });
    document.getElementById("satelliteBtn").addEventListener("click", function () {
      state.showSatellite = !state.showSatellite;
      this.classList.toggle("is-on", state.showSatellite);
      this.setAttribute("aria-pressed", state.showSatellite ? "true" : "false");
      if (amapMap) setSatelliteLayer(amapMap, state.showSatellite);
    });
    document.getElementById("trafficBtn").addEventListener("click", function () {
      state.showTraffic = !state.showTraffic;
      this.classList.toggle("is-on", state.showTraffic);
      this.setAttribute("aria-pressed", state.showTraffic ? "true" : "false");
      if (amapMap) setTrafficLayer(amapMap, state.showTraffic);
    });
    document.getElementById("printCallSheetBtn").addEventListener("click", function () {
      window.print();
    });
    document.getElementById("closeCallSheetBtn").addEventListener("click", closeCallSheet);
    document.getElementById("callSheetMask").addEventListener("click", closeCallSheet);

    document.getElementById("toggle3dBtn").addEventListener("click", function () {
      state.is3d = !state.is3d;
      if (!state.is3d) state.camView = null;
      this.classList.toggle("is-on", state.is3d);
      this.setAttribute("aria-pressed", state.is3d ? "true" : "false");
      if (amapMap) {
        amapMap.setPitch(state.is3d ? AMAP_PITCH_3D : 0);
        if (!state.is3d) amapMap.setRotation(0);
        syncAmapOverlays();
        return;
      }
      document.getElementById("mapViewport").classList.toggle("is-3d", state.is3d);
    });

    document.getElementById("zoomInBtn").addEventListener("click", function () { zoomBy(1.16); });
    document.getElementById("zoomOutBtn").addEventListener("click", function () { zoomBy(0.86); });
    document.getElementById("resetViewBtn").addEventListener("click", function () {
      state.camView = null;
      centerMap(true);
      renderMapOverlay();
    });

    var shootDateInput = document.getElementById("shootDateInput");
    if (shootDateInput) {
      shootDateInput.value = state.shootDate;
      shootDateInput.addEventListener("change", function () {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(shootDateInput.value)) return;
        state.shootDate = shootDateInput.value;
        state.shootDateManual = true;
        state._sun = null;
        refreshWeather().then(function () { if (currentScriptStep().ready) return ensureMatrixThenSolve(); });
      });
    }

    document.getElementById("topTraceBtn").addEventListener("click", function () {
      setTraceOpen(!state.traceOpen);
    });
    serverReady.then(function (caps) {
      setMcpDot(!!caps && caps.mcpReachable !== false);
    });
    document.getElementById("closeTraceBtn").addEventListener("click", function () {
      setTraceOpen(false);
    });
    var closeMcpBtn = document.getElementById("closeMcpBtn");
    if (closeMcpBtn) {
      closeMcpBtn.addEventListener("click", function () {
        setMcpOpen(false);
      });
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        if (state.routePreview) {
          cancelPreview();
          return;
        }
        var sheet = document.getElementById("callSheetModal");
        if (sheet && !sheet.hidden) {
          closeCallSheet();
        } else if (!document.getElementById("settingsModal").hidden) {
          setSettingsOpen(false);
        } else if (state.mcpOpen) {
          setMcpOpen(false);
        } else if (state.traceOpen) {
          setTraceOpen(false);
        } else if (state.camView) {
          clearCamView();
        } else if (state.canvasMapPeek) {
          state.canvasMapPeek = false;
          applyLayoutChrome(true);
          renderMapOverlay();
        } else if (state.mapPickMode) {
          state.mapPickMode = false;
          applyLayoutChrome(true);
          renderPanel(false);
          renderMapOverlay();
          maybeAutoRecall();
        } else if (state.tab === "publish") {
          setTab(state.prevTab || "schedule");
        }
      }
    });

    var rainClose = document.getElementById("rainShiftClose");
    if (rainClose) rainClose.addEventListener("click", hideRainShift);
  }

  // 内置漫剧样例连上高德后，按名称检索真实 POI（写入 poiId）并用真实周边数据替换示意的四维承接；没连上就保持样例。
  function enrichComicSeed() {
    var scenes = comicWorkspace.scenes;
    amapScriptReady.then(function () {
      if (!window.AMap) return null;
      return enrichSeedScenes(scenes, comicExample.city);
    }).then(function (done) {
      if (!done || scenes !== WS.scenes) return;
      state.guideCache = {};
      if (state.tab === "assets" || state.tab === "publish") renderPanel(false);
    }).catch(function () {});
  }

  /* ------------------------------------------------------------ 「一键展示」桥接
     demo-player.js 只通过这组轻量接口驱动页面：不改业务数据、不发新增外网请求。 */
  var demoSolved = { live: false, comic: false };

  function demoResetOverlays() {
    setDockTab("view");
    if (state.mcpOpen) setMcpOpen(false);
    if (state.traceOpen) setTraceOpen(false);
    closeCallSheet();
    hideRainShift();
    if (state.isRain && state.projectMode === "live") toggleRain(true);
    if (state.showLogisticsLayer) {
      state.showLogisticsLayer = false;
      if (state.tab === "schedule") renderPanel(false);
      renderMapOverlay();
    }
  }

  function demoOpenComic() {
    if (state.projectMode !== "comic") {
      var box = document.getElementById("scriptTextarea");
      if (box) WS.project.scriptText = box.value;
      if (activateWorkspace("comic")) saveProjectMode("comic");
    }
    if (!state.scriptChosen) applyCityPreset(comicExample.id);
    syncRailModeChrome();
  }

  window.LENSPIN_WORKSPACE_BRIDGE = {
    // 直接把内置样例标记为「已选择并已解析」，零网络解锁下游栏目
    ensureReady: function (mode) {
      var next = mode === "comic" ? "comic" : "live";
      if (next !== state.projectMode) {
        var box = document.getElementById("scriptTextarea");
        if (box) WS.project.scriptText = box.value;
        if (activateWorkspace(next)) saveProjectMode(next);
      }
      if (!currentScriptStep().ready) {
        state.scriptChosen = true;
        state.resultKey = currentScriptKey();
        state.resultScript = WS.project.scriptText;
        if (!demoSolved[next]) {
          demoSolved[next] = true;
          ensureMatrixThenSolve().catch(function () {});
        }
      }
      syncRailModeChrome();
      return currentScriptStep().ready;
    },
    setTab: function (tab) { setTab(tab); },
    selectScene: function (index) {
      var list = WS.scenes || [];
      var sc = list[Math.min(Math.max(0, index | 0), list.length - 1)];
      if (sc) selectScene(sc.id);
    },
    setScrub: function (hour) {
      if (state.tab === "schedule") applyScrubHour(Math.min(TL_END, Math.max(TL_START, hour)));
    },
    setLogistics: function (on) {
      if (state.projectMode !== "live") return;
      if (!!on !== state.showLogisticsLayer) toggleLogistics();
      else if (on && state.tab !== "schedule") setTab("schedule");
    },
    setRain: function (on) {
      if (state.projectMode === "live" && state.tab === "schedule" && !!on !== state.isRain) toggleRain();
    },
    setMcpOpen: function (open) { setMcpOpen(!!open); },
    setTraceOpen: function (open) { setTraceOpen(!!open); },
    setDockTab: function (tab) { setDockTab(tab); },
    canvasFit: function () {
      if (state.tab === "assets" && document.getElementById("canvasViewport")) fitCanvas(true);
    },
    focusCanvasScene: function (index) {
      var list = WS.scenes || [];
      var sc = list[Math.min(Math.max(0, index | 0), list.length - 1)];
      if (sc && state.tab === "assets" && document.getElementById("canvasViewport")) focusCanvasNode(sc.id);
    },
    setCallSheetOpen: function (open) {
      if (open && state.tab === "publish") openCallSheet();
      else closeCallSheet();
    },
    resetOverlays: demoResetOverlays,
    showComicScript: function () { demoOpenComic(); setTab("script"); },
    // keep：已经检索过就直接进画布，否则照常走一遍检索
    recommend: function (keep) {
      demoOpenComic();
      var done = state.recall.source === "live" && currentScriptStep().ready;
      if (!(keep && done)) {
        state.demoAdopted = "";
        state.resultKey = null;
        state.recallFailKey = null;
      }
      setTab("assets");
    },
    // "risk"：换到排名最后的备选看风险；"best"：换回推荐
    compare: function (which) {
      var sc = getScene(state.activeSceneId);
      if (!sc || state.tab !== "assets") return;
      var found = dockFound(sc, WS.scenes[WS.scenes.indexOf(sc) - 1]);
      if (found.length) viewCandidate(sc, found[which === "risk" ? found.length - 1 : 0].idx);
    },
    // 演示里的"采用"只留在内存，不写进本机记录
    adopt: function () {
      var sc = getScene(state.activeSceneId);
      var cand = sc && activeCandidate(sc);
      if (!cand || state.tab !== "assets") return;
      state.demoAdopted = sc.id + "|" + candidateKey(cand);
      renderPanel(false);
      showToast("第 " + sc.no + " 场已采用「" + cand.name + "」");
    },
  };

  /* ------------------------------------------------------------ 启动 */
  // 首页两个入口带 ?mode=live|comic；优先级：显式 ?mode= > 栏目 hash 隐含的模式 > 上次使用的模式
  var requestedTab = tabFromHash();
  var queryMode = (function () {
    try {
      var value = new URLSearchParams(location.search).get("mode");
      return value === "comic" || value === "live" ? value : "";
    } catch (e) { return ""; }
  })();
  var initialMode = queryMode || (requestedTab === "assets" ? "comic" :
    requestedTab === "schedule" || requestedTab === "reference" ? "live" : loadSavedProjectMode());
  activateWorkspace(initialMode);
  if (queryMode || requestedTab === "assets" || requestedTab === "schedule" || requestedTab === "reference") saveProjectMode(initialMode);
  state.tab = "script";
  if (location.hash !== "#" + state.tab) history.replaceState({ tab: state.tab }, "", "#" + state.tab);
  // 先探测服务端（Go 后端 / 旧 Node MCP）确定 API 地址，再初始化地图
  var serverReady = probeServer();
  initBasemap();
  initControls();
  serverReady.then(function () { initAmap(); refreshSettingsStatus(); });
  enrichComicSeed();
  initSettings();
  initMapPanZoom();
  initTimelineScrub();
  applyLayoutChrome(false);
  renderAll(true);
  openMasterStore().then(function (store) {
    state.masterStore = store;
    return store.listMeta();
  }).then(function (rows) {
    state.masterRecords = rows || [];
    reattachMasters();
    if (state.tab === "assets" || state.tab === "publish") {
      renderPanel(false);
      if (state.tab === "assets") refreshComicRoads();
    }
  }).catch(function () {});
  window.addEventListener("resize", function () { centerMap(false); });
})();
