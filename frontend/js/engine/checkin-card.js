/* 从当前定稿生成打卡图卡。二维码指向确认过的机位；单点步行导航不叫专属地图。 */

import { currentFinalId } from "./scene-master.js";

export function walkingNavUri(lng, lat, name) {
  const safe = String(name || "机位").slice(0, 24);
  return "https://uri.amap.com/navigation?to=" +
    Number(lng).toFixed(6) + "," + Number(lat).toFixed(6) + "," + encodeURIComponent(safe) +
    "&mode=walk&policy=1&src=lenspin&coordinate=gaode&callnative=1";
}

export function decideCard(master, shotId) {
  const mode = master && master.publishMode || "private";
  const finalId = currentFinalId(master, shotId);
  if (mode === "private") return { publish: false, kind: "private", reason: "这一场不公开", finalId: "" };
  if (!finalId) return { publish: false, kind: mode, reason: "这一镜还不是当前定稿", finalId: "" };
  if (mode === "prototype") {
    const place = master.place || {};
    if (place.lng == null || place.lat == null) return { publish: false, kind: "prototype", reason: "原型地点还没有坐标", finalId: finalId };
    return {
      publish: true,
      kind: "prototype",
      finalId: finalId,
      headline: "原型参考",
      disclaimer: "这是公开的原型地点，不是画面里的同款机位。",
      lightLine: "不宣称同款光线。",
      sameLight: false,
      standLine: "原型地点：" + (place.name || "这一处"),
      headingLine: "图上的二维码打开这个地点，不是同款站位。",
      nav: walkingNavUri(place.lng, place.lat, place.name),
      navLabel: "步行导航到原型地点",
    };
  }
  const stand = master.stand || {};
  if (!stand.confirmed || stand.lng == null || stand.lat == null || stand.heading == null) {
    return { publish: false, kind: "replica", reason: "机位还没确认", finalId: finalId };
  }
  if (stand.publicAccess !== "yes") return { publish: false, kind: "replica", reason: "还没确认游客进得去", finalId: finalId };
  if (stand.matchesFrame !== "yes") return { publish: false, kind: "replica", reason: "还没确认机位和画面对得上", finalId: finalId };
  const sameLight = !!master.lightConfirmed;
  return {
    publish: true,
    kind: "replica",
    finalId: finalId,
    headline: sameLight ? "可复刻同款" : "可复刻机位",
    disclaimer: "",
    lightLine: sameLight ? ("光线：" + (master.lightNote || "已确认")) : "光线时段尚未确认，不作为同款光线。",
    sameLight: sameLight,
    standLine: "站在" + (stand.name || "确认过的机位"),
    headingLine: "朝" + stand.heading + "° 拍" + ((master.place && master.place.name) || ""),
    nav: walkingNavUri(stand.lng, stand.lat, stand.name || (master.place && master.place.name)),
    navLabel: "步行导航到机位",
  };
}

export function personalMapStop(master, scene) {
  const shotId = ["establishing", "facing", "reverse"].find(function (id) { return decideCard(master, id).publish; });
  if (!shotId) return null;
  const decision = decideCard(master, shotId);
  const poi = decision.kind === "replica" ? (master.stand && master.stand.poiId) : (master.place && master.place.poiId);
  if (!poi || String(poi).indexOf("DEMO") === 0) return null;
  const ll = decision.kind === "replica"
    ? [master.stand.lng, master.stand.lat]
    : [master.place.lng, master.place.lat];
  return {
    kind: "scene",
    name: decision.kind === "replica" ? (master.stand.name || master.place.name) : master.place.name,
    poiId: poi,
    verified: true,
    ll: ll,
    scriptNo: (scene && (scene.scriptNo || scene.no)) || 0,
    caption: decision.headline,
  };
}

export function publishPlan(stops, scheduleStops) {
  const confirmed = (stops || []).filter(Boolean);
  if (!confirmed.length) {
    return {
      source: "schedule",
      stops: scheduleStops || [],
      note: "还没有可公开的定稿机位。下面是选景点，单点导航不是专属地图。",
    };
  }
  return {
    source: "confirmed",
    stops: confirmed,
    note: "专属地图只收录已确认、可公开的点，按剧情顺序。图卡二维码是步行导航，不是专属地图。",
  };
}

