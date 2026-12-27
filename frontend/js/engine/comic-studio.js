/* 漫剧出片：四维打分、180° 正反打、几何到画面的 Prompt、16:9 构图底图。不依赖页面状态。 */

const PENALTY_RE = /棋牌|麻将|网吧|足浴|写字楼|商务中心|商务楼/;

export const COMIC_WEIGHTS = { open: 30, style: 35, visit: 25, continuity: 10 };

const EN_LANDMARK = [
  [/东方明珠/, "the Oriental Pearl Tower"],
  [/陆家嘴/, "the Lujiazui skyline"],
  [/上海大厦/, "Broadway Mansions"],
  [/外白渡/, "the Waibaidu steel truss bridge"],
  [/邮政/, "the postal clock tower"],
  [/苏州河/, "Suzhou Creek"],
  [/外滩/, "the Bund colonnade"],
  [/黄河路/, "Huanghe Road neon"],
  [/乍浦路/, "Zhapu Road bridge"],
  [/车墩|影视/, "a studio backlot street"],
  [/南京路/, "Nanjing Road"],
  [/福州路/, "Fuzhou Road bookstores"],
  [/九江路/, "Jiujiang Road arcades"],
  [/棋牌|麻将/, "a mahjong parlor"],
];

function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

function haversineKm(a, b) {
  if (!a || !b) return 0;
  const R = 6371;
  const p1 = a[1] * Math.PI / 180;
  const p2 = b[1] * Math.PI / 180;
  const dp = (b[1] - a[1]) * Math.PI / 180;
  const dl = (b[0] - a[0]) * Math.PI / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function bearingOf(from, to) {
  const lat1 = from[1] * Math.PI / 180;
  const lat2 = to[1] * Math.PI / 180;
  const dlng = (to[0] - from[0]) * Math.PI / 180;
  const y = Math.sin(dlng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dlng);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function angDiff(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function signedFrom(camAz, targetAz) {
  return ((targetAz - camAz + 540) % 360) - 180;
}

export function compassWord(az) {
  const words = ["北", "东北", "东", "东南", "南", "西南", "西", "西北"];
  return words[Math.round(((az % 360) + 360) % 360 / 45) % 8];
}

function normWeights(raw) {
  const w = {
    open: Number(raw && raw.open),
    style: Number(raw && raw.style),
    visit: Number(raw && raw.visit),
    continuity: Number(raw && raw.continuity),
  };
  if (!Number.isFinite(w.open)) w.open = COMIC_WEIGHTS.open;
  if (!Number.isFinite(w.style)) w.style = COMIC_WEIGHTS.style;
  if (!Number.isFinite(w.visit)) w.visit = COMIC_WEIGHTS.visit;
  if (!Number.isFinite(w.continuity)) w.continuity = COMIC_WEIGHTS.continuity;
  const sum = w.open + w.style + w.visit + w.continuity;
  if (sum <= 0) return { open: 0.25, style: 0.25, visit: 0.25, continuity: 0.25 };
  return { open: w.open / sum, style: w.style / sum, visit: w.visit / sum, continuity: w.continuity / sum };
}

function blobOf(cand) {
  return [cand && cand.name, cand && cand.tag, cand && cand.phone, cand && cand.typeLabel, cand && cand.typecode].join(" ");
}

function capacityScore(logi) {
  const cap = (logi && logi.capacity) || "";
  if (cap.indexOf("A+") >= 0) return 94;
  if (cap.indexOf("A") >= 0) return 84;
  if (cap.indexOf("B+") >= 0) return 74;
  if (cap.indexOf("B") >= 0) return 64;
  if (cap.indexOf("C") >= 0) return 48;
  const food = parseInt(logi && logi.food, 10);
  if (food >= 12) return 86;
  if (food >= 6) return 74;
  return 58;
}

export function comicScoreParts(cand, scene, prevScene) {
  const name = blobOf(cand);
  const outdoor = !cand.indoor;
  let open = Number(cand.openProxy);
  if (!Number.isFinite(open)) open = Number(scene && scene.openProxy);
  if (!Number.isFinite(open)) {
    open = /桥|滨|江|河|步道|露台|观景|广场/.test(name) ? 92 : outdoor ? 62 : 36;
  }
  if (/露台|沿江|滨江|河口|桥/.test(name)) open = Math.max(open, 88);
  const mix = cand.mix || (scene && scene.mix) || [];
  const heritage = (mix[0] || 0) + (mix[1] || 0) + (mix[2] || 0) + (mix[5] || 0);
  let style = clamp(heritage, 28, 96);
  const reasons = [];
  if (PENALTY_RE.test(name)) {
    style = clamp(style - 22, 8, 100);
    reasons.push("棋牌或写字楼业态降权");
  } else if ((mix[3] || 0) >= 30 && !/现代|陆家嘴|天际线/.test((scene && scene.mood) || "")) {
    style = clamp(style - 12, 8, 100);
    reasons.push("商务写字楼占比过高");
  }
  let visit = capacityScore((cand && cand.logistics) || (scene && scene.logistics));
  if (cand.rating) visit = clamp(visit * 0.7 + (cand.rating / 5) * 100 * 0.3, 0, 100);
  if (cand.crowdHot && outdoor) {
    visit = clamp(visit + 6, 0, 100);
    reasons.push("热门地标加分，方便圣地巡礼");
  }
  let continuity = 78;
  const prevCand = prevScene && (prevScene.cand || prevScene);
  const prevLl = prevCand && (prevCand.lnglat || prevCand.location);
  if (prevLl && cand.lnglat) {
    const km = haversineKm(prevLl, cand.lnglat);
    if (km <= 1.6) continuity = 96;
    else if (km <= 8) continuity = clamp(90 - km * 4, 55, 90);
    else {
      continuity = clamp(36 - km, 4, 30);
      reasons.push("距上一镜 " + km.toFixed(0) + " 公里，同集走不过去");
    }
  }
  return {
    open: Math.round(open),
    style: Math.round(style),
    visit: Math.round(visit),
    continuity: Math.round(continuity),
    reasons: reasons,
  };
}

export function comicCandidateScore(cand, scene, weights, prevScene) {
  const w = normWeights(weights);
  const p = comicScoreParts(cand, scene, prevScene);
  return Math.round(p.open * w.open + p.style * w.style + p.visit * w.visit + p.continuity * w.continuity);
}

export function landmarksOf(scene, cand) {
  if (cand && cand.landmarks && cand.landmarks.length) return cand.landmarks;
  if (cand && cand.comicOnly) return [];
  if (scene && scene.landmarks && scene.landmarks.length) return scene.landmarks;
  const origin = (scene && scene.targetLnglat) || (cand && cand.lnglat);
  if (!origin) return [];
  const rows = [];
  function push(name, ll, meters) {
    if (!name || !ll) return;
    rows.push({
      name: name,
      bearing: Math.round(bearingOf(origin, ll)),
      meters: meters != null ? meters : Math.round(haversineKm(origin, ll) * 1000),
    });
  }
  (cand && cand.aroundPois || []).forEach(function (p) { push(p.name, p.ll, p.meters); });
  (cand && cand.mixPois || []).forEach(function (p) { push(p.name, p.ll, p.meters); });
  (scene && scene.openCameras || []).forEach(function (p) { push(p.name, p.lnglat, p.meters); });
  return rows.slice(0, 12);
}

function inSector(bearing, center, spread) {
  return angDiff(bearing, ((center % 360) + 360) % 360) <= spread;
}

function sideWord(camAz, bearing) {
  const s = signedFrom(camAz, bearing);
  if (s > 18) return "画面右侧";
  if (s < -18) return "画面左侧";
  return "画面正中";
}

function layerWord(meters) {
  if (meters <= 90) return "前景";
  if (meters <= 450) return "中景";
  return "远景";
}

function groupSector(list, center) {
  const hit = list.filter(function (item) { return inSector(item.bearing, center, 65); });
  hit.sort(function (a, b) { return a.meters - b.meters; });
  return hit.slice(0, 4);
}

export function computeShotReverseShot(scene, cand, camAz, landmarks) {
  const list = landmarks || landmarksOf(scene, cand);
  const facingAz = ((camAz % 360) + 360) % 360;
  const reverseAz = (facingAz + 180) % 360;
  const facing = groupSector(list, facingAz);
  const reverse = groupSector(list, reverseAz);
  function phrase(items, az, back) {
    if (!items.length) {
      return back
        ? "反打回望" + compassWord(az) + "：镜头背后的街廓，不要把正打里的地标画进来"
        : "正打朝" + compassWord(az) + "：主体所在的街巷或河面";
    }
    const bits = items.map(function (item) {
      return layerWord(item.meters) + sideWord(az, item.bearing) + item.name;
    });
    const head = back ? "反打回望" + compassWord(az) : "正打朝" + compassWord(az);
    return head + "：" + bits.join("，");
  }
  const banned = reverse.map(function (item) { return item.name; });
  return {
    facingAz: facingAz,
    reverseAz: reverseAz,
    facing: facing,
    reverse: reverse,
    facingText: phrase(facing, facingAz, false),
    reverseText: phrase(reverse, reverseAz, true) + (banned.length ? "。这一镜禁现：" + banned.join("、") : ""),
    banned: banned,
  };
}

export function styleBible(city) {
  const key = String(city || "");
  if (/重庆/.test(key)) {
    return {
      zh: "山城写实漫剧，雾气分层，吊脚楼与江岸石阶，青灰与暖灯，全片统一雾浓度和夜色色温",
      en: "mountain-city realism, layered fog, stilt houses and river steps, blue-gray and warm lamps, locked fog density and night color",
    };
  }
  if (/苏州/.test(key)) {
    return {
      zh: "江南写实漫剧，白墙黛瓦，桥洞倒影，湿青石板，全片统一水色和粉墙材质",
      en: "Jiangnan realism, white walls and dark tiles, bridge reflections, wet bluestone, locked water color and plaster texture",
    };
  }
  return {
    zh: "1990年代海派写实漫剧，暖琥珀胶片颗粒，砖石与铸铁，潮湿江风里的空气透视，全片统一色温和建筑肌理",
    en: "1990s Shanghai realism, warm amber film grain, brick and cast iron, humid river air perspective, locked color temperature and masonry",
  };
}

function lightLanguage(camAz, sun, indoor) {
  if (indoor) {
    return {
      zh: "室内窗侧来光，窗外天色只染环境，不要把室外太阳画进房间",
      en: "window side light indoors, exterior sky only as ambient color, no outdoor sun disk inside the room",
    };
  }
  if (!sun || sun.alt < -6) {
    return {
      zh: "入夜后的街灯，冷天光压住屋檐，暖色招牌映在湿路面",
      en: "night street lighting, cool skylight above the eaves, warm signs reflected on wet pavement",
    };
  }
  if (sun.alt < 0) {
    return {
      zh: "蓝调时刻，天空剩冷青色，地平线留一条暖边",
      en: "blue hour, a cool teal sky with one warm band on the horizon",
    };
  }
  const side = signedFrom(camAz, sun.az);
  const abs = Math.abs(side);
  const hand = side > 12 ? "画面右侧" : side < -12 ? "画面左侧" : "镜头正前方";
  const handEn = side > 12 ? "frame right" : side < -12 ? "frame left" : "straight ahead";
  const low = sun.alt <= 18;
  if (abs <= 45 && sun.alt <= 28) {
    return {
      zh: (low ? "低角度太阳" : "太阳") + "在" + hand + "逆光，主体成剪影，轮廓带暖金边" + (low ? "，地面拖着长影" : ""),
      en: (low ? "low sun" : "sun") + " backlighting from " + handEn + ", subject in silhouette with a warm rim" + (low ? ", long shadows on the ground" : ""),
    };
  }
  if (abs >= 135) {
    return {
      zh: "太阳在镜头背后，建筑正面受光，阴影落向画面深处",
      en: "sun behind the camera, fronts of buildings lit, shadows falling away from the lens",
    };
  }
  return {
    zh: "太阳在" + hand + "侧光，墙面一边亮一边暗，体积清楚",
    en: "side light from " + handEn + ", walls split into light and shade",
  };
}

function actionOf(scene) {
  if (scene && scene.beat) return { zh: scene.beat, en: scene.beatEn || "two characters holding the beat of the scene" };
  const mood = (scene && scene.mood) || "";
  return { zh: mood || "人物停在这一处真实街景里", en: "characters paused in this real street" };
}

function depthPhrase(items, az) {
  if (!items.length) return { zh: "中景是这一处的主体建筑或桥身", en: "the midground is the main building or bridge of this place" };
  const bits = items.slice(0, 3).map(function (item) {
    return layerWord(item.meters) + "是" + item.name + "，落在" + sideWord(az, item.bearing);
  });
  const en = items.slice(0, 3).map(function (item) {
    const label = enLandmark(item.name) || "a real street landmark";
    const layer = item.meters <= 90 ? "foreground" : item.meters <= 450 ? "midground" : "background";
    return layer + " " + label;
  });
  return { zh: bits.join("；"), en: en.join(", ") };
}

export function enLandmark(name) {
  const text = String(name || "");
  for (let i = 0; i < EN_LANDMARK.length; i++) {
    if (EN_LANDMARK[i][0].test(text)) return EN_LANDMARK[i][1];
  }
  return "";
}

function stripCjk(text) {
  return String(text || "").replace(/[\u4e00-\u9fff]+/g, " ").replace(/\s+/g, " ").trim();
}

function joinBits(bits) {
  return bits.filter(function (bit) { return bit; }).join("");
}

export function compileThreeShotPack(input) {
  const src = input || {};
  const city = String(src.city || "").trim();
  const place = String(src.place || "").trim() || "尚未锁定地点";
  const blocking = src.blocking || {};
  const side = blocking.screenSide === "左" || blocking.screenSide === "右" ? blocking.screenSide : "";
  const opposite = side === "左" ? "右" : side === "右" ? "左" : "";
  const marks = src.landmarks || [];
  const visible = marks.filter(function (item) { return item && item.visibility === "confirmed" && item.name; }).map(function (item) { return item.name; });
  const hinted = marks.filter(function (item) { return item && item.visibility !== "confirmed" && item.name; }).map(function (item) { return item.name; });
  const action = String(src.scriptAction || "").trim();
  let light = "光线尚未确认，不要写成同款光线。";
  if (src.lightConfirmed && src.lightNote) light = "已确认的光线：" + src.lightNote + "。";
  else if (src.lightNote) light = "光线仅供参考，尚未现场确认：" + src.lightNote + "。";
  const kind = src.referenceKind || "";
  let reference = "没有确认过的现场参考图，不要假装看过这一处的街景。";
  if (kind === "map") reference = "附带的是地图截图，只对齐朝向，不能当成已经看见的实景。";
  else if (kind === "photo" || kind === "generated") reference = "构图和材质对齐附带的参考图。";
  else if (kind === "schematic") reference = "附带的是构图示意，不是实景照片。";
  const shared = joinBits([
    city ? "城市是" + city + "。" : "",
    "地点是「" + place + "」。",
    src.costume ? "角色服装：" + src.costume + "。" : "",
    blocking.characters ? "人物站位：" + blocking.characters + "。" : "",
    blocking.props ? "道具：" + blocking.props + "。" : "",
    src.timeNote ? "时间：" + src.timeNote + "。" : "",
    light,
    reference,
    "三镜共用以上角色、服装、道具和站位。",
  ]);
  const see = visible.length
    ? "这一镜必须看见：" + visible.join("、") + "。"
    : "还没有确认可见的地标，不要凭空添加地标。";
  const hint = hinted.length ? "地图只提示这些方位，不能当成已经看见：" + hinted.join("、") + "。" : "";
  const axis = side
    ? "视线朝画面" + side + "，不要翻到另一侧。"
    : "保持人物现在的左右站位，不要对调。";
  const reverseAxis = opposite
    ? "镜头改到对面，拍正在对视的人，被拍到的人视线朝画面" + opposite + "。"
    : "镜头改到对面，拍正在对视的人，保持同一条轴线，不要把左右站位对调。";
  const establishing = joinBits([
    "远景建立镜头。",
    shared,
    action ? "这一场要发生：" + action + "。人物只占很小的位置。" : "先交代地点，人物只占很小的位置。",
    see,
    hint,
  ]);
  const facing = joinBits([
    "中景人物正打。",
    shared,
    (action || "人物停在这一处") + "。",
    axis,
    "不要把反打才该出现的背面街景画进来。",
  ]);
  const reverse = joinBits([
    "中景人物反打。",
    shared,
    reverseAxis,
    "这不是把地图旋转 180 度后的街景。",
    visible.length ? "若地标不在人物对面，不要为了凑地标把" + visible.join("、") + "画进反打。" : "不要为了凑地标改视线方向。",
  ]);
  return { shared: shared, establishing: establishing, facing: facing, reverse: reverse };
}

export function compileVisualPrompt(opts) {
  const scene = opts.scene || {};
  const cand = opts.cand || {};
  const camAz = Number(opts.camAz) || 0;
  const sun = opts.sun || { az: 0, alt: -10 };
  const city = opts.city || "上海";
  const bible = styleBible(city);
  const srs = opts.reverse || computeShotReverseShot(scene, cand, camAz, opts.landmarks);
  const light = lightLanguage(camAz, sun, !!cand.indoor);
  const depth = depthPhrase(srs.facing, srs.facingAz);
  const action = actionOf(scene);
  const place = cand.name || scene.name || "这一处";
  const placeEn = enLandmark(place) || "this real location";
  const bannedEn = srs.banned.map(enLandmark).filter(Boolean);
  const shotSize = cand.indoor ? "中景" : (scene.slot === "dusk" || scene.slot === "dawn" ? "中远景" : "中景");
  const shotEn = cand.indoor ? "medium shot" : (scene.slot === "dusk" || scene.slot === "dawn" ? "medium-wide shot" : "medium shot");

  const zh =
    shotSize + "，" + action.zh + "。" +
    "地点是「" + place + "」。" +
    light.zh + "。" +
    depth.zh + "。" +
    srs.facingText + "。" +
    srs.reverseText + "。" +
    bible.zh + "。" +
    "构图按附带的 16:9 机位底图，可作参考图或深度约束，不要另起一套街景。";

  const positive = stripCjk(
    shotEn + ", " + action.en + ", at " + placeEn + ". " +
    light.en + ". " +
    depth.en + ". " +
    bible.en + ". " +
    "match the attached 16:9 camera plate, cinematic anime realism background"
  );
  const negative = stripCjk(
    "do not show reverse-angle landmarks" +
    (bannedEn.length ? ": " + bannedEn.join(", ") : "") +
    ", modern glass curtain wall, office tower, mahjong parlor, watermark, subtitles, logo, extra fingers, distorted face, different city"
  );

  const platform = opts.platform || "standard";
  let text = zh;
  if (platform === "kling") {
    text = "[景别与动作] " + shotSize + "，" + action.zh +
      "\n[光影] " + light.zh +
      "\n[空间] " + depth.zh + "\n" + srs.facingText + "\n" + srs.reverseText +
      "\n[画风锁定] " + bible.zh +
      "\n[构图] 对齐 16:9 机位底图";
  } else if (platform === "libtv") {
    text = shotSize + "｜" + place + "｜" + action.zh + "｜" + light.zh + "｜" + srs.facingText;
  } else if (platform === "comfyui") {
    text = "Positive: " + positive + "\nNegative: " + negative;
  }

  return {
    text: text,
    zh: zh,
    positive: positive,
    negative: negative,
    shotSize: shotSize,
    light: light.zh,
    bible: bible.zh,
  };
}

export function pilgrimageLine(scene, cand, camAz, camName, sun) {
  const light = lightLanguage(camAz, sun || { alt: 10, az: camAz }, !!(cand && cand.indoor));
  const short = /逆光/.test(light.zh) ? "逆光" : /侧光/.test(light.zh) ? "侧光" : /顺光/.test(light.zh) ? "顺光" : /蓝调/.test(light.zh) ? "蓝调" : /夜/.test(light.zh) ? "夜景" : "窗光";
  const cap = ((cand && cand.logistics) || (scene && scene.logistics) || {}).capacity || "—";
  const stand = camName || "这一侧机位";
  const target = (scene && scene.targetName) || (cand && cand.name) || "主体";
  const when = (scene && (scene.storyTime || scene.time)) || "";
  return "站" + stand + "朝" + compassWord(camAz) + "拍" + target + (when ? " · " + when : "") + " " + short + "同款 · 承接 " + cap;
}

export function renderCompositionGuide(opts) {
  if (typeof document === "undefined") return "";
  const scene = opts.scene || {};
  const cand = opts.cand || {};
  const camAz = Number(opts.camAz) || 0;
  const sun = opts.sun || { az: 90, alt: 12 };
  const srs = opts.reverse || computeShotReverseShot(scene, cand, camAz, opts.landmarks);
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const sky = ctx.createLinearGradient(0, 0, 0, 430);
  if (sun.alt < -6) {
    sky.addColorStop(0, "#141a33");
    sky.addColorStop(1, "#2a3358");
  } else if (sun.alt < 8) {
    sky.addColorStop(0, "#6d7eb8");
    sky.addColorStop(1, "#f0b27a");
  } else {
    sky.addColorStop(0, "#9eb6dc");
    sky.addColorStop(1, "#e7eef6");
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = sun.alt < -6 ? "#1c2438" : "#c5b7a4";
  ctx.beginPath();
  ctx.moveTo(0, 430);
  ctx.lineTo(520, 300);
  ctx.lineTo(760, 300);
  ctx.lineTo(1280, 430);
  ctx.lineTo(1280, 720);
  ctx.lineTo(0, 720);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 430);
  ctx.lineTo(640, 300);
  ctx.lineTo(1280, 430);
  ctx.stroke();
  function block(x, h, name) {
    ctx.fillStyle = "rgba(47, 58, 82, 0.88)";
    ctx.beginPath();
    ctx.moveTo(640, 300);
    ctx.lineTo(x - 70, 430 - h);
    ctx.lineTo(x + 70, 430 - h);
    ctx.lineTo(x + 110, 430);
    ctx.lineTo(x - 110, 430);
    ctx.fill();
    ctx.fillStyle = "#f8fafc";
    ctx.font = "22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(String(name || "").slice(0, 10), x, 418 - h);
  }
  const facing = srs.facing.slice(0, 3);
  const slots = [280, 640, 1000];
  facing.forEach(function (item, i) {
    block(slots[Math.min(i, 2)], 80 + (2 - Math.min(i, 2)) * 36, item.name);
  });
  if (!facing.length) block(640, 140, cand.name || scene.name || "主体");
  const side = signedFrom(camAz, sun.az);
  const sunX = clamp(640 + side * 4.2, 80, 1200);
  const sunY = clamp(250 - sun.alt * 4, 48, 280);
  if (sun.alt > -4) {
    ctx.fillStyle = sun.alt < 12 ? "#ff9a3c" : "#ffe08a";
    ctx.beginPath();
    ctx.arc(sunX, sunY, 28, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(15,23,42,0.72)";
  ctx.fillRect(0, 640, 1280, 80);
  ctx.fillStyle = "#f8fafc";
  ctx.font = "26px sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("圣地巡礼构图底图 · 可作即梦参考图 / 可灵首帧 / ControlNet", 36, 688);
  try { return canvas.toDataURL("image/png"); }
  catch (err) { return ""; }
}
