// 文旅剧后宣发闭环：全剧巡礼载荷、1080×1920 总览长图、离线自包含 H5 巡礼页、小红书/公众号宣发文案。

function escHtml(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
  });
}

function safeHref(raw) {
  const s = String(raw || "").trim();
  return /^(https?:\/\/|amapuri:\/\/)/i.test(s) ? s : "";
}

function safeImg(raw) {
  const s = String(raw || "").trim();
  return /^(https:\/\/|data:image\/)/i.test(s) ? s : "";
}

function gradeFromScore(score) {
  if (!Number.isFinite(score) || score <= 0) return "";
  if (score >= 80) return "A+";
  if (score >= 65) return "A";
  if (score >= 50) return "B+";
  if (score >= 35) return "B";
  return "C";
}

function parseRating(raw) {
  const n = Number(String(raw || "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// 汇总整部剧的巡礼路线、承接度总评、高分顺路吃住与扫码目标
export function buildTourPayload(spec) {
  const src = spec || {};
  const stops = (src.stops || []).map(function (st) {
    const shops = (st.shops || []).slice().sort(function (a, b) {
      return parseRating(b.rating) - parseRating(a.rating) || (a.meters || 9999) - (b.meters || 9999);
    });
    return {
      sceneNo: Number(st.sceneNo) || 0,
      name: String(st.name || ""),
      beat: String(st.beat || ""),
      lightLine: String(st.lightLine || ""),
      standLine: String(st.standLine || ""),
      capacityGrade: String(st.capacityGrade || ""),
      capacityScore: Number(st.capacityScore) || 0,
      capacityAdvice: Array.isArray(st.capacityAdvice) ? st.capacityAdvice.slice(0, 2) : [],
      imageUrl: safeImg(st.imageUrl),
      navUrl: safeHref(st.navUrl),
      navLabel: String(st.navLabel || "高德步行导航"),
      shops: shops.slice(0, 3).map(function (sh) {
        return {
          name: String(sh.name || ""),
          category: String(sh.category || ""),
          rating: String(sh.rating || ""),
          meters: Number(sh.meters) || 0,
          navUrl: safeHref(sh.navUrl),
        };
      }),
    };
  });
  const scores = stops.map(function (st) { return st.capacityScore; }).filter(function (n) { return n > 0; });
  const overallScore = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : 0;
  const overallGrade = overallScore ? gradeFromScore(overallScore) : (stops[0] && stops[0].capacityGrade || "");

  const seenShop = new Set();
  const allShops = [];
  stops.forEach(function (st) {
    st.shops.forEach(function (sh) {
      const key = sh.name + "|" + sh.category;
      if (!sh.name || seenShop.has(key)) return;
      seenShop.add(key);
      allShops.push(sh);
    });
  });
  allShops.sort(function (a, b) {
    return parseRating(b.rating) - parseRating(a.rating) || (a.meters || 9999) - (b.meters || 9999);
  });

  return {
    title: String(src.title || "未命名剧集"),
    city: String(src.city || ""),
    totalKm: Number(src.totalKm) || 0,
    totalWalkMins: Math.round(Number(src.totalWalkMins) || 0),
    routedLegs: Number(src.routedLegs) || 0,
    totalLegs: Number(src.totalLegs) || 0,
    overallGrade: overallGrade,
    overallScore: overallScore,
    foodCount: Number(src.foodCount) || allShops.filter(function (s) { return /餐/.test(s.category); }).length,
    stayCount: Number(src.stayCount) || allShops.filter(function (s) { return /酒|住/.test(s.category); }).length,
    personalMapLink: safeHref(src.personalMapLink),
    tourPageUrl: safeHref(src.tourPageUrl),
    stops: stops,
    topShops: allShops.slice(0, 6),
  };
}

// 总览长图主二维码优先级：高德专属地图 > 轻量巡礼卡片页 /t/{id} > 首站高德步行导航
export function pickOverviewQr(payload) {
  const p = payload || {};
  if (safeHref(p.personalMapLink)) {
    return { url: p.personalMapLink, kind: "personal-map", label: "扫码打开高德专属地图", sub: "一键收藏全剧路线与顺路吃住" };
  }
  if (safeHref(p.tourPageUrl)) {
    return { url: p.tourPageUrl, kind: "tour-page", label: "扫码打开漫剧巡礼卡片页", sub: "查看全剧分场打卡点与步行导航" };
  }
  const firstNav = p.stops && p.stops[0] && safeHref(p.stops[0].navUrl);
  if (firstNav) {
    return { url: firstNav, kind: "first-stop", label: "扫码高德步行导航到第一站", sub: "生成专属地图或巡礼页后自动升级为整图码" };
  }
  return { url: "", kind: "none", label: "暂无可扫码链接", sub: "" };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapLines(ctx, text, maxWidth, maxLines) {
  const chars = Array.from(String(text || ""));
  const lines = [];
  let line = "";
  for (const ch of chars) {
    if (ctx.measureText(line + ch).width > maxWidth && line) {
      lines.push(line);
      line = ch;
      if (lines.length === maxLines) break;
    } else {
      line += ch;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (chars.length && lines.length === maxLines && lines.join("").length < chars.length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/.$/, "…");
  }
  return lines;
}

// 1080×1920 竖版小红书/公众号总览长图：全剧路线总步程 + 分场清单 + 沿途高分吃住 + 整体承接度 + 主二维码
export function drawTourOverviewPoster(ctx, payload, qrImg) {
  const W = 1080;
  const H = 1920;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#151136");
  bg.addColorStop(0.5, "#1f1847");
  bg.addColorStop(1, "#12102a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 顶部角标与标题
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(15,157,138,0.24)";
  roundRect(ctx, 56, 56, 360, 52, 26);
  ctx.fill();
  ctx.fillStyle = "#7ef0dc";
  ctx.font = "700 26px sans-serif";
  ctx.fillText("跟着漫剧去旅行 · " + (payload.city || "城市巡礼"), 80, 91);

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 66px sans-serif";
  ctx.fillText("《" + String(payload.title || "").slice(0, 11) + "》", 56, 194);
  ctx.fillStyle = "#cfc9f5";
  ctx.font = "500 30px sans-serif";
  ctx.fillText("真实取景地巡礼路线 · 剧后承接与顺路吃住总览", 56, 248);

  // 核心数据条（3 格）
  const stats = [
    [payload.stops.length + " 个取景地", "全程 " + payload.totalKm.toFixed(1) + " km" + (payload.totalWalkMins ? " · 步行 " + payload.totalWalkMins + " 分" : "")],
    ["剧后承接 " + (payload.overallGrade || "—"), payload.overallScore ? "四维综合 " + payload.overallScore + " / 100" : "餐饮/住宿/公交/公厕"],
    [payload.foodCount + " 餐 · " + payload.stayCount + " 住", "沿途 300m 顺路配套"],
  ];
  stats.forEach(function (item, idx) {
    const x = 56 + idx * 330;
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    roundRect(ctx, x, 286, 308, 120, 18);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 32px sans-serif";
    ctx.fillText(item[0], x + 22, 340);
    ctx.fillStyle = "#b9b2e6";
    ctx.font = "400 22px sans-serif";
    ctx.fillText(item[1].slice(0, 18), x + 22, 382);
  });

  // 按剧情顺序分场卡片（最多 5 站）
  ctx.fillStyle = "#c4b5fd";
  ctx.font = "700 28px sans-serif";
  ctx.fillText("按剧情顺序打卡", 56, 468);

  let y = 494;
  const shown = (payload.stops || []).slice(0, 5);
  const cardH = shown.length <= 4 ? 196 : 162;
  shown.forEach(function (st) {
    ctx.fillStyle = "rgba(255,255,255,0.07)";
    roundRect(ctx, 56, y, W - 112, cardH - 14, 18);
    ctx.fill();

    // 序号圆点
    ctx.fillStyle = "#5b4dff";
    ctx.beginPath();
    ctx.arc(98, y + 46, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(st.sceneNo || ""), 98, y + 54);
    ctx.textAlign = "left";

    // 地名 + 承接徽标
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 34px sans-serif";
    ctx.fillText(String(st.name || "").slice(0, 14), 138, y + 56);
    if (st.capacityGrade) {
      const capText = "承接 " + st.capacityGrade + (st.capacityScore ? " · " + st.capacityScore : "");
      ctx.font = "600 22px sans-serif";
      const cw = ctx.measureText(capText).width + 28;
      ctx.fillStyle = "rgba(240,138,60,0.22)";
      roundRect(ctx, W - 76 - cw, y + 26, cw, 38, 19);
      ctx.fill();
      ctx.fillStyle = "#ffd2a6";
      ctx.fillText(capText, W - 76 - cw + 14, y + 53);
    }

    // 剧情 + 光线 / 导流贴士
    ctx.fillStyle = "#e6e2ff";
    ctx.font = "400 24px sans-serif";
    const beatLine = wrapLines(ctx, st.beat || st.standLine || "", W - 210, 1)[0] || "";
    ctx.fillText(beatLine, 138, y + 98);

    ctx.fillStyle = "#93f0df";
    ctx.font = "400 22px sans-serif";
    const tip = (st.capacityAdvice && st.capacityAdvice[0]) || st.lightLine || "";
    if (tip) ctx.fillText(wrapLines(ctx, tip, W - 210, 1)[0] || "", 138, y + 136);

    y += cardH;
  });

  // 沿途顺路高分餐饮与住宿
  const shops = (payload.topShops || []).slice(0, 4);
  if (shops.length && y < 1460) {
    ctx.fillStyle = "#f08a3c";
    ctx.font = "700 28px sans-serif";
    ctx.fillText("沿途顺路高分餐饮与住宿", 56, y + 28);
    y += 50;
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    roundRect(ctx, 56, y, W - 112, 34 + shops.length * 42, 16);
    ctx.fill();
    ctx.font = "500 25px sans-serif";
    shops.forEach(function (sh, i) {
      ctx.fillStyle = "#f5f3ff";
      const line = sh.name + " · " + sh.category + (sh.rating ? " ★" + sh.rating : "") + (sh.meters ? " · " + sh.meters + "m" : "");
      ctx.fillText(line.slice(0, 34), 80, y + 44 + i * 42);
    });
  }

  // 底部主二维码栏
  const qr = pickOverviewQr(payload);
  const footY = 1580;
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  roundRect(ctx, 56, footY, W - 112, 260, 22);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  roundRect(ctx, W - 82 - 214, footY + 23, 214, 214, 16);
  ctx.fill();
  if (qrImg) ctx.drawImage(qrImg, W - 82 - 214 + 12, footY + 35, 190, 190);

  ctx.fillStyle = "#7ef0dc";
  ctx.font = "700 24px sans-serif";
  ctx.fillText(qr.kind === "personal-map" ? "高德专属地图" : qr.kind === "tour-page" ? "文旅巡礼卡片页" : "高德步行导航", 86, footY + 72);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 38px sans-serif";
  ctx.fillText(qr.label.slice(0, 16), 86, footY + 132);
  ctx.fillStyle = "#cfc9f5";
  ctx.font = "400 25px sans-serif";
  wrapLines(ctx, qr.sub || "用高德扫码，按剧情顺序走完取景地", 620, 2).forEach(function (line, i) {
    ctx.fillText(line, 86, footY + 182 + i * 36);
  });

  ctx.fillStyle = "rgba(255,255,255,0.48)";
  ctx.font = "20px sans-serif";
  ctx.fillText("高德 POI 与太阳几何推算 · 寻镜 LensPin · 文旅宣发物料", 56, H - 34);
}

// 离线自包含 H5 巡礼卡片页（可直接放进宣发 ZIP 或挂静态空间打开）
export function renderOfflineTourHtml(payload) {
  const p = payload || { title: "", city: "", stops: [], topShops: [] };
  const stopCards = (p.stops || []).map(function (st) {
    const shops = (st.shops || []).map(function (sh) {
      return '<div class="shop-row"><span>' + escHtml(sh.name) + " · " + escHtml(sh.category) +
        (sh.rating ? " ★" + escHtml(sh.rating) : "") + (sh.meters ? " · " + sh.meters + "m" : "") +
        "</span>" + (sh.navUrl ? '<a href="' + escHtml(sh.navUrl) + '" target="_blank" rel="noopener">导航</a>' : "") + "</div>";
    }).join("");
    return '<article class="card"><div class="card-head"><h2>第 ' + escHtml(st.sceneNo) + " 场 · " + escHtml(st.name) + "</h2>" +
      (st.capacityGrade ? '<span class="badge">承接 ' + escHtml(st.capacityGrade) + (st.capacityScore ? " · " + escHtml(st.capacityScore) : "") + "</span>" : "") +
      "</div>" +
      (st.beat ? '<p class="beat">' + escHtml(st.beat) + "</p>" : "") +
      (st.lightLine ? '<p class="meta">推荐光线：' + escHtml(st.lightLine) + "</p>" : "") +
      (st.standLine ? '<p class="meta">打卡提示：' + escHtml(st.standLine) + "</p>" : "") +
      (st.capacityAdvice || []).map(function (t) { return '<p class="tip">文旅贴士：' + escHtml(t) + "</p>"; }).join("") +
      (shops ? '<div class="shops">' + shops + "</div>" : "") +
      (st.navUrl ? '<a class="nav-btn" href="' + escHtml(st.navUrl) + '" target="_blank" rel="noopener">' + escHtml(st.navLabel || "高德步行导航") + "</a>" : "") +
      "</article>";
  }).join("");

  const topShopsHtml = (p.topShops || []).length
    ? '<div class="sec-title">沿途顺路高分餐饮与住宿</div><section class="card">' +
      p.topShops.map(function (sh) {
        return '<div class="shop-row"><span>' + escHtml(sh.name) + " · " + escHtml(sh.category) +
          (sh.rating ? " ★" + escHtml(sh.rating) : "") + (sh.meters ? " · " + sh.meters + "m" : "") +
          "</span>" + (sh.navUrl ? '<a href="' + escHtml(sh.navUrl) + '" target="_blank" rel="noopener">去这里</a>' : "") + "</div>";
      }).join("") + "</section>"
    : "";

  return '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>' +
    "<title>《" + escHtml(p.title) + "》" + escHtml(p.city) + "巡礼打卡地图 · 寻镜</title>" +
    "<style>*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC',sans-serif;background:#120f2c;color:#f5f3ff;line-height:1.55}" +
    ".wrap{max-width:540px;margin:0 auto;padding:18px 16px 40px}.hero{background:linear-gradient(150deg,#2a1f5d,#1b153c);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:18px;margin-bottom:14px}" +
    ".kicker{display:inline-block;padding:3px 10px;border-radius:99px;background:rgba(15,157,138,.22);color:#7ef0dc;font-size:12px;font-weight:600}h1{margin:10px 0 6px;font-size:24px}" +
    ".stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}.stat{background:rgba(255,255,255,.07);border-radius:12px;padding:10px 8px;text-align:center}" +
    ".stat strong{display:block;font-size:16px;color:#fff}.stat span{font-size:11px;color:#c9c3f0}.cta{display:block;text-align:center;margin-top:14px;padding:12px;border-radius:12px;background:#0f9d8a;color:#fff;font-weight:700;text-decoration:none}" +
    ".sec-title{margin:18px 0 8px;font-size:14px;color:#c4b5fd;font-weight:700}.card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:14px;margin-bottom:12px}" +
    ".card-head{display:flex;align-items:center;justify-content:space-between;gap:8px}.card-head h2{margin:0;font-size:17px}.badge{padding:2px 8px;border-radius:99px;background:rgba(240,138,60,.22);color:#ffd2a6;font-size:12px;font-weight:600}" +
    ".beat{margin:6px 0 8px;font-size:13.5px;color:#e4e0ff}.meta{font-size:12px;color:#b8b2df;margin:2px 0}.tip{font-size:12px;color:#93f0df;margin:6px 0 0}" +
    ".shops{margin-top:8px;padding-top:8px;border-top:1px dashed rgba(255,255,255,.12);font-size:12.5px}.shop-row{display:flex;justify-content:space-between;gap:8px;margin:4px 0;color:#e9e5ff}" +
    ".shop-row a{color:#7ef0dc;text-decoration:none}.nav-btn{display:inline-block;margin-top:10px;padding:8px 14px;border-radius:10px;background:#5b4dff;color:#fff;font-size:13px;font-weight:600;text-decoration:none}" +
    ".foot{margin-top:20px;text-align:center;font-size:11.5px;color:#8f88b8}</style></head><body><main class=\"wrap\">" +
    '<section class="hero"><span class="kicker">跟着漫剧去旅行 · ' + escHtml(p.city) + "</span><h1>《" + escHtml(p.title) + "》真实取景巡礼</h1>" +
    '<div class="stats"><div class="stat"><strong>' + (p.stops || []).length + " 站</strong><span>" + (Number(p.totalKm) || 0).toFixed(1) + " km" +
    (p.totalWalkMins ? " · 步行 " + p.totalWalkMins + " 分" : "") + "</span></div>" +
    '<div class="stat"><strong>' + escHtml(p.overallGrade || "—") + "</strong><span>剧后承接" + (p.overallScore ? " " + p.overallScore + "/100" : "") + "</span></div>" +
    '<div class="stat"><strong>' + (p.foodCount || 0) + " 吃 · " + (p.stayCount || 0) + " 住</strong><span>沿途顺路配套</span></div></div>" +
    (p.personalMapLink ? '<a class="cta" href="' + escHtml(p.personalMapLink) + '" target="_blank" rel="noopener">打开高德专属地图 · 一键收藏全路线</a>' : "") +
    '</section><div class="sec-title">按剧情顺序打卡</div>' + stopCards + topShopsHtml +
    '<p class="foot">高德 POI 与太阳几何推算 · 寻镜 LensPin · 现场以实际为准</p></main></body></html>';
}

// 小红书与公众号可直接发布的宣发文案
export function buildPromoCopy(payload) {
  const p = payload || { title: "", city: "", stops: [], topShops: [] };
  const routeNames = (p.stops || []).map(function (st) { return st.name; }).join(" → ");
  const stopLines = (p.stops || []).map(function (st) {
    return "- 第" + st.sceneNo + "站【" + st.name + "】" + (st.capacityGrade ? "（承接 " + st.capacityGrade + "）" : "") +
      "：" + (st.beat || st.standLine || "剧中同款取景地") + (st.lightLine ? "｜推荐光线：" + st.lightLine : "");
  }).join("\n");
  const shopLines = (p.topShops || []).slice(0, 4).map(function (sh) {
    return "- " + sh.name + "（" + sh.category + (sh.rating ? " ★" + sh.rating : "") + (sh.meters ? "，距取景地约 " + sh.meters + "m" : "") + "）";
  }).join("\n");
  const qr = pickOverviewQr(p);

  const xiaohongshu = [
    "# 标题备选",
    "1. 跟着《" + p.title + "》逛" + p.city + "！全程 " + (Number(p.totalKm) || 0).toFixed(1) + "km 真实取景地打卡路线",
    "2. 漫剧里的画面真的存在！" + p.city + " " + (p.stops || []).length + " 个同款机位 + 顺路高分美食",
    "",
    "# 正文",
    "看完《" + p.title + "》想去现场走一遍？把剧里 " + (p.stops || []).length + " 个真实高德坐标串成了一条不绕路的步行线：",
    routeNames,
    "全程约 " + (Number(p.totalKm) || 0).toFixed(1) + " km" + (p.totalWalkMins ? "（高德步行约 " + p.totalWalkMins + " 分钟）" : "") +
      "，整体剧后承接评级 " + (p.overallGrade || "—") + "。",
    "",
    "按剧情顺序这样走：",
    stopLines,
    "",
    shopLines ? "沿途顺路吃住推荐：\n" + shopLines + "\n" : "",
    qr.url ? "高德路线入口（" + qr.label + "）：" + qr.url : "图末扫码直接唤起高德步行导航。",
    "",
    "#跟着微短剧去旅行 #" + p.city + "Citywalk #" + p.title + " #圣地巡礼 #高德地图",
  ].join("\n");

  const wechat = [
    "# 《" + p.title + "》× " + p.city + "文旅巡礼官方指南（公众号推文草稿）",
    "",
    "## 一、路线总览",
    "- 收录取景地：" + (p.stops || []).length + " 处（" + routeNames + "）",
    "- 全程步行：" + (Number(p.totalKm) || 0).toFixed(1) + " km" + (p.totalWalkMins ? "，预计 " + p.totalWalkMins + " 分钟" : ""),
    "- 四维剧后承接总评：" + (p.overallGrade || "—") + (p.overallScore ? "（" + p.overallScore + "/100）" : ""),
    "- 沿途 300m 配套：餐饮 " + (p.foodCount || 0) + " 家、住宿 " + (p.stayCount || 0) + " 家",
    "",
    "## 二、分场打卡与承接贴士",
    stopLines,
    "",
    "## 三、沿途高分餐饮与住宿推荐",
    shopLines || "- 详见高德专属地图内沿途商户标注",
    "",
    "## 四、扫码直达",
    qr.url ? "- " + qr.label + "：" + qr.url : "- 请配图《00-全剧路线总览长图.png》引导读者扫码导航",
  ].join("\n");

  return { xiaohongshu: xiaohongshu, wechat: wechat };
}