// 单点 URI 可以直接去确认的站位；专属地图只提交坐标和编号成对的 POI。
export function spatialCheckin({ place, stand, mode, canUseStand }) {
  if (!place || !Array.isArray(place.ll) || !place.ll.every(Number.isFinite) || mode === "private") return null;
  const replica = mode === "replica" && canUseStand && stand && Array.isArray(stand.ll) &&
    stand.ll.length === 2 && stand.ll.every(Number.isFinite) && Number.isFinite(stand.heading);
  const mapPoint = replica && stand.poiId ? stand : place;
  const samePoint = replica && (mapPoint === stand || (place.ll[0] === stand.ll[0] && place.ll[1] === stand.ll[1]));
  const navPoint = replica ? stand : place;
  return {
    kind: replica ? "replica" : "prototype",
    headline: replica ? "已核对站位" : "剧中取景地",
    disclaimer: replica ? "" : "在地原型，具体机位以现场为准",
    lightLine: "",
    standLine: replica ? "站在" + stand.name : place.name,
    headingLine: replica ? "朝 " + stand.heading + "° 望向" + place.name : "",
    nav: walkingNavUri(navPoint.ll[0], navPoint.ll[1], navPoint.name),
    navLabel: replica ? "高德步行导航到站位" : "高德步行导航到原型地点",
    mapPoint: { name: mapPoint.name, ll: mapPoint.ll, poiId: mapPoint.poiId || "" },
    mapCaption: samePoint ? "已核对站位" : "原型地点 · 非精确机位",
  };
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

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width || w;
  const ih = img.naturalHeight || img.height || h;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

// 1080×1440 竖版海报：大图在上，地名和剧情压在图上，下面是到访信息、顺路吃住和导航码。
// 免责只在最底部写成一行小字，不再抢画面。
// 有 imageSecondary 时，上方改成“漫剧画面 × 实景参考”上下对照：上 430px 漫剧，下 350px 实景。
// spec: { kind, headline, title, sceneNo, place, beat, image, imageLabel, imageSecondary, imageSecondaryLabel,
//         standLine, headingLine, lightLine, capacity, capacityScore, capacityAdvice, shops:[{name,category,meters}], qr, navLabel, footnote }
export function drawCheckinCard(ctx, spec) {
  const width = 1080;
  const height = 1440;
  const accent = spec.kind === "replica" ? "#0f9d8a" : "#f08a3c";
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, "#1b1740");
  bg.addColorStop(1, "#2a1f4d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 主图
  const imageH = 780;
  const dual = !!(spec.image && spec.imageSecondary);
  if (dual) {
    const topH = 430;
    drawCover(ctx, spec.image, 0, 0, width, topH);
    drawCover(ctx, spec.imageSecondary, 0, topH, width, imageH - topH);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, topH - 3, width, 6);
  } else if (spec.image) {
    drawCover(ctx, spec.image, 0, 0, width, imageH);
  } else {
    ctx.fillStyle = "#3b3470";
    ctx.fillRect(0, 0, width, imageH);
    ctx.fillStyle = "#c9c4ee";
    ctx.font = "32px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(spec.imageLabel || "高德导航参考", width / 2, imageH / 2);
  }
  const shade = ctx.createLinearGradient(0, imageH - 360, 0, imageH);
  shade.addColorStop(0, "rgba(20,16,50,0)");
  shade.addColorStop(1, "rgba(20,16,50,0.92)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, imageH - 360, width, 360);

  // 角标
  ctx.textAlign = "left";
  ctx.font = "600 28px sans-serif";
  const tag = (spec.title ? "《" + spec.title + "》" : "") + (spec.sceneNo ? " · 第" + spec.sceneNo + "幕" : "");
  if (tag) {
    const tw = ctx.measureText(tag).width + 44;
    ctx.fillStyle = "rgba(20,16,50,0.72)";
    roundRect(ctx, 40, 40, tw, 58, 29);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(tag, 62, 78);
  }
  ctx.font = "600 26px sans-serif";
  const head = spec.headline || "";
  const hw = ctx.measureText(head).width + 40;
  ctx.fillStyle = accent;
  roundRect(ctx, width - 40 - hw, 40, hw, 52, 26);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillText(head, width - 40 - hw + 20, 75);

  // 地名与剧情
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 70px sans-serif";
  ctx.fillText(String(spec.place || "").slice(0, 12), 48, imageH - 150);
  ctx.font = "400 30px sans-serif";
  ctx.fillStyle = "#e6e2ff";
  wrapLines(ctx, spec.beat || "", width - 96, 2).forEach((line, i) => ctx.fillText(line, 48, imageH - 92 + i * 42));
  if (dual) {
    // 两张图各自标明来源，避免把 AI 画面当成实景
    const tags = [[spec.imageLabel || "漫剧画面", 150], [spec.imageSecondaryLabel || "实景参考", 436]];
    ctx.font = "600 22px sans-serif";
    tags.forEach((row) => {
      const w = ctx.measureText(row[0]).width + 28;
      ctx.fillStyle = "rgba(20,16,50,0.72)";
      roundRect(ctx, 40, row[1] - 34, w, 36, 18);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(row[0], 54, row[1] - 9);
    });
  } else if (spec.imageLabel && spec.image) {
    ctx.font = "22px sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.textAlign = "right";
    ctx.fillText(spec.imageLabel, width - 40, imageH - 16);
    ctx.textAlign = "left";
  }

  // 到访信息
  let y = imageH + 62;
  const chips = [spec.lightLine, spec.standLine, spec.headingLine, spec.capacity && "周边承接 " + spec.capacity + (Number.isFinite(spec.capacityScore) ? " · " + spec.capacityScore + "分" : "")].filter(Boolean).slice(0, 4);
  ctx.font = "500 28px sans-serif";
  let x = 48;
  chips.forEach((text) => {
    const label = String(text).slice(0, 22);
    const w = ctx.measureText(label).width + 36;
    if (x + w > width - 48) { x = 48; y += 64; }
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    roundRect(ctx, x, y - 36, w, 52, 26);
    ctx.fill();
    ctx.fillStyle = "#f4f1ff";
    ctx.fillText(label, x + 18, y);
    x += w + 14;
  });

  // 顺路吃住
  const shops = (spec.shops || []).slice(0, 3);
  if (shops.length) {
    y += 76;
    ctx.fillStyle = accent;
    ctx.font = "700 28px sans-serif";
    ctx.fillText("顺路吃住", 48, y);
    ctx.font = "500 28px sans-serif";
    ctx.fillStyle = "#f4f1ff";
    shops.forEach((shop, i) => {
      const line = shop.name + " · " + shop.category + (shop.rating ? " ★" + shop.rating : "") + (shop.meters != null ? " · " + shop.meters + "m" : "");
      ctx.fillText(String(line).slice(0, 28), 190, y + i * 44);
    });
  }

  // 文旅导流建议：只写一条最要紧的，位置跟在吃住后面，放不下就不画
  const advice = (spec.capacityAdvice || [])[0];
  if (advice) {
    const adviceY = (shops.length ? y + (shops.length - 1) * 44 : y) + 58;
    if (adviceY < 1108) {
      ctx.font = "400 24px sans-serif";
      ctx.fillStyle = "#b9f3e8";
      wrapLines(ctx, "导流建议：" + advice, 760, 1).forEach((line) => ctx.fillText(line, 48, adviceY));
    }
  }

  // 导航码
  const qrY = 1130;
  ctx.fillStyle = "#ffffff";
  roundRect(ctx, width - 48 - 214, qrY, 214, 214, 18);
  ctx.fill();
  if (spec.qr) ctx.drawImage(spec.qr, width - 48 - 214 + 12, qrY + 12, 190, 190);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 36px sans-serif";
  ctx.fillText(spec.navLabel || "高德步行导航", 48, qrY + 70);
  ctx.font = "400 26px sans-serif";
  ctx.fillStyle = "#cfc9f5";
  ctx.fillText("用高德扫码，走到取景地", 48, qrY + 122);

  ctx.font = "20px sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.fillText(spec.footnote || "高德 POI 与太阳几何推算 · 漫剧画面为 AI 生成 · 现场以实际为准", 48, height - 36);
}
