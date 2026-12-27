/* 首页右侧「选景排期工作台」渲染。
   底图为 assets/map/basemap.jpg（高德 JS API 2.0 渲染后的静态截图，页面上保留高德版权标注）；
   三段步行路线：填了高德 Web 服务 Key 才向 /amap/routes?mode=walking 查真实路线，否则是模拟数据；失败时回退为直线。 */
(function () {
  "use strict";

  var DATA = window.LENSPIN_DATA;
  var SVG_NS = "http://www.w3.org/2000/svg";

  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var f1 = function (n) { return n.toFixed(1); };

  /* 底图：高德 JS API 2.0 渲染后截成的静态图（assets/map/basemap.jpg），以 PROJ.center 为图片正中心，
     size 为 zoom 16 下的逻辑像素（1536×1536，文件为 1.5 倍像素以保证清晰度）。 */
  var PROJ = { zoom: 16, scale: 0.7, center: [121.4805, 31.2392], anchor: [428, 360], view: [872, 852] };
  var BASEMAP = { src: "assets/map/basemap.jpg", size: [1536, 1536] };
  var liveRoutes = [];

  function spotById(id) {
    for (var i = 0; i < DATA.spots.length; i++) {
      if (DATA.spots[i].id === id) return DATA.spots[i];
    }
    return DATA.spots[0];
  }

  function defaultRoutes() {
    var out = [];
    for (var i = 1; i < DATA.spots.length; i++) {
      out.push({ coords: [DATA.spots[i - 1].lnglat, DATA.spots[i].lnglat] });
    }
    return out;
  }
  liveRoutes = defaultRoutes();

  /* ------------------------------------------------------------ 投影
     与高德静态图同为 Web 墨卡托（256px 瓦片、GCJ-02 坐标），按 PROJ 的中心与缩放换算到舞台像素。 */
  function world(lng, lat) {
    var n = 256 * Math.pow(2, PROJ.zoom);
    var s = Math.sin((lat * Math.PI) / 180);
    return [
      ((lng + 180) / 360) * n,
      (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n,
    ];
  }
  var origin = world(PROJ.center[0], PROJ.center[1]);

  function project(lnglat) {
    var w = world(lnglat[0], lnglat[1]);
    return [
      PROJ.anchor[0] + (w[0] - origin[0]) * PROJ.scale,
      PROJ.anchor[1] + (w[1] - origin[1]) * PROJ.scale,
    ];
  }

  /* 把折线沿法线平移 d 像素，用于让往返重叠的路段并排显示。 */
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

  var pathD = function (pts) {
    return "M " + pts.map(function (p) { return f1(p[0]) + " " + f1(p[1]); }).join(" L ");
  };

  /* ------------------------------------------------------------ 面板各部分 */
  function renderRoutes() {
    var guides = "", casing = "", lines = "";
    liveRoutes.forEach(function (route, i) {
      var style = DATA.routeStyles[i] || { color: "#2f6af0", offset: 0 };
      var d = pathD(offsetLine(route.coords.map(project), style.offset));
      guides += '<path class="route-guide" d="' + d + '" stroke="' + style.color + '" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="2 10" opacity="0.22"/>';
      casing += '<path class="route-casing" data-leg="' + i + '" d="' + d + '" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round" opacity="0.95"/>';
      lines += '<path class="route-line" data-leg="' + i + '" d="' + d + '" stroke="' + style.color + '" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
    });
    var walker =
      '<g id="walker">' +
      '<circle id="walker-halo" cx="0" cy="0" r="14" fill="#2f6af0" opacity="0.24"/>' +
      '<circle id="walker-core" cx="0" cy="0" r="6.5" fill="#2f6af0" stroke="#fff" stroke-width="2.6"/>' +
      "</g>";
    return guides + casing + lines + walker;
  }

  function renderSun() {
    var s = DATA.sun;
    var o = project(spotById(s.spot).lnglat);
    var ray = function (deg, r) {
      var rad = (deg * Math.PI) / 180;
      return [o[0] + Math.sin(rad) * r, o[1] - Math.cos(rad) * r];
    };
    var a1 = ray(s.azimuth - s.spread, s.length);
    var a2 = ray(s.azimuth + s.spread, s.length);
    var ac = ray(s.azimuth, s.length - 10);
    var svg =
      '<defs><radialGradient id="sunfan" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(' +
      f1(o[0]) + " " + f1(o[1]) + ") scale(" + s.length + ')">' +
      '<stop offset="0" stop-color="#ffab4a" stop-opacity="0.20"/><stop offset="1" stop-color="#ffab4a" stop-opacity="0"/></radialGradient></defs>' +
      '<g id="sun-group">' +
      '<path d="M ' + f1(o[0]) + " " + f1(o[1]) + " L " + f1(a1[0]) + " " + f1(a1[1]) +
      " A " + s.length + " " + s.length + " 0 0 1 " + f1(a2[0]) + " " + f1(a2[1]) + ' Z" fill="url(#sunfan)"/>' +
      '<path d="M ' + f1(o[0]) + " " + f1(o[1]) + " L " + f1(ac[0]) + " " + f1(ac[1]) +
      '" stroke="#f08a1e" stroke-width="1.4" stroke-dasharray="5 6" opacity="0.32"/>' +
      "</g>";
    return svg;
  }

  function renderGeoLabels() {
    return DATA.geoLabels.map(function (g) {
      var p = project(g.lnglat);
      var cls = "geo geo--" + g.kind + (g.vertical ? " geo--vertical" : "");
      var rot = g.rotate ? "transform:rotate(" + g.rotate + "deg);" : "";
      return '<div class="' + cls + '" style="left:' + f1(p[0] + g.dx) + "px;top:" + f1(p[1] + g.dy) + "px;" + rot + '">' + esc(g.text) + "</div>";
    }).join("");
  }

  function renderSpots() {
    return DATA.spots.map(function (s, idx) {
      var p = project(s.lnglat);
      return (
        '<div class="spot" data-spot="' + idx + '" style="left:' + f1(p[0]) + "px;top:" + f1(p[1]) + "px;--spot-color:" + s.color + ';">' +
        '<div class="spot-photo" style="background-image:url(\'' + esc(s.photo) + '\');"></div>' +
        '<div class="spot-no" style="background:' + s.color + ';">' + s.no + "</div>" +
        '<div class="spot-label spot-label--' + s.labelAt + '"><strong>' + esc(s.name) + "</strong><em>" +
        esc(s.time) + " · " + esc(s.light) + "</em></div></div>"
      );
    }).join("");
  }

  function renderToolbar() {
    var p = DATA.project;
    return (
      '<div class="toolbar"><div class="chip"><span class="live"></span>' + esc(p.city) + " · " + esc(p.title) +
      " · <small>" + esc(p.summary) + "</small></div></div>"
    );
  }

  function renderFeatured() {
    var f = DATA.featured;
    var spot = DATA.spots.filter(function (s) { return s.id === f.spot; })[0];
    return (
      '<div class="card scene"><div class="scene-img" style="background-image:url(\'' + esc(spot.photo) + '\');">' +
      '<span class="scene-tag">' + esc(f.tag) + '</span><span class="scene-time">' + esc(f.window) + "</span></div>" +
      "<h4>" + esc(f.title) + "</h4></div>"
    );
  }

  function renderGanttCard() {
    var s = DATA.schedule;
    var legend = s.legend.map(function (l) {
      return '<span><i style="background:' + l.color + ';"></i>' + esc(l.label) + "</span>";
    }).join("");
    return (
      '<div class="card gantt"><div class="gantt-head"><strong>' + esc(s.title) + "<small>" + esc(s.subtitle) +
      '</small></strong><div class="legend">' + legend + "</div></div>" +
      '<svg id="gantt" width="792" height="118" viewBox="0 0 792 118"></svg></div>'
    );
  }

  /* ------------------------------------------------------------ 全天排期甘特图 */
  function drawGantt(svg) {
    var s = DATA.schedule;
    var W = 792, T0 = s.range[0], T1 = s.range[1];
    var hours = function (hhmm) {
      var p = hhmm.split(":");
      return +p[0] + +p[1] / 60;
    };
    var x = function (t) { return ((t - T0) / (T1 - T0)) * W; };
    var add = function (tag, attrs, text) {
      var el = document.createElementNS(SVG_NS, tag);
      Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
      if (text) el.textContent = text;
      svg.appendChild(el);
      return el;
    };
    var band = function (range, fill) {
      add("rect", { x: x(hours(range[0])), y: 0, width: x(hours(range[1])) - x(hours(range[0])), height: 92, fill: fill });
    };

    s.golden.forEach(function (r) { band(r, "#fff1e0"); });
    s.blue.forEach(function (r) { band(r, "#edf2ff"); });

    // 太阳高度曲线
    var rise = hours(s.sunrise), set = hours(s.sunset);
    var d = "M " + x(rise) + " 54";
    for (var i = 0; i <= 60; i++) {
      var t = rise + ((set - rise) * i) / 60;
      d += " L " + x(t).toFixed(1) + " " + (54 - Math.sin((Math.PI * i) / 60) * 46).toFixed(1);
    }
    add("path", { d: d + " L " + x(set) + " 54 Z", fill: "rgba(255, 196, 110, 0.18)" });
    add("path", { d: d, fill: "none", stroke: "#f2a54a", "stroke-width": 2 });
    add("line", { x1: 0, y1: 54, x2: W, y2: 54, stroke: "#e3e8ef", "stroke-width": 1 });

    s.transits.forEach(function (r) {
      add("rect", { x: x(hours(r[0])), y: 68, width: x(hours(r[1])) - x(hours(r[0])), height: 4, rx: 2, fill: "#c7cfdb" });
    });
    s.blocks.forEach(function (b) {
      var a = x(hours(b.from)), z = x(hours(b.to));
      add("rect", { x: a, y: 60, width: z - a, height: 20, rx: 6, fill: b.color });
      add("text", { x: (a + z) / 2, y: 96, "text-anchor": "middle", "font-size": 11.5, "font-weight": 700, fill: b.color }, b.label);
    });
    for (var h = Math.ceil(T0 / 2) * 2; h <= T1; h += 2) {
      add("text", { x: x(h), y: 114, "text-anchor": h === T1 ? "end" : "middle", "font-size": 10.5, fill: "#97a1ae", "font-weight": 600 },
        ("0" + h).slice(-2) + ":00");
    }
    add("text", { x: x(rise) + 4, y: 50, "font-size": 10.5, fill: "#d9711a", "font-weight": 700 }, "日出 " + s.sunrise);
    add("text", { x: x(set) - 4, y: 50, "text-anchor": "end", "font-size": 10.5, fill: "#d9711a", "font-weight": 700 }, "日落 " + s.sunset);
  }


  /* ------------------------------------------------------------ AI 漫剧预览舞台
     和真人剧同等分量：风貌相似度、承接度用工作区同一套公式现算，Prompt 节选来自 comic-space.js 的真实输出。 */
  function cosine(a, b) {
    var dot = 0, na = 0, nb = 0;
    for (var i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  }
  var pct = function (v) { return Math.round(v * 100); };

  function polar(cx, cy, deg, r) {
    var rad = (deg * Math.PI) / 180;
    return [cx + r * Math.sin(rad), cy - r * Math.cos(rad)];
  }
  function sectorPath(cx, cy, center, half, r) {
    var a = polar(cx, cy, center - half, r), b = polar(cx, cy, center + half, r);
    return "M " + f1(cx) + " " + f1(cy) + " L " + f1(a[0]) + " " + f1(a[1]) + " A " + r + " " + r + " 0 0 1 " + f1(b[0]) + " " + f1(b[1]) + " Z";
  }

  /* 穿帮检测：四个场景节点用连线串起来，跨区跳变处用红色虚线 + 红胶囊标出相似度。只保留图形和数字。 */
  function renderBreakCard(C) {
    var chain = C.chain;
    var xs = [64, 180, 316, 432], ys = [100, 64, 104, 72];
    var jump = cosine(chain[1].mix, chain[2].mix);
    var subSim = cosine(chain[1].mix, C.substitute.mix);
    var node = function (i) {
      var n = chain[i];
      var red = i === 2;
      var col = red ? "#e5484d" : "#5b4dff";
      return '<g><circle cx="' + xs[i] + '" cy="' + ys[i] + '" r="21" fill="#fff" stroke="' + col + '" stroke-width="2.6"/>' +
        '<text x="' + xs[i] + '" y="' + (ys[i] + 5.5) + '" text-anchor="middle" font-size="15" font-weight="800" fill="' + col + '">' + n.no + "</text>" +
        '<text x="' + xs[i] + '" y="' + (ys[i] + 44) + '" text-anchor="middle" font-size="13" font-weight="750" fill="#233040">' + esc(n.name) + "</text></g>";
    };
    // 红色弧线中点：用来放红色胶囊
    var ax = xs[1] + 18, ay = ys[1] - 12, bx = xs[2] - 18, by = ys[2] - 14, qx = (xs[1] + xs[2]) / 2, qy = ys[1] - 64;
    var mx = 0.25 * ax + 0.5 * qx + 0.25 * bx, my = 0.25 * ay + 0.5 * qy + 0.25 * by;
    var svg =
      '<svg viewBox="0 0 480 176" xmlns="' + SVG_NS + '">' +
      '<path d="M ' + (xs[0] + 23) + " " + ys[0] + " L " + (xs[1] - 23) + " " + ys[1] + '" stroke="#18b26b" stroke-width="4" stroke-linecap="round"/>' +
      '<path d="M ' + ax + " " + ay + " Q " + qx + " " + qy + " " + bx + " " + by +
      '" stroke="#e5484d" stroke-width="3.6" fill="none" stroke-dasharray="9 7" stroke-linecap="round"/>' +
      '<path d="M ' + (xs[2] + 23) + " " + ys[2] + " L " + (xs[3] - 23) + " " + ys[3] + '" stroke="#b8c0cc" stroke-width="3" stroke-dasharray="2 8" stroke-linecap="round"/>' +
      '<g transform="translate(' + f1(mx) + " " + f1(my - 2) + ')"><rect x="-44" y="-14" width="88" height="26" rx="13" fill="#e5484d"/>' +
      '<text x="0" y="4" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">' + pct(jump) + "%</text></g>" +
      node(0) + node(1) + node(2) + node(3) +
      "</svg>";
    return (
      '<div class="sx-card sx-chain"><div class="sx-card-head"><strong>穿帮检测</strong>' +
      '<span class="sx-pill sx-pill--ok">平替 ' + pct(subSim) + "%</span></div>" + svg + "</div>"
    );
  }

  /* 正反打光比：只保留罗盘图形（正打青色扇区、反打橙色扇区、太阳方位），文字压缩为“正 / 反”两个字。 */
  function renderLightCard(C) {
    var L = C.light, cx = 110, cy = 110, R = 92;
    var sun = polar(cx, cy, L.sun.az, R * 0.66);
    var svg =
      '<svg viewBox="0 0 220 220" xmlns="' + SVG_NS + '">' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="' + (R + 6) + '" fill="rgba(255,255,255,0.55)" stroke="rgba(255,255,255,0.9)" stroke-width="2"/>' +
      '<path d="' + sectorPath(cx, cy, L.heading, 45, R) + '" fill="rgba(14,165,168,0.45)"/>' +
      '<path d="' + sectorPath(cx, cy, (L.heading + 180) % 360, 45, R) + '" fill="rgba(255,120,60,0.40)"/>' +
      '<line x1="' + cx + '" y1="' + cy + '" x2="' + f1(polar(cx, cy, L.sun.az, R)[0]) + '" y2="' + f1(polar(cx, cy, L.sun.az, R)[1]) + '" stroke="#fff3d6" stroke-width="2" stroke-dasharray="2 6"/>' +
      '<circle cx="' + f1(sun[0]) + '" cy="' + f1(sun[1]) + '" r="13" fill="#ffd27a" opacity="0.5"/>' +
      '<circle cx="' + f1(sun[0]) + '" cy="' + f1(sun[1]) + '" r="8" fill="#ffb347"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="6" fill="#fff"/>' +
      '<text x="' + f1(polar(cx, cy, L.heading, R - 24)[0]) + '" y="' + f1(polar(cx, cy, L.heading, R - 24)[1] + 5) + '" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">正</text>' +
      '<text x="' + f1(polar(cx, cy, (L.heading + 180) % 360, R - 24)[0]) + '" y="' + f1(polar(cx, cy, (L.heading + 180) % 360, R - 24)[1] + 5) + '" text-anchor="middle" font-size="14" font-weight="800" fill="#fff">反</text>' +
      "</svg>";
    return '<div class="sx-frame sx-light"><span class="sx-tag">光比</span>' + svg + "</div>";
  }

  /* 分镜大图：只放画面 + 两个字的角标 */
  function renderFrame(frame) {
    return '<figure class="sx-frame"><img src="' + esc(frame.src) + '" alt="" draggable="false"><span class="sx-tag">' + esc(frame.tag) + "</span></figure>";
  }

  /* 主画面：建立镜头大图 + 暖光晕 + 地点名 */
  function renderHero(C) {
    var f = C.frames[0];
    return (
      '<figure class="sx-hero"><img src="' + esc(f.src) + '" alt="" draggable="false">' +
      '<i class="sx-glow"></i><i class="sx-flare"></i>' +
      '<span class="sx-tag">' + esc(f.tag) + "</span>" +
      '<figcaption class="sx-hero-cap"><b>' + esc(C.chain[0].name) + "</b><small>" + esc(C.chain[0].time) + " · 黄昏逆光</small></figcaption></figure>"
    );
  }

  /* 剧后文旅海报：漫剧画面为底，底部只留地名（画面本身是 AI 漫剧，不标“实景”） */
  function renderPosterCard(C) {
    var cap = C.capacity;
    return (
      '<figure class="sx-card sx-poster"><img src="' + esc(C.frames[1].src) + '" alt="" draggable="false">' +
      '<figcaption class="sx-poster-info"><b>' + esc(cap.place) + "</b><small>剧后打卡 · 示意</small></figcaption></figure>"
    );
  }

  function renderComicBoard() {
    var C = DATA.comic;
    return (
      '<div class="board board--comic" id="boardComic">' +
      '<div class="sx-bg" aria-hidden="true"></div>' +
      '<div class="toolbar"><div class="chip chip--comic"><span class="live"></span>' + esc(C.project.city) + " · " + esc(C.project.title) + "</div></div>" +
      '<div class="comic-stage">' + renderHero(C) +
      '<div class="sx-row">' + renderFrame(C.frames[1]) + renderFrame(C.frames[2]) + renderLightCard(C) + "</div>" +
      '<div class="sx-bottom">' + renderBreakCard(C) + renderPosterCard(C) + "</div></div></div>"
    );
  }

  function renderModeSwitch() {
    return (
      '<div class="mode-switch" role="tablist" aria-label="预览模式">' +
      '<button type="button" role="tab" data-mode-tab="live">真人剧</button>' +
      '<button type="button" role="tab" data-mode-tab="comic">AI 漫剧</button></div>'
    );
  }

  /* ------------------------------------------------------------ 组装 */
  function renderLiveLayers() {
    var board = document.getElementById("board");
    if (!board) return;
    var svg = board.querySelector(".overlay");
    if (svg) svg.innerHTML = renderSun() + renderRoutes();
    var layers = board.querySelector("#homeLiveLayers");
    if (layers) layers.innerHTML = renderGeoLabels() + renderSpots();
  }

  function renderPanel() {
    var panel = document.getElementById("panel");
    var sun = renderSun();
    panel.innerHTML =
      '<div class="board board--live" id="board">' +
      '<div class="home-amap" id="homeAmap"><img class="home-map-img" id="homeMapImg" alt="" draggable="false"></div>' +
      '<div class="home-map-hint" id="homeMapHint" hidden></div>' +
      '<div class="home-map-attr">高德地图 · © 2026 AutoNavi · GS(2025)5996号</div>' +
      '<svg class="overlay" viewBox="0 0 ' + PROJ.view[0] + " " + PROJ.view[1] + '" xmlns="' + SVG_NS + '">' +
      sun + renderRoutes() + "</svg>" +
      '<div id="homeLiveLayers">' + renderGeoLabels() + renderSpots() + "</div>" +
      renderToolbar() +
      "</div>" + renderComicBoard() + renderModeSwitch();
  }

  /* 舞台铺满视口：右侧工作台按可用高度等比缩放并决定右栏宽度，
     左侧文案占满剩余宽度、在栏内垂直居中。 */
  var BOARD_W = 872;
  var BOARD_H = 852;
  var BOARD_MAX_SHARE = 0.6;
  var HERO_W = 600;
  var HERO_MAX_W = 680;
  var HERO_MAX_SCALE = 1.15;
  var HERO_FILL_H = 0.92;

  /* 与 home.css 中单列布局的断点保持一致 */
  var MOBILE = window.matchMedia("(max-width: 900px)");
  var MOBILE_BOARD_MAX_W = 720;
  var MOBILE_VIEW_H = 740;

  function scaleBoards(ps) {
    Array.prototype.forEach.call(document.querySelectorAll(".board"), function (el) { el.style.transform = "scale(" + ps + ")"; });
    var sw = document.querySelector(".mode-switch");
    if (sw) sw.style.transform = "scale(" + ps + ")";
  }

  function fitMobile(stage, panel, board) {
    var hero = document.querySelector(".hero");
    stage.style.gridTemplateColumns = "";
    hero.style.width = "";
    hero.style.transform = "";
    var pw = Math.min(stage.clientWidth, MOBILE_BOARD_MAX_W);
    var ps = pw / BOARD_W;
    panel.style.width = pw + "px";
    panel.style.height = MOBILE_VIEW_H * ps + "px";
    if (board) scaleBoards(ps);
  }

  function fit() {
    var stage = document.getElementById("stage");
    var panel = document.getElementById("panel");
    var board = document.getElementById("board");
    if (MOBILE.matches) {
      fitMobile(stage, panel, board);
      return;
    }
    var cs = getComputedStyle(stage);
    var innerW = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var slot = document.querySelector(".panel-slot");
    var ps = Math.min((innerW * BOARD_MAX_SHARE) / BOARD_W, slot.clientHeight / BOARD_H);
    if (!(ps > 0)) ps = 1;
    var pw = BOARD_W * ps;
    stage.style.gridTemplateColumns = "minmax(0, 1fr) " + pw + "px";
    panel.style.width = pw + "px";
    panel.style.height = (BOARD_H * ps) + "px";
    if (board) scaleBoards(ps);

    var heroSlot = document.querySelector(".hero-slot");
    var hero = document.querySelector(".hero");
    hero.style.width = HERO_W + "px";
    var hs = Math.min(
      HERO_MAX_SCALE,
      heroSlot.clientWidth / HERO_W,
      (heroSlot.clientHeight * HERO_FILL_H) / hero.offsetHeight
    );
    if (!(hs > 0)) hs = 1;
    hero.style.width = Math.min(HERO_MAX_W, heroSlot.clientWidth / hs) + "px";
    hero.style.transform = "translateY(-50%) scale(" + hs + ")";
  }

  /* ------------------------------------------------------------ 动态行走与同步时钟 */
  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  var journey = {
    started: false,
    reduced: false,
    lines: [],
    casings: [],
    spots: [],
    sunGroup: null,
    walker: null,
    walkerHalo: null,
    walkerCore: null,
    legLens: [],
    legColors: [],
    sunSpotIdx: 2,
    startTs: null,
    pauseTs: null,
  };

  function refreshJourneyDom() {
    journey.lines = Array.prototype.slice.call(document.querySelectorAll(".route-line"));
    journey.casings = Array.prototype.slice.call(document.querySelectorAll(".route-casing"));
    journey.spots = Array.prototype.slice.call(document.querySelectorAll(".spot"));
    journey.sunGroup = document.getElementById("sun-group");
    journey.walker = document.getElementById("walker");
    journey.walkerHalo = document.getElementById("walker-halo");
    journey.walkerCore = document.getElementById("walker-core");
    journey.legLens = journey.lines.map(function (el) { return el.getTotalLength(); });
    journey.legColors = liveRoutes.map(function (_, i) {
      return (DATA.routeStyles[i] && DATA.routeStyles[i].color) || "#2f6af0";
    });
    journey.sunSpotIdx = 2;
    DATA.spots.forEach(function (s, i) {
      if (s.id === DATA.sun.spot) journey.sunSpotIdx = i;
    });
    if (journey.reduced) {
      for (var i = 0; i < journey.lines.length; i++) setJourneyLegProgress(i, 1);
      setJourneySpotState(journey.spots.length, -1);
      if (journey.sunGroup) journey.sunGroup.classList.add("is-on");
    }
  }

  function setJourneyLegProgress(i, p) {
    var len = journey.legLens[i];
    if (!Number.isFinite(len)) return;
    var visible = p > 0.002;
    var offset = len * (1 - p);
    [journey.casings[i], journey.lines[i]].forEach(function (el) {
      if (!el) return;
      el.style.strokeDasharray = len;
      el.style.strokeDashoffset = offset;
      el.style.visibility = visible ? "visible" : "hidden";
    });
  }

  function setJourneySpotState(visitedCount, activeIdx) {
    journey.spots.forEach(function (el, i) {
      el.classList.toggle("is-visited", i < visitedCount);
      el.classList.toggle("is-active", i === activeIdx);
    });
  }

  function setJourneyWalker(legIdx, p) {
    var line = journey.lines[legIdx];
    var len = journey.legLens[legIdx];
    if (!line || !Number.isFinite(len) || !journey.walker) return;
    var pt = line.getPointAtLength(len * p);
    var color = journey.legColors[legIdx] || "#2f6af0";
    journey.walker.setAttribute("transform", "translate(" + f1(pt.x) + " " + f1(pt.y) + ")");
    if (journey.walkerHalo) journey.walkerHalo.setAttribute("fill", color);
    if (journey.walkerCore) journey.walkerCore.setAttribute("fill", color);
    journey.walker.classList.add("is-on");
  }

  function startJourney() {
    refreshJourneyDom();
    if (journey.started) return;
    if (!journey.lines.length || !journey.spots.length) return;
    journey.started = true;

    // 减少动画偏好：直接展示完整静态路线
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      journey.reduced = true;
      refreshJourneyDom();
      return;
    }

    // 时间轴：停站 → 行走 → 停站 … → 全览停顿 → 轻柔重置
    var steps = [
      { kind: "dwell",  spot: 0, dur: 950 },
      { kind: "travel", leg: 0,  dur: 2000 },
      { kind: "dwell",  spot: 1, dur: 900 },
      { kind: "travel", leg: 1,  dur: 2300 },
      { kind: "dwell",  spot: 2, dur: 1100 },
      { kind: "travel", leg: 2,  dur: 2500 },
      { kind: "dwell",  spot: 3, dur: 2200 },
      { kind: "reset",           dur: 450 },
    ];
    var totalDur = 0;
    steps.forEach(function (st) {
      st.start = totalDur;
      totalDur += st.dur;
      st.end = totalDur;
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        journey.pauseTs = performance.now();
      } else if (journey.pauseTs !== null && journey.startTs !== null) {
        journey.startTs += performance.now() - journey.pauseTs;
        journey.pauseTs = null;
      }
    });

    function renderAt(elapsed) {
      if (!journey.lines.length || !journey.spots.length) return;
      var t = elapsed % totalDur;
      var cur = steps[steps.length - 1];
      for (var k = 0; k < steps.length; k++) {
        if (t >= steps[k].start && t < steps[k].end) {
          cur = steps[k];
          break;
        }
      }
      var raw = Math.max(0, Math.min(1, (t - cur.start) / cur.dur));

      if (cur.kind === "dwell") {
        for (var i = 0; i < journey.lines.length; i++) setJourneyLegProgress(i, i < cur.spot ? 1 : 0);
        setJourneySpotState(cur.spot + 1, cur.spot);
        if (journey.walker) journey.walker.classList.remove("is-on");
        if (journey.sunGroup) journey.sunGroup.classList.toggle("is-on", cur.spot >= journey.sunSpotIdx);
      } else if (cur.kind === "travel") {
        var p = easeInOut(raw);
        for (var j = 0; j < journey.lines.length; j++) {
          setJourneyLegProgress(j, j < cur.leg ? 1 : j === cur.leg ? p : 0);
        }
        setJourneySpotState(cur.leg + 1, -1);
        setJourneyWalker(cur.leg, p);
        if (journey.sunGroup) journey.sunGroup.classList.toggle("is-on", cur.leg >= journey.sunSpotIdx);
      } else {
        for (var r = 0; r < journey.lines.length; r++) setJourneyLegProgress(r, 0);
        setJourneySpotState(0, -1);
        if (journey.walker) journey.walker.classList.remove("is-on");
        if (journey.sunGroup) journey.sunGroup.classList.remove("is-on");
      }
    }

    function tick(now) {
      if (journey.startTs === null) journey.startTs = now;
      if (!document.hidden) renderAt(now - journey.startTs);
      requestAnimationFrame(tick);
    }

    renderAt(0);
    requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 真人剧 / AI 漫剧 双模预览
     两个入口等权：右侧舞台可切换，左侧 CTA 悬停也会同步预览；没人操作时缓慢轮播。 */
  var MODE_KEY = "lenspin_project_mode_v1";
  var mode = "live";
  var touched = false;

  function setMode(next, fromUser) {
    mode = next === "comic" ? "comic" : "live";
    if (fromUser) touched = true;
    document.body.setAttribute("data-mode", mode);
    Array.prototype.forEach.call(document.querySelectorAll("[data-mode-tab]"), function (btn) {
      var on = btn.getAttribute("data-mode-tab") === mode;
      btn.classList.toggle("is-on", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    Array.prototype.forEach.call(document.querySelectorAll("[data-feature-mode]"), function (el) {
      el.hidden = el.getAttribute("data-feature-mode") !== mode;
    });
    // 唯一的「进入体验」按钮：跳转到当前预览的模式
    var enter = document.getElementById("enterCta");
    if (enter) {
      enter.href = "workspace.html?mode=" + mode + "#script";
      enter.classList.toggle("is-comic", mode === "comic");
    }
  }

  function initialMode() {
    var q = /[?&]mode=(live|comic)\b/.exec(location.search);
    if (q) return { mode: q[1], fixed: true };
    try {
      var saved = localStorage.getItem(MODE_KEY);
      if (saved === "comic" || saved === "live") return { mode: saved, fixed: false };
    } catch (e) { /* 隐私模式读不到就用默认 */ }
    return { mode: "live", fixed: false };
  }

  function bindModeSwitch(fixed) {
    Array.prototype.forEach.call(document.querySelectorAll("[data-mode-tab]"), function (btn) {
      btn.addEventListener("click", function () { setMode(btn.getAttribute("data-mode-tab"), true); });
    });
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (fixed || reduce) return;
    setInterval(function () {
      if (touched || document.hidden) return;
      setMode(mode === "live" ? "comic" : "live", false);
    }, 11000);
  }

  /* ------------------------------------------------------------ 底图与官方步行路径
     底图是本地静态文件（不依赖网络请求或 Key）；路线请求 /amap/routes?mode=walking。 */
  function setHomeHint(text) {
    var el = document.getElementById("homeMapHint");
    if (!el) return;
    el.textContent = text || "";
    el.hidden = !text;
  }

  /* 底图中心就是地图中心点，所以图片中心落在 PROJ.anchor 上。 */
  function basemapRect() {
    var w = BASEMAP.size[0] * PROJ.scale;
    var h = BASEMAP.size[1] * PROJ.scale;
    return { left: PROJ.anchor[0] - w / 2, top: PROJ.anchor[1] - h / 2, width: w, height: h };
  }

  function webKeyHeaders() {
    var headers = { "Content-Type": "application/json" };
    try {
      var key = String(localStorage.getItem("lenspin.amapWebKey") || "").trim();
      if (key) headers["X-Amap-Web-Key"] = key;
    } catch (err) {}
    return headers;
  }

  function fetchOfficialRoutes(base) {
    var pairs = [];
    for (var i = 1; i < DATA.spots.length; i++) {
      pairs.push({
        id: String(i - 1),
        from: { lng: DATA.spots[i - 1].lnglat[0], lat: DATA.spots[i - 1].lnglat[1] },
        to: { lng: DATA.spots[i].lnglat[0], lat: DATA.spots[i].lnglat[1] },
      });
    }
    return fetch(base + "/amap/routes", {
      method: "POST",
      headers: webKeyHeaders(),
      body: JSON.stringify({ mode: "walking", pairs: pairs }),
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (data) {
      if (!data || !Array.isArray(data.routes)) return;
      var updated = false;
      data.routes.forEach(function (row, idx) {
        if (row && Array.isArray(row.polyline) && row.polyline.length >= 2) {
          liveRoutes[idx] = { coords: row.polyline };
          updated = true;
        }
      });
      if (updated) {
        renderLiveLayers();
        refreshJourneyDom();
        var attr = document.querySelector(".home-map-attr");
        if (attr && data.simulated && attr.textContent.indexOf("模拟") < 0) attr.textContent += " · 步行路线为模拟数据";
      }
    }).catch(function () {});
  }

  function initHomeMap() {
    var base = location.protocol === "file:" ? "http://127.0.0.1:8787" : "";
    var img = document.getElementById("homeMapImg");
    if (img) {
      var r = basemapRect();
      img.style.left = r.left + "px";
      img.style.top = r.top + "px";
      img.style.width = r.width + "px";
      img.style.height = r.height + "px";
      img.onload = function () {
        img.classList.add("is-loaded");
        setHomeHint("");
      };
      img.onerror = function () {
        // 底图文件缺失时保留渐变底色和矢量路线
        setHomeHint("底图文件 assets/map/basemap.jpg 未找到 · 当前为矢量预览");
      };
      img.src = BASEMAP.src;
    }
    fetchOfficialRoutes(base);
  }

  renderPanel();
  var start = initialMode();
  setMode(start.mode, start.fixed);
  bindModeSwitch(start.fixed);
  fit();
  startJourney();
  initHomeMap();
  window.addEventListener("resize", fit);
  // 「一键展示」用：切换双模预览，并停掉自动轮播，避免与演示抢画面
  window.LENSPIN_HOME_BRIDGE = { setMode: function (next) { setMode(next, true); } };
})();
