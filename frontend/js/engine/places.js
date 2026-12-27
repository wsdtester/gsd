/* 地点检索、同类周边、后勤计数、500m 六类业态真实总数、200m 开阔与 250m 机位。全部走高德 JS API。 */
import { comicCandidateScore, comicScoreParts, landmarksOf } from "./comic-studio.js";
import { capacityScore, comicSearchIntent, isVisualPoi, spatialCandidateEvidence, styleCosine } from "./comic-space.js";
import { estimateCrowdHot, publicOutdoor } from "./crowd.js";

export { estimateCrowdHot };

export function pendingSceneFromSpec(spec, index) {
  const no = index + 1;
  const location = (spec && spec.location) || (spec && spec.title) || "待选景";
  return {
    id: "pending-" + no + "-" + String(location).replace(/\s+/g, "").slice(0, 12),
    pendingLocation: true,
    scriptNo: no,
    no: no,
    live: true,
    matchKey: location,
    scriptOrder: "原第 " + no + " 幕",
    name: location,
    poiId: "",
    storyTime: (spec && spec.storyTime) || "",
    time: (spec && spec.storyTime) || "",
    light: "待确认",
    slot: (spec && spec.slot) || "wide",
    dur: 0.7,
    color: "#94a3b8",
    photo: "",
    status: "需联系",
    openHours: "",
    phone: "",
    crowdHot: false,
    targetName: location,
    targetLnglat: null,
    logistics: { grade: "—", parking: "—", food: "—", toilet: "—", capacity: "—" },
    continuity: { dist: "", walk: "", tone: "", pass: true },
    mood: (spec && (spec.excerpt || spec.title)) || "",
    beat: (spec && (spec.excerpt || spec.title)) || "",
    transition: spec && spec.transition || "",
    shortLabel: "待选景",
    selectedCandidate: 0,
    rainCandidate: 0,
    candidates: [],
    landmarks: [],
    geoMeta: { district: "", businessAreas: [] },
    openCameras: [],
  };
}

const COLORS = ["#5b4dff", "#2f6af0", "#0f766e", "#f08a1e", "#db2777", "#0284c7"];
const MIX_RULES = [
  { code: "050500", name: "咖啡茶饮" },
  { code: "050100", name: "餐饮街区" },
  { code: "110100", name: "公园风景" },
  { code: "120201", name: "商务写字楼" },
  { code: "120302", name: "住宅" },
  { code: "140100|140200|140300|140400|140500", name: "文化场馆" },
];
const OPEN_TYPE = "110101|110105|110200|190302";

function plugin(name) {
  return new Promise(function (resolve, reject) {
    if (!window.AMap) {
      reject(new Error("高德 JS API 还没加载"));
      return;
    }
    if (window.AMap[name]) { resolve(); return; }
    window.AMap.plugin(["AMap." + name], function () { resolve(); });
  });
}

function lngLatOf(poi) {
  if (!poi || !poi.location) return null;
  if (typeof poi.location === "string") {
    const bits = poi.location.split(",");
    if (bits.length < 2) return null;
    const lng = +bits[0];
    const lat = +bits[1];
    return Number.isFinite(lng) && Number.isFinite(lat) ? [lng, lat] : null;
  }
  if (Number.isFinite(poi.location.lng) && Number.isFinite(poi.location.lat)) {
    return [poi.location.lng, poi.location.lat];
  }
  return null;
}

function placeError(status, result) {
  const raw = typeof result === "string" ? result : ((result && (result.info || result.message)) || "");
  if (raw === "INVALID_USER_SCODE") return "高德地点检索需要安全密钥。请在设置里填写 securityJsCode 并刷新。";
  if (status === "no_data") return "高德没有找到这个地点";
  if (raw) return "高德地点检索没有返回（" + raw + "）";
  return "高德地点检索没有返回";
}

function searchOnce(opts, runner) {
  return plugin("PlaceSearch").then(function () {
    return new Promise(function (resolve) {
      let settled = false;
      const finish = function (payload) {
        if (settled) return;
        settled = true;
        resolve(payload);
      };
      const timer = setTimeout(function () {
        finish({ status: "error", pois: [], count: 0, error: "地点检索超时" });
      }, 12000);
      const ps = new window.AMap.PlaceSearch(Object.assign({
        pageSize: 10,
        pageIndex: 1,
        extensions: "all",
      }, opts));
      runner(ps, function (status, result) {
        clearTimeout(timer);
        const pois = (result && result.poiList && result.poiList.pois) || [];
        const count = result && result.poiList && result.poiList.count;
        finish({
          status: status,
          pois: pois,
          count: Number.isFinite(+count) ? +count : pois.length,
          error: status === "complete" ? "" : placeError(status, result),
        });
      });
    });
  });
}

function textSearch(keyword, city) {
  return searchOnce({ city: city, citylimit: true, pageSize: 8 }, function (ps, done) {
    ps.search(keyword, done);
  });
}

function nearSearch(keyword, city, center, radius, typecode) {
  const opts = { city: city, citylimit: true, pageSize: 10 };
  if (typecode) opts.type = typecode;
  return searchOnce(opts, function (ps, done) {
    ps.searchNearBy(keyword, center, radius, done);
  });
}

function boundsSearch(keyword, city, polygon) {
  return searchOnce({ city: city, citylimit: true, pageSize: 8 }, function (ps, done) {
    ps.searchInBounds(keyword, polygon, done);
  });
}

function countNear(keyword, city, center, radius, typecode) {
  const opts = { city: city, citylimit: true, pageSize: 10, extensions: "base" };
  if (typecode) opts.type = typecode;
  return searchOnce(opts, function (ps, done) {
    ps.searchNearBy(keyword, center, radius, done);
  });
}

// 带评分的餐饮检索（extensions: all 才会返回 rating），用来算高分占比
function ratedNear(city, center, radius) {
  return searchOnce({ city: city, citylimit: true, pageSize: 10, extensions: "all", type: "050000" }, function (ps, done) {
    ps.searchNearBy("", center, radius, done);
  });
}

export function pointInRing(lnglat, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = ((yi > lnglat[1]) !== (yj > lnglat[1]))
      && (lnglat[0] < (xj - xi) * (lnglat[1] - yi) / ((yj - yi) || 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

export function pointInDistrict(lnglat, rings) {
  if (!rings || !rings.length) return true;
  return rings.some(function (ring) { return pointInRing(lnglat, ring); });
}

function hoursOf(poi) {
  const biz = poi.business || {};
  const ext = poi.biz_ext || {};
  const raw = biz.opentime_today || biz.opentime_week || biz.opentime || ext.open_time || ext.opentime || "";
  const found = String(raw).match(/\d{1,2}:\d{2}\s*[-–~到至]\s*\d{1,2}:\d{2}/g);
  if (!found) return { text: "00:00–24:00", known: false };
  return {
    text: found.map(function (item) { return item.replace(/到|至|~/g, "–").replace("-", "–"); }).join(", "),
    known: true,
  };
}

function ratingOf(poi) {
  const ext = poi.biz_ext || {};
  const biz = poi.business || {};
  const n = Number(ext.rating || biz.rating || poi.rating);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// 最多取 5 张去重后的 http(s) 图片地址；第一张兼容旧字段 photo。工作区里可切换，选最像剧里取景的那张。
export function photosOf(poi) {
  const out = [];
  (poi && poi.photos || []).forEach(function (item) {
    const url = typeof item === "string" ? item : (item && item.url) || "";
    if (/^(https?:)?\/\//.test(url) && out.indexOf(url) < 0) out.push(url);
  });
  return out.slice(0, 5);
}

function photoOf(poi) {
  return photosOf(poi)[0] || "";
}

function indoorOf(typecode, hint) {
  const code = String(typecode || "");
  if (/^(05|06|07|08|10|14)/.test(code)) return true;
  if (/^(11|19)/.test(code)) return false;
  return !!hint;
}

function nearestMeters(origin, pois) {
  let best = null;
  pois.forEach(function (poi) {
    const ll = lngLatOf(poi);
    if (!ll) return;
    const meters = poi.distance != null && Number.isFinite(+poi.distance)
      ? Math.round(+poi.distance)
      : Math.round(haversine(origin, ll) * 1000);
    if (best == null || meters < best) best = meters;
  });
  return best;
}

function haversine(a, b) {
  const R = 6371;
  const p1 = a[1] * Math.PI / 180;
  const p2 = b[1] * Math.PI / 180;
  const dp = (b[1] - a[1]) * Math.PI / 180;
  const dl = (b[0] - a[0]) * Math.PI / 180;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function gradeOf(food, parking, toilet) {
  if (food >= 10 && parking >= 1 && toilet >= 1) return "A";
  if (food >= 5 && (parking >= 1 || toilet >= 1)) return "B+";
  if (food >= 2) return "B";
  return "C";
}

function mixBucket(typecode) {
  const code = String(typecode || "");
  for (let i = 0; i < MIX_RULES.length; i++) {
    const prefixes = MIX_RULES[i].code.split("|");
    if (prefixes.some(function (prefix) { return code.indexOf(prefix) === 0; })) return i;
  }
  return -1;
}

function normalizeMix(counts) {
  const sum = counts.reduce(function (n, v) { return n + v; }, 0);
  if (!sum) return counts.map(function () { return 0; });
  const mix = counts.map(function (n) { return Math.round(n / sum * 100); });
  let drift = 100 - mix.reduce(function (n, v) { return n + v; }, 0);
  let idx = 0;
  counts.forEach(function (n, i) { if (n > counts[idx]) idx = i; });
  mix[idx] = Math.max(0, mix[idx] + drift);
  return mix;
}

export async function fetchTradeMix(city, ll) {
  const center = new window.AMap.LngLat(ll[0], ll[1]);
  const packs = await Promise.all(MIX_RULES.map(function (rule) {
    return countNear("", city, center, 500, rule.code);
  }));
  const counts = packs.map(function (pack) { return pack.count || 0; });
  const mixPois = [];
  packs.forEach(function (pack, bucket) {
    (pack.pois || []).slice(0, 3).forEach(function (item) {
      const itemLl = lngLatOf(item);
      if (!itemLl || mixPois.length >= 18) return;
      mixPois.push({
        kind: bucket,
        name: item.name,
        ll: itemLl,
        meters: Math.round(haversine(ll, itemLl) * 1000),
      });
    });
  });
  return {
    mix: normalizeMix(counts),
    counts: counts,
    mixPois: mixPois,
    labels: MIX_RULES.map(function (rule) { return rule.name; }),
  };
}

export async function fetchOpenProxy(city, ll) {
  const center = new window.AMap.LngLat(ll[0], ll[1]);
  const pack = await countNear("", city, center, 200, OPEN_TYPE);
  const n = pack.count || 0;
  return { openProxy: n >= 3 ? 100 : n >= 1 ? 80 : 30, count: n };
}

export async function fetchOpenCameras(city, targetLl, targetName) {
  const center = new window.AMap.LngLat(targetLl[0], targetLl[1]);
  const pack = await countNear("", city, center, 250, OPEN_TYPE);
  const pois = [];
  (pack.pois || []).forEach(function (poi) {
    const ll = lngLatOf(poi);
    if (!ll) return;
    const meters = poi.distance != null && Number.isFinite(+poi.distance)
      ? Math.round(+poi.distance)
      : Math.round(haversine(targetLl, ll) * 1000);
    if (meters < 18 || meters > 250) return;
    const landmark = String(targetName || "").replace(/主跨|南岸|同岸|观景平台|平台/g, "");
    if (landmark && poi.name && String(poi.name).indexOf(landmark) >= 0 && meters < 180) return;
    pois.push({
      poiId: poi.id || "",
      name: poi.name || "开阔机位",
      lnglat: ll,
      meters: meters,
      typecode: poi.typecode || "",
      isFallback: false,
    });
  });
  const buckets = [[], [], [], []];
  pois.forEach(function (poi) {
    const q = (poi.lnglat[0] >= targetLl[0] ? 1 : 0) + (poi.lnglat[1] >= targetLl[1] ? 2 : 0);
    buckets[q].push(poi);
  });
  buckets.forEach(function (list) { list.sort(function (a, b) { return a.meters - b.meters; }); });
  const picked = [];
  const seen = {};
  for (let round = 0; round < 3 && picked.length < 3; round++) {
    buckets.forEach(function (list) {
      const poi = list[round];
      if (!poi || picked.length >= 3 || seen[poi.poiId || poi.name]) return;
      seen[poi.poiId || poi.name] = true;
      picked.push(poi);
    });
  }
  if (!picked.length) {
    return { cameras: [], isFallback: true, targetName: targetName || "" };
  }
  return { cameras: picked, isFallback: false, targetName: targetName || "" };
}

async function findVisualPois(city, ll) {
  const center = new window.AMap.LngLat(ll[0], ll[1]);
  const packs = await Promise.all([
    countNear("", city, center, 450, "110100|110200|140100|190302"),
    countNear("观景平台", city, center, 400, ""),
  ]);
  const seen = new Set();
  return packs.flatMap((pack) => pack.pois).filter((poi) => {
    const key = poi.id || poi.name;
    if (!isVisualPoi(poi) || !lngLatOf(poi) || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((poi) => ({
    id: poi.id || poi.name, name: poi.name, typecode: poi.typecode || "",
    ll: lngLatOf(poi), source: "amap-js", visibility: "hint",
  })).sort((a, b) => haversine(ll, a.ll) - haversine(ll, b.ll)).slice(0, 8);
}

export async function reverseGeocode(lnglat) {
  if (!lnglat) return { district: "", township: "", businessAreas: [] };
  await plugin("Geocoder");
  return new Promise(function (resolve) {
    const geocoder = new window.AMap.Geocoder({ radius: 200, extensions: "all" });
    geocoder.getAddress(lnglat, function (status, result) {
      const geo = result && result.regeocode && result.regeocode.addressComponent;
      if (status !== "complete" || !geo) {
        resolve({ district: "", township: "", businessAreas: [] });
        return;
      }
      const areas = (geo.businessAreas || []).map(function (item) {
        return item && item.name ? item.name : "";
      }).filter(Boolean);
      resolve({
        district: geo.district || "",
        township: geo.township || "",
        businessAreas: areas,
      });
    });
  });
}

export async function fetchNearbyMerchants(city, scenes, pickIndex) {
  const out = [];
  for (let i = 0; i < (scenes || []).length; i++) {
    const scene = scenes[i];
    const at = typeof pickIndex === "function" ? pickIndex(scene) : (scene.selectedCandidate || 0);
    const cand = scene.candidates && scene.candidates[at];
    const ll = cand && cand.lnglat;
    if (!ll) continue;
    const center = new window.AMap.LngLat(ll[0], ll[1]);
    const packs = await Promise.all([
      countNear("", city, center, 300, "050100"),
      countNear("", city, center, 300, "100100"),
    ]);
    const rows = [];
    function take(pack, category) {
      (pack.pois || []).forEach(function (poi) {
        const pll = lngLatOf(poi);
        if (!pll || !poi.id) return;
        rows.push({
          name: poi.name,
          category: category,
          rating: ratingOf(poi),
          poiId: poi.id,
          bind: scene.id,
          ll: pll,
          meters: poi.distance != null ? Math.round(+poi.distance) : Math.round(haversine(ll, pll) * 1000),
        });
      });
    }
    take(packs[0], "餐饮");
    take(packs[1], "酒店");
    rows.sort(function (a, b) { return (b.rating || 0) - (a.rating || 0); });
    rows.slice(0, 2).forEach(function (row) {
      out.push({
        name: row.name,
        category: row.category,
        rating: row.rating ? row.rating.toFixed(1) : "",
        poiId: row.poiId,
        bind: row.bind,
        ll: row.ll,
        meters: row.meters,
      });
    });
  }
  return out;
}

export async function profileCandidatePoi(poi, city, indoorHint, opts) {
  return profilePoint(poi, city, indoorHint, opts);
}

// 热门点代理（estimateCrowdHot）已抽到 ./crowd.js，浏览器、MCP、CLI 共用同一份口径。

async function profilePoint(poi, city, indoorHint, opts) {
  const ll = lngLatOf(poi);
  const center = new window.AMap.LngLat(ll[0], ll[1]);
  const packs = await Promise.all([
    countNear("停车场", city, center, 300, "150900"),
    countNear("公厕", city, center, 300, "200300"),
    countNear("餐饮", city, center, 300, "050000"),
    countNear("酒店", city, center, 500, "100000"),
    fetchTradeMix(city, ll),
    fetchOpenProxy(city, ll),
    reverseGeocode(ll),
    countNear("", city, center, 500, "150500|150700"),
    ratedNear(city, center, 300),
  ]);
  const parking = packs[0];
  const toilet = packs[1];
  const food = packs[2];
  const hotel = packs[3];
  const trade = packs[4];
  const open = packs[5];
  const geoMeta = packs[6];
  const transit = packs[7];
  const rated = packs[8];
  const mix = trade.mix;
  const mixPois = trade.mixPois;
  const parkMeters = nearestMeters(ll, parking.pois || []);
  const around = [];
  function take(pack, kind, limit) {
    (pack.pois || []).slice(0, limit).forEach(function (item) {
      const itemLl = lngLatOf(item);
      if (!itemLl) return;
      around.push({
        kind: kind,
        name: item.name,
        meters: item.distance != null ? Math.round(+item.distance) : Math.round(haversine(ll, itemLl) * 1000),
        ll: itemLl,
      });
    });
  }
  take(parking, "parking", 2);
  take(food, "food", 2);
  take(toilet, "toilet", 1);
  take(hotel, "hotel", 1);
  const foodN = food.count || 0;
  const parkN = parking.count || 0;
  const wcN = toilet.count || 0;
  const hotelN = hotel.count || 0;
  const transitN = transit.count || 0;
  const ratings = (rated.pois || []).map(ratingOf).filter(function (n) { return n > 0; });
  const cap = capacityScore({
    foodN: foodN, foodRatedN: ratings.length, foodHighN: ratings.filter(function (n) { return n >= 4.3; }).length,
    hotelN: hotelN, transitN: transitN, parkN: parkN, toiletN: wcN,
  });
  const hours = hoursOf(poi);
  const rating = ratingOf(poi);
  const outdoor = publicOutdoor(poi.typecode);
  return {
    ll: ll,
    photo: photoOf(poi),
    photos: photosOf(poi),
    openHours: hours.text,
    hoursKnown: hours.known,
    phone: poi.tel || "",
    rating: rating,
    typecode: poi.typecode || "",
    typeLabel: poi.type || "",
    address: poi.address || "",
    indoor: indoorOf(poi.typecode, indoorHint),
    publicSpace: outdoor,
    crowdHot: estimateCrowdHot({
      typecode: poi.typecode, foodN: foodN, transitN: transitN, hotelN: hotelN, rating: rating,
      recallRank: opts && opts.rank != null ? opts.rank : null,
    }),
    mix: mix,
    mixCounts: trade.counts,
    mixPois: mixPois,
    geoMeta: geoMeta,
    openProxy: open.openProxy,
    aroundPois: around,
    logistics: {
      grade: gradeOf(foodN, parkN, wcN),
      parking: parkN + " 处" + (parkMeters != null ? " · " + parkMeters + "m" : ""),
      food: foodN + " 家",
      toilet: wcN + " 处",
      capacity: cap.grade,
      capacityScore: cap.score,
      capacityDims: cap.dims,
      capacityAdvice: cap.advice,
      // 有检索失败时，0 家不代表周边没有，看点面板按待核对显示
      capacityUnknown: [parking, toilet, food, hotel, transit].some(function (pack) { return pack.status === "error"; }),
      transitN: transitN,
      parkingN: parkN,
      foodN: foodN,
      toiletN: wcN,
      hotelN: hotelN,
    },
    scores: {
      fit: 70,
      route: 80,
      rep: rating ? Math.round(rating / 5 * 100) : (outdoor ? 72 : 58),
      logistics: foodN >= 8 ? 88 : foodN >= 3 ? 74 : 60,
    },
    liveCounts: true,
  };
}

function candidateFrom(poi, profile, tag) {
  return {
    id: poi.id || tag,
    name: poi.name,
    poiId: poi.id || "",
    lnglat: profile.ll,
    photo: profile.photo,
    photos: profile.photos || (profile.photo ? [profile.photo] : []),
    photoPos: "center",
    tag: tag,
    openHours: profile.openHours,
    phone: profile.phone || (profile.publicSpace ? "公共空间 · 高德未提供电话" : "高德未提供电话"),
    indoor: profile.indoor,
    publicSpace: profile.publicSpace,
    crowdHot: profile.crowdHot,
    logistics: profile.logistics,
    scores: profile.scores,
    rating: profile.rating,
    typecode: profile.typecode,
    typeLabel: profile.typeLabel,
    address: profile.address,
    mix: profile.mix,
    mixCounts: profile.mixCounts,
    mixPois: profile.mixPois,
    geoMeta: profile.geoMeta,
    aroundPois: profile.aroundPois,
    openProxy: profile.openProxy,
    hoursKnown: profile.hoursKnown,
  };
}

function fitScore(originCode, code) {
  const a = String(originCode || "");
  const b = String(code || "");
  if (a && a === b) return 96;
  if (a && b && a.slice(0, 4) === b.slice(0, 4)) return 86;
  if (a && b && a.slice(0, 2) === b.slice(0, 2)) return 74;
  return 62;
}

function inScope(poi, ctx) {
  const ll = lngLatOf(poi);
  const center = lngLatOf({ location: ctx.areaCenter });
  return ll && pointInDistrict(ll, ctx.rings) &&
    (!ctx.scopeRing || pointInRing(ll, ctx.scopeRing)) && (!center || haversine(ll, center) <= 4);
}

function searchSceneWord(word, ctx, typecode, named = false) {
  if (ctx.polygon) return searchOnce({
    city: ctx.city, citylimit: true, pageSize: 8, ...(typecode ? { type: typecode } : {}),
  }, (ps, done) => ps.searchInBounds(word, ctx.polygon, done));
  if (ctx.areaCenter && !named) return nearSearch(word, ctx.city, ctx.areaCenter, 4000, typecode);
  return searchOnce({
    city: ctx.city, citylimit: true, pageSize: 8, ...(typecode ? { type: typecode } : {}),
  }, (ps, done) => ps.search(word, done));
}

function assertPlaceAccess(pack) {
  if (pack.error && /安全密钥|INVALID_USER_KEY|USERKEY/.test(pack.error)) throw new Error(pack.error);
}

// 空间证据分映射到 0–100 的“剧情/风格契合”：地名命中 + 场景类型 + 开阔度 + 业态等客观证据越多越高。
export function fitFromEvidence(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return 60;
  return Math.max(55, Math.min(98, Math.round(60 + n * 0.45)));
}

// 真人剧与漫剧共用的“以剧找景”召回：
// - 剧本只写场景类型（河边的古桥、老式茶馆）：跳过地名直搜，按类型词 + 类目码在取景范围内召回，再用空间证据重排；
// - 剧本写明地名：先按地名核验（最多 2 个“地名命中”），不足再补“同类候选”。
async function recallByIntent(spec, ctx) {
  const intent = comicSearchIntent(spec);
  const direct = intent.generic ? { pois: [] } : await searchSceneWord(intent.place, ctx, "", true);
  assertPlaceAccess(direct);
  const nameKey = (name) => String(name || "").replace(/[\s·（）()]/g, "");
  const wanted = nameKey(intent.place);
  const supportPoi = (poi) => /停车|公厕|卫生间|售票处|游客中心|地铁站|公交站/.test(poi.name || "");
  const directRows = (direct.pois || []).filter((poi) => inScope(poi, ctx))
    .sort((a, b) => Number(nameKey(b.name) === wanted) - Number(nameKey(a.name) === wanted));
  const recognized = (poi) => {
    if (nameKey(poi.name) === wanted) return true;
    if (supportPoi(poi)) return false;
    const name = nameKey(String(poi.name || "").replace(/[（(].*$/, ""));
    return name.length >= 2 && wanted.length >= 2 && (name.includes(wanted) || wanted.includes(name));
  };
  const tagged = directRows.filter(recognized).slice(0, 2).map((poi) => ({ poi, match: "name" }));
  if (tagged.length < 3 && intent.queries.length) {
    const jobs = intent.queries.slice(0, 4).map((word) => searchSceneWord(word, ctx, ""));
    if (intent.typecode) jobs.push(searchSceneWord(intent.queries[0], ctx, intent.typecode));
    const packs = await Promise.all(jobs);
    packs.forEach((pack) => assertPlaceAccess(pack));
    const seen = new Set(tagged.map((row) => row.poi.id || row.poi.name));
    for (const poi of packs.flatMap((pack) => pack.pois)) {
      if (supportPoi(poi) || !inScope(poi, ctx) || seen.has(poi.id || poi.name)) continue;
      const byType = intent.typecode && String(poi.typecode || "").startsWith(intent.typecode);
      if (!byType && !intent.queries.some((word) => String(poi.name + " " + poi.type).includes(word))) continue;
      seen.add(poi.id || poi.name);
      tagged.push({ poi, match: "category" });
      if (tagged.length === 4) break;
    }
  }
  // 对不上场景类型时保留“待选景”，不把检索排序第一当成真实原址。
  if (!tagged.length) return { missing: spec.location, error: direct.error || "没有找到能对应场景描述的地点" };
  // 漫剧保留 4 个候选；真人剧每个候选要多做一轮排期求解，取 3 个控制检索量。
  const limit = ctx.comic ? 4 : 3;
  const candidates = await Promise.all(tagged.slice(0, limit).map(({ poi, match }, rank) =>
    buildComicCandidate(poi, match, ctx, spec, match === "name" ? "地名命中" : "同类候选", rank)));
  // 用高德查回来的开阔度、业态、实景图、承接度重排：第一个就是系统推荐的景
  const rows = candidates.map((cand, i) => ({ cand, i, evidence: spatialCandidateEvidence(cand, intent, null) }))
    .sort((a, b) => b.evidence.score - a.evidence.score || a.i - b.i);
  const ranked = rows.map((row) => row.cand);
  if (!ctx.comic) {
    // 真人剧的联合选点吃 scores 四维：契合度来自空间证据，顺路度按与推荐首选的距离折算（不再硬写 94）
    const head = ranked[0] && ranked[0].lnglat;
    rows.forEach((row) => {
      row.cand.scores = Object.assign({}, row.cand.scores, {
        fit: fitFromEvidence(row.evidence.score),
        route: head && row.cand.lnglat
          ? Math.max(40, 100 - Math.round(haversine(head, row.cand.lnglat) * 1000 / 40))
          : ((row.cand.scores && row.cand.scores.route) || 80),
      });
    });
  }
  // 雨天预案：优先挑室内候选，没有则退回首选
  const firstIndoor = ranked.findIndex((cand) => cand.indoor);
  return { spec, candidates: ranked, rainCandidate: ctx.comic ? 0 : (firstIndoor >= 0 ? firstIndoor : 0), intent };
}

async function buildComicCandidate(poi, match, ctx, spec, tag, rank) {
  const ll = lngLatOf(poi);
  const [profile, visualPois, cameras] = await Promise.all([
    profilePoint(poi, ctx.city, spec.indoorHint, { rank: rank == null ? null : rank }), findVisualPois(ctx.city, ll),
    indoorOf(poi.typecode, spec.indoorHint) ? Promise.resolve({ cameras: [] }) : fetchOpenCameras(ctx.city, ll, poi.name),
  ]);
  return {
    ...candidateFrom(poi, profile, tag),
    recallMatch: match, visualPois, openCameras: cameras.cameras,
    targetName: poi.name, targetLnglat: ll, source: "amap-js",
  };
}

// 以当前选中的景为“原型”，在 2.5 公里内找业态构成最接近、更好拍的同类地点。相似度是 500m 六类业态向量的余弦。
export async function findStyleSubstitutes(city, scene, origin, ctx) {
  if (!origin || !origin.lnglat) return { subs: [], error: "原型没有坐标" };
  const intent = scene.comicIntent || comicSearchIntent({
    location: scene.matchKey || scene.name, title: scene.name, excerpt: scene.beat || scene.mood, indoorHint: !!origin.indoor,
  });
  const center = new window.AMap.LngLat(origin.lnglat[0], origin.lnglat[1]);
  const typeWord = String(origin.typeLabel || "").split(";").pop();
  const words = [typeWord].concat(intent.queries.slice(0, 2)).filter((w, i, a) => w && a.indexOf(w) === i);
  const packs = await Promise.all(words.map((w) => nearSearch(w, city, center, 2500, "")));
  packs.forEach((pack) => assertPlaceAccess(pack));
  const rings = (ctx && ctx.rings) || [];
  const seen = new Set([origin.poiId]);
  const pois = [];
  packs.flatMap((pack) => pack.pois).forEach((poi) => {
    const ll = lngLatOf(poi);
    if (!ll || !poi.id || seen.has(poi.id)) return;
    if (/停车|公厕|卫生间|售票处|游客中心|地铁站|公交站/.test(poi.name || "")) return;
    if (rings.length && !pointInDistrict(ll, rings)) return;
    seen.add(poi.id);
    pois.push(poi);
  });
  const picked = pois.slice(0, 5);
  const spec = { indoorHint: !!origin.indoor };
  const cands = await Promise.all(picked.map((poi) => buildComicCandidate(poi, "category", { city }, spec, "同风貌平替")));
  const subs = cands.map((cand) => {
    const cosine = styleCosine(origin.mix, cand.mix);
    return { cand, cosine, evidence: spatialCandidateEvidence(cand, intent, null) };
  }).filter((row) => row.cosine == null || row.cosine >= 0.6)
    .sort((a, b) => (b.cosine || 0) - (a.cosine || 0) || b.evidence.score - a.evidence.score).slice(0, 3);
  subs.forEach((row) => {
    row.cand.tag = "同风貌平替" + (row.cosine == null ? "" : " · 业态相似 " + Math.round(row.cosine * 100) + "%");
    row.cand.styleCosine = row.cosine;
  });
  return { subs, error: pois.length ? "" : "2.5 公里内没有返回同类地点" };
}

// 召回分流：漫剧始终按场景意图召回；真人剧在“只写场景类型”时同样走意图召回（以剧找景），
// 写明地名时先按地名核验 + 邻近同类备选，核验不到再退回意图召回。
export async function recallOne(spec, ctx) {
  if (ctx.comic) return recallByIntent(spec, ctx);
  const intent = comicSearchIntent(spec);
  if (intent.generic) return recallByIntent(spec, ctx);
  const named = await recallByName(spec, ctx);
  if (!named.missing || !intent.hasTypeWord) return named;
  const byType = await recallByIntent(spec, ctx);
  return byType.missing ? named : byType;
}

async function recallByName(spec, ctx) {
  const city = ctx.city;
  let found;
  if (ctx.polygon) {
    found = await boundsSearch(spec.location, city, ctx.polygon);
  } else if (ctx.areaCenter) {
    found = await nearSearch(spec.location, city, ctx.areaCenter, 4000, "");
  } else {
    found = await textSearch(spec.location, city);
  }
  if (found.error && /安全密钥/.test(found.error)) {
    const err = new Error(found.error);
    err.code = "SCODE";
    throw err;
  }
  const pois = (found.pois || []).filter(function (poi) { return lngLatOf(poi); });
  const inside = ctx.rings && ctx.rings.length
    ? pois.filter(function (poi) { return pointInDistrict(lngLatOf(poi), ctx.rings); })
    : pois;
  const pool = inside.length ? inside : [];
  if (!pool.length) return { missing: spec.location, error: found.error || "没有落在目标城市边界内的地点" };
  const origin = pool[0];
  const originLl = lngLatOf(origin);
  const word = String(origin.type || spec.location).split(";").pop() || spec.location;
  const near = await nearSearch(word, city, new window.AMap.LngLat(originLl[0], originLl[1]), 2000, origin.typecode || "");
  const alts = (near.pois || []).filter(function (poi) {
    return poi.id !== origin.id && lngLatOf(poi) && (!ctx.rings || !ctx.rings.length || pointInDistrict(lngLatOf(poi), ctx.rings));
  }).slice(0, 2);
  const picked = [origin].concat(alts);
  const profiles = [];
  for (let i = 0; i < picked.length; i++) {
    if (ctx.onProgress) ctx.onProgress(spec.location + " · 周边 " + (i + 1) + "/" + picked.length);
    profiles.push(await profilePoint(picked[i], city, spec.indoorHint, { rank: i }));
  }
  const intent = comicSearchIntent(spec);
  const candidates = picked.map(function (poi, i) {
    const cand = candidateFrom(poi, profiles[i], i === 0 ? "地名命中" : "同类邻近");
    cand.recallMatch = i === 0 ? "name" : "category";
    // 契合度由空间证据（地名命中 / 类目 / 开阔度 / 业态 / 承接度）折算，并与类目码相近度取较大者，不再硬写 94
    const evidence = spatialCandidateEvidence(cand, intent, null).score;
    cand.scores.fit = Math.max(fitFromEvidence(evidence), i === 0 ? 0 : fitScore(origin.typecode, poi.typecode));
    const meters = i === 0 ? 0 : Math.round(haversine(originLl, cand.lnglat) * 1000);
    cand.scores.route = Math.max(40, 100 - Math.round(meters / 40));
    return cand;
  });
  let rainIdx = 0;
  candidates.forEach(function (cand, i) {
    if (cand.indoor) rainIdx = i;
  });
  if (!candidates[rainIdx] || !candidates[rainIdx].indoor) rainIdx = 0;
  const firstIndoor = candidates.findIndex(function (cand) { return cand.indoor; });
  if (firstIndoor >= 0) rainIdx = firstIndoor;
  return {
    spec: spec,
    origin: origin,
    candidates: candidates,
    rainCandidate: rainIdx,
    intent: intent,
    unverified: inside.length === 0,
  };
}

export async function buildScenesFromScript(specs, ctx) {
  const scenes = [];
  const missing = [];
  for (let i = 0; i < specs.length; i++) {
    if (ctx.onProgress) ctx.onProgress("地点检索 " + (i + 1) + "/" + specs.length + " · " + specs[i].location);
    const pack = await recallOne(specs[i], ctx);
    if (pack.missing) {
      missing.push(pack.missing);
      if (ctx.keepPending) scenes.push(pendingSceneFromSpec(specs[i], i));
      continue;
    }
    const spec = pack.spec || specs[i];
    const origin = pack.candidates[0];
    const scene = {
      id: "live-" + (i + 1) + "-" + String(origin.poiId || i).slice(-6),
      scriptNo: scenes.length + 1,
      no: scenes.length + 1,
      live: true,
      matchKey: spec.location,
      scriptOrder: "原第 " + (scenes.length + 1) + " 幕",
      name: origin.name,
      poiId: origin.poiId,
      typecode: origin.typecode,
      typecodeLabel: origin.typeLabel,
      storyTime: spec.storyTime,
      time: spec.storyTime,
      light: spec.slot === "dawn" ? "清晨光影" : spec.slot === "dusk" ? "黄昏光影" : spec.slot === "night" ? "夜景" : "日间",
      slot: spec.slot,
      dur: spec.slot === "dusk" || spec.slot === "dawn" ? 0.45 : 0.7,
      color: COLORS[scenes.length % COLORS.length],
      photo: origin.photo,
      status: "可拍",
      openHours: origin.openHours,
      phone: origin.phone,
      crowdHot: origin.crowdHot,
      targetName: origin.name,
      targetLnglat: origin.lnglat.slice(),
      logistics: origin.logistics,
      continuity: { dist: "", walk: "", tone: origin.typeLabel || "", pass: true },
      mood: spec.excerpt || spec.title,
      beat: spec.excerpt || spec.title,
      transition: spec.transition || "",
      comicIntent: pack.intent || null,
      shortLabel: "原" + (scenes.length + 1),
      selectedCandidate: 0,
      rainCandidate: pack.rainCandidate,
      candidates: pack.candidates,
      geoMeta: origin.geoMeta || { district: "", township: "", businessAreas: [] },
      openCameras: [],
      cameraFallback: !!origin.indoor,
      queriedAt: new Date().toISOString(),
    };
    if (ctx.comic || Array.isArray(origin.openCameras)) {
      // 意图召回的候选已经带着周边开阔机位，不再重复检索
      scene.openCameras = origin.openCameras || [];
      scene.cameraFallback = !scene.openCameras.length;
    } else if (!origin.indoor && origin.lnglat) {
      if (ctx.onProgress) ctx.onProgress(spec.location + " · 开阔机位");
      const cams = await fetchOpenCameras(ctx.city, origin.lnglat, origin.name);
      scene.openCameras = cams.cameras;
      scene.cameraFallback = cams.isFallback;
    }
    scenes.push(scene);
  }
  scenes.forEach(function (scene, idx) {
    if (!idx) {
      scene.continuity = { dist: "首镜", walk: "", tone: scene.typecodeLabel || "", pass: true };
      return;
    }
    const previous = scenes[idx - 1].candidates[0];
    const current = scene.candidates[0];
    if (!previous || !current) {
      scene.continuity = { dist: "待选景", walk: "", tone: "", pass: null };
      return;
    }
    const prev = previous.lnglat;
    const km = haversine(prev, current.lnglat);
    scene.continuity = {
      dist: "距上镜 " + km.toFixed(1) + " km",
      walk: km < 1.2 ? "步行约 " + Math.max(6, Math.round(km / 0.075)) + " 分" : "车程约 " + Math.max(4, Math.round(km / 0.32)) + " 分",
      tone: scene.typecodeLabel || "",
      pass: km <= 8,
      warnDist: km > 8 ? km.toFixed(1) + " km" : "",
    };
  });
  scenes.forEach(function (scene, idx) {
    const prev = idx ? scenes[idx - 1].candidates[0] : null;
    scene.beat = scene.beat || scene.mood || "";
    scene.candidates.forEach(function (cand) {
      cand.comicParts = comicScoreParts(cand, scene, prev);
      cand.comicScore = comicCandidateScore(cand, scene, null, prev);
    });
    if (!ctx.comic && (!scene.landmarks || !scene.landmarks.length)) scene.landmarks = landmarksOf(scene, scene.candidates[0]);
  });
  return { scenes: scenes, missing: missing, queriedAt: new Date().toISOString() };
}

function isRealPoiId(id) {
  return !!(id && id !== "—" && String(id).indexOf("DEMO") !== 0);
}

function pickVerifiedPoi(pois, hintLl, used, keyword) {
  const key = String(keyword || "").replace(/\s/g, "");
  let best = null;
  let bestScore = -1;
  (pois || []).forEach(function (item) {
    if (!item || !item.id || used[item.id] || !lngLatOf(item)) return;
    const name = String(item.name || "");
    let nameHit = 0;
    if (key && (name.indexOf(key) >= 0 || key.indexOf(name) >= 0)) nameHit = 3;
    else {
      for (let i = 0; i < key.length - 1; i++) {
        const slice = key.slice(i, i + 2);
        if (name.indexOf(slice) >= 0) nameHit = Math.max(nameHit, 2);
      }
    }
    if (nameHit < 2) return;
    const meters = hintLl ? haversine(hintLl, lngLatOf(item)) * 1000 : 0;
    const score = nameHit * 10000 - meters;
    if (score > bestScore) { bestScore = score; best = item; }
  });
  return best;
}

export async function enrichSeedScenes(scenes, city) {
  for (let i = 0; i < (scenes || []).length; i++) {
    const scene = scenes[i];
    if (!scene || scene.live) continue;
    const cands = scene.candidates || [];
    const used = {};
    const matched = {};
    cands.forEach(function (cand) {
      if (cand && isRealPoiId(cand.poiId)) used[cand.poiId] = true;
    });
    for (let c = 0; c < cands.length; c++) {
      const cand = cands[c];
      if (!cand || isRealPoiId(cand.poiId) || !cand.name) continue;
      const keyword = String(cand.name).split("·")[0].trim();
      const found = await textSearch(keyword, city);
      const poi = pickVerifiedPoi(found.pois, cand.lnglat, used, keyword);
      if (!poi) continue;
      used[poi.id] = true;
      cand.poiId = poi.id;
      cand.lnglat = lngLatOf(poi);
      cand.verifiedName = poi.name || keyword;
      matched[c] = poi;
      if (!isRealPoiId(scene.poiId) && c === (scene.selectedCandidate || 0)) scene.poiId = poi.id;
    }
    const anchor = cands[scene.selectedCandidate || 0] || cands[0];
    if (!anchor || !anchor.lnglat) continue;
    // 命中真实 POI 的主候选：用真实周边数据（四维承接、多张图）替换样例示意值。业态向量保留样例，保证演示的风貌跳变场景稳定。
    const anchorPoi = matched[scene.selectedCandidate || 0] || matched[0];
    if (anchorPoi && !anchor.liveCounts) {
      try {
        const profile = await profilePoint(anchorPoi, city, !!anchor.indoor);
        anchor.logistics = profile.logistics;
        anchor.photos = profile.photos;
        if (profile.photo) anchor.photo = profile.photo;
        anchor.openHours = profile.openHours;
        anchor.hoursKnown = profile.hoursKnown;
        anchor.rating = profile.rating;
        anchor.liveCounts = true;
        anchor.source = "amap-js";
      } catch (err) { /* 高德没返回就保留样例数据 */ }
    }
    if (!anchor.mix || !anchor.mix.length) {
      const trade = await fetchTradeMix(city, anchor.lnglat);
      anchor.mix = trade.mix;
      anchor.mixCounts = trade.counts;
      anchor.mixPois = trade.mixPois;
      scene.mix = trade.mix;
    }
    if (!scene.geoMeta || !scene.geoMeta.district) {
      scene.geoMeta = await reverseGeocode(anchor.lnglat);
      anchor.geoMeta = scene.geoMeta;
    }
    if ((!scene.openCameras || !scene.openCameras.length) && !anchor.indoor) {
      const cams = await fetchOpenCameras(city, scene.targetLnglat || anchor.lnglat, scene.targetName || anchor.name);
      scene.openCameras = cams.cameras;
      scene.cameraFallback = cams.isFallback;
    }
  }
  scenes.forEach(function (scene, idx) {
    const prevScene = idx ? scenes[idx - 1] : null;
    const prev = prevScene && prevScene.candidates[prevScene.selectedCandidate || 0];
    scene.candidates.forEach(function (cand) {
      if (cand.comicOnly || !cand.mix || !cand.mix.length) return;
      cand.comicParts = comicScoreParts(cand, scene, prev);
      cand.comicScore = comicCandidateScore(cand, scene, null, prev);
    });
    if (!scene.landmarks || !scene.landmarks.length) scene.landmarks = landmarksOf(scene, scene.candidates[scene.selectedCandidate || 0]);
  });
  return scenes;
}

export async function geocodeInCity(city, address) {
  if (!address) return null;
  await plugin("Geocoder");
  return new Promise(function (resolve) {
    const geocoder = new window.AMap.Geocoder({ city: city });
    geocoder.getLocation(address, function (status, result) {
      const geo = result && result.geocodes && result.geocodes[0];
      if (status !== "complete" || !geo || !geo.location) { resolve(null); return; }
      resolve({
        lnglat: [geo.location.lng, geo.location.lat],
        adcode: geo.adcode || "",
        formatted: geo.formattedAddress || address,
      });
    });
  });
}
