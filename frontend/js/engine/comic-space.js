// 漫剧空间证据：只把高德能给出的事实（POI、业态、开阔度、太阳几何、步行耗时、承接度）编译成可用的选景判断与画面 Prompt。
// 事实（anchors）与画面补全（fills）分开记录，界面上用不同标签展示。

const WATERSIDE = /滨水|沿江|江岸|河岸|湖边|水边|码头|看江|望江|临江|海边|海滨|河畔|江畔/;

// [场景词, 高德检索词, 高德类目码（不确定的留空，只靠检索词）, 类目标签, 是否室内]
const SCENE_TYPES = [
  [/书店|书铺|书局/, ["书店", "旧书店"], "060405", "书店", true],
  [/茶馆|茶楼|茶座|茶社/, ["茶馆", "茶楼"], "050300", "茶馆", true],
  [/咖啡/, ["咖啡馆"], "050500", "咖啡馆", true],
  [/酒馆|酒吧|清吧|小酒|爵士/, ["酒吧", "酒馆", "清吧"], "", "酒吧", true],
  [/戏院|戏楼|剧院|剧场|影院|电影院/, ["戏楼", "剧院", "影剧院"], "", "剧院", true],
  [/图书馆/, ["图书馆"], "140500", "图书馆", true],
  [/博物馆|展馆|美术馆|纪念馆/, ["博物馆", "美术馆", "纪念馆"], "140100", "文化场馆", true],
  [/餐厅|饭馆|饭店|酒家|面馆|小吃|食堂|馆子/, ["老字号", "餐厅", "面馆"], "050000", "餐饮", true],
  [/旅馆|招待所|客栈|酒店|民宿/, ["旅馆", "客栈", "酒店"], "100000", "住宿", true],
  [/学校|校园|教室|操场|大学|中学/, ["学校", "中学", "大学"], "141200", "校园", false],
  [/天桥|过街/, ["人行天桥", "天桥"], "", "天桥", false],
  [/桥/, ["桥", "古桥"], "190302", "桥梁", false],
  [/码头|渡口/, ["码头", "渡口"], "150501", "码头", false],
  [/灯塔|海边|海滨|沙滩|海岸|栈桥/, ["海滨", "灯塔", "海滩"], "", "海滨", false],
  [/步道|江岸|河岸|江边|滨江|滨水|湖边/, ["滨水步道", "滨江公园", "观景平台"], "110101", "滨水公共空间", false],
  [/夜市|集市|菜市场|市集|早市|农贸/, ["夜市", "菜市场", "农贸市场"], "", "市集", false],
  [/老厂房|厂房|工厂|仓库|文创园|创意园|工业/, ["文创园", "创意园", "老厂房"], "", "工业风貌", false],
  [/寺|庙|道观|教堂|祠堂|宗祠/, ["寺庙", "道观", "古寺"], "", "宗教古迹", false],
  [/园林|庭院|花园/, ["古典园林", "园林"], "", "园林", false],
  [/古城墙|城墙|城楼|钟楼|鼓楼|牌坊|塔/, ["古城墙", "城楼", "钟楼", "牌坊"], "", "古迹", false],
  [/火车站|车站|站台|地铁站|老站/, ["火车站", "老车站"], "150200", "车站", false],
  [/四合院|院落|院子|民居|老宅|宅院/, ["古民居", "老宅", "四合院"], "", "老宅院落", false],
  [/公园|广场/, ["公园", "广场"], "110100", "公园广场", false],
  [/巷|老街|古街|骑楼|弄堂|胡同|里弄|石库门|街区/, ["历史街区", "老街", "古巷"], "110200", "历史街巷", false],
  [/天台|露台|观景/, ["观景平台", "露台"], "", "观景空间", false],
];

const GENERIC_NOUN = "书店|书铺|茶馆|茶楼|咖啡馆|酒吧|酒馆|剧院|戏楼|桥|天桥|老街|街巷|巷子|胡同|弄堂|天台|露台|码头|步道|广场|公园|夜市|菜市场|学校|车站|寺庙|老厂房|园林|水巷|古城墙|城墙";
const GENERIC_RE = new RegExp("^(?:一间|一座|一条|一处|一段|一个|潮湿的?|复古的?|老式|旧|古|昏暗的?|狭窄的?|江边的?|河边的?|湖边的?|老城|无人|窄巷|小){0,5}(?:" + GENERIC_NOUN + ")$");

function unique(list) {
  const seen = new Set();
  return list.filter((item) => {
    const key = String(item || "").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function comicSearchIntent(spec) {
  const place = String(spec.location || "").trim();
  const text = [spec.title, place, spec.excerpt].join(" ");
  const row = SCENE_TYPES.find((entry) => entry[0].test(place)) || SCENE_TYPES.find((entry) => entry[0].test(text));
  const keywords = unique((spec.searchKeywords || []).map((word) => String(word).trim().slice(0, 12))).slice(0, 4);
  const hasTypeWord = !!row;
  return {
    place,
    generic: GENERIC_RE.test(place),
    queries: unique(keywords.concat(row ? row[1] : [])),
    keywords,
    moodTags: (spec.moodTags || []).slice(0, 5),
    typecode: row ? row[2] : "",
    label: row ? row[3] : (keywords[0] || ""),
    hasTypeWord,
    waterside: WATERSIDE.test(text),
    historic: /复古|老街|旧城|古桥|古街|古巷|老城|古城|骑楼|历史|石库门|怀旧|民国|九十年代|90年代/.test(text),
    modern: /现代|摩天|玻璃幕墙|赛博|CBD|科技|未来/.test(text),
    indoor: (!!spec.indoorHint || !!(row && row[4])) && !/外景|室外|露台/.test(text),
  };
}

const NON_VISUAL = /停车|公厕|卫生间|写字楼|棋牌|网吧|足浴|出入口|交叉口|路口|公交|地铁|快餐|便利店/;
const VISUAL_NAME = /古迹|历史|城墙|城楼|钟楼|牌坊|骑楼|灯塔|寺|塔|博物馆|美术馆|纪念馆|桥|观景|步道|公园|江岸|河岸|湖岸|码头|历史街区|古街|天际线|园林|戏楼|剧院|夜市|胡同|弄堂|老街|教堂|车站/;
export function isVisualPoi(poi) {
  const name = String(poi && poi.name || "");
  const code = String(poi && poi.typecode || "");
  if (!name || NON_VISUAL.test(name) || /^(050|06|07|10|12|15[0-4]|20)/.test(code)) return false;
  return VISUAL_NAME.test(name) || /^(110[12]|1401|190302)/.test(code);
}

// ---------------------------------------------------------------- 业态与风貌
export const TRADE_LABELS = ["咖啡茶饮", "餐饮街区", "公园风景", "商务写字楼", "住宅小区", "文化场馆"];
export const STYLE_JUMP = 0.7;
const PENALTY_NAME = /棋牌|麻将|网吧|足浴|按摩|洗浴|写字楼|商务中心|商务楼/;

export function styleCosine(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || !a.length || a.length !== b.length) return null;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (!na || !nb) return null;
  return dot / Math.sqrt(na * nb);
}

function mixTotal(mix) {
  return (mix || []).reduce((n, v) => n + (Number(v) || 0), 0);
}

function hasMix(mix) {
  return Array.isArray(mix) && mix.length >= 6 && mixTotal(mix) > 0;
}

function heritageShare(mix) {
  return (mix[0] || 0) + (mix[1] || 0) + (mix[2] || 0) + (mix[5] || 0);
}

// 餐饮、咖啡、公园、文化场馆在周边业态里的占比；没有数据返回 null
export function heritagePercent(mix) {
  return hasMix(mix) ? Math.round(heritageShare(mix) / mixTotal(mix) * 100) : null;
}

// 业态向量翻译成画面里的街区风貌词（只是把高德统计到的比例说成人话，不发明建筑年代）
export function tradeTone(mix) {
  if (!hasMix(mix)) return null;
  const rows = [
    [mix[1], "密集餐饮门店与招牌烟火气", "dense local restaurants and lively signboard storefronts"],
    [mix[0], "咖啡茶饮小店，生活化的文艺街角", "small cafes and tea shops, a lived-in artsy street corner"],
    [mix[2], "绿化和水岸，空间开敞", "greenery and waterfront, open airy space"],
    [mix[5], "博物馆/美术馆等文化场馆立面，人文氛围", "cultural venues such as museums and galleries, calm civic atmosphere"],
    [mix[4], "居民楼与晾晒的生活痕迹", "residential blocks with everyday living traces"],
    [mix[3], "现代办公楼背景", "modern office towers in the background"],
  ].sort((a, b) => b[0] - a[0]);
  const top = rows.filter((row) => row[0] >= 18).slice(0, 2);
  if (!top.length) return null;
  return { zh: top.map((row) => row[1]).join("；"), en: top.map((row) => row[2]).join("; "), share: top.map((row) => row[0]) };
}

function weatherWords(weather) {
  const text = String(weather || "");
  if (!text || /待查|未返回/.test(text)) return null;
  if (/雨/.test(text)) return { zh: text + "，路面潮湿反光，空气透视增强", en: "after rain, wet reflective pavement, stronger atmospheric perspective" };
  if (/雪/.test(text)) return { zh: text + "，地面与屋檐有薄雪，天光发白", en: "light snow on ground and eaves, pale diffuse sky" };
  if (/雾|霾/.test(text)) return { zh: text + "，远景被雾气吞没，层次分明", en: "misty air, distant layers fading into haze" };
  if (/阴|云/.test(text)) return { zh: text + "，柔和漫射光，投影很弱", en: "overcast soft diffuse light with weak shadows" };
  if (/晴/.test(text)) return { zh: text + "，光线干脆，投影清晰", en: "clear sky with crisp directional light and defined shadows" };
  return { zh: text, en: "" };
}

// ---------------------------------------------------------------- 文旅剧后承接度（四维，满分 100）
// 观众看完漫剧到现场：能不能吃、能不能住、怎么到、车和厕所在哪。数据全部来自高德周边检索。
export const CAPACITY_DIMS = [
  { key: "food", label: "餐饮", max: 30 },
  { key: "stay", label: "住宿", max: 20 },
  { key: "transit", label: "公共交通", max: 25 },
  { key: "service", label: "停车与公厕", max: 25 },
];

function scaled(n, full, max) {
  return Math.round(Math.min(1, Math.max(0, n / full)) * max);
}

// inputs: { foodN, foodRatedN, foodHighN, hotelN, transitN, parkN, toiletN }
// 餐饮 = 密度（300m 内家数）20 分 + 高分占比（评分≥4.3 的占比）10 分；缺评分数据时高分占比给一半，不凭空拉高或压低
export function capacityScore(inputs) {
  const i = inputs || {};
  const foodN = Number(i.foodN) || 0;
  const rated = Number(i.foodRatedN) || 0;
  const high = Number(i.foodHighN) || 0;
  const share = rated >= 3 ? high / rated : null;
  const foodScore = scaled(foodN, 12, 20) + (foodN === 0 ? 0 : share == null ? 5 : Math.round(share * 10));
  const dims = [
    { key: "food", score: foodScore, text: foodN + " 家餐饮（300m）" + (share == null ? "" : " · 高分(≥4.3)占 " + Math.round(share * 100) + "%") },
    { key: "stay", score: scaled(Number(i.hotelN) || 0, 4, 20), text: (Number(i.hotelN) || 0) + " 家住宿（500m）" },
    { key: "transit", score: scaled(Number(i.transitN) || 0, 4, 25), text: (Number(i.transitN) || 0) + " 个公交/地铁站（500m）" },
    {
      key: "service",
      score: ((Number(i.parkN) || 0) >= 1 ? 13 : 0) + ((Number(i.toiletN) || 0) >= 1 ? 12 : 0),
      text: (Number(i.parkN) || 0) + " 处停车场 · " + (Number(i.toiletN) || 0) + " 处公厕（300m）",
    },
  ].map((row, idx) => Object.assign({}, CAPACITY_DIMS[idx], row, { score: Math.min(CAPACITY_DIMS[idx].max, row.score) }));
  const score = dims.reduce((n, row) => n + row.score, 0);
  const grade = score >= 80 ? "A+" : score >= 65 ? "A" : score >= 50 ? "B+" : score >= 35 ? "B" : "C";
  return { score, grade, dims, advice: capacityAdvice(dims, i) };
}

// 给文旅部门/运营的导流建议：说清楚哪一维短板、怎么补，而不是只给一个字母
export function capacityAdvice(dims, inputs) {
  const i = inputs || {};
  const by = {};
  (dims || []).forEach((row) => { by[row.key] = row; });
  const weak = (key) => by[key] && by[key].score / by[key].max < 0.4;
  const tips = [];
  if (weak("food")) tips.push("餐饮偏少或口碑一般：联动相邻街区的高分餐馆，做“剧中同款”打卡套餐");
  if (weak("transit")) tips.push("公共交通不便：打卡页写明地铁/公交换乘与步行路线，节假日加开接驳");
  if (weak("stay")) tips.push("500m 内住宿少：主推半日游，过夜客流导向邻近街区住宿");
  if (by.service && (Number(i.parkN) || 0) < 1) tips.push("附近没有停车场：提示自驾游客的最近停车点，避免占用巷道");
  if (by.service && (Number(i.toiletN) || 0) < 1) tips.push("附近没有公厕：在打卡页标注最近公厕");
  if (!tips.length && dims && dims.length && dims.every((row) => row.score / row.max >= 0.6)) {
    tips.push("剧后承接充足：可作为主打卡点，配套夜游/团购等文旅产品");
  }
  return tips.slice(0, 3);
}

// ---------------------------------------------------------------- 选景证据与排序
function capacityPoints(logi) {
  const cap = String((logi && logi.capacity) || "");
  if (cap.indexOf("A+") >= 0) return { points: 8, text: "承接 A+" };
  if (cap.indexOf("A") === 0) return { points: 6, text: "承接 A" };
  if (cap.indexOf("B") === 0) return { points: 2, text: "承接 " + cap };
  if (cap.indexOf("C") === 0) return { points: -4, text: "周边承接偏弱" };
  return { points: 0, text: "" };
}

export function spatialCandidateEvidence(cand, intent, route) {
  const a = intent || {};
  const name = [cand.name, cand.typeLabel].join(" ");
  const marks = (cand.visualPois || []).filter(isVisualPoi);
  const parts = [];
  const risks = [];
  let score = 0;
  if (cand.recallMatch === "name") { score += 40; parts.push("地名命中"); }
  if (cand.recallMatch === "category" || cand.plotCategoryMatch) { score += 25; parts.push("命中场景类型"); }
  if (a.indoor && cand.indoor) { score += 8; parts.push("室内类目"); }
  if (a.indoor && !cand.indoor) { score -= 20; parts.push("可能不满足室内戏"); }
  if (a.historic && /历史|古|老街|古迹|骑楼/.test(name + " " + marks.map((poi) => poi.name).join(" "))) {
    score += 12; parts.push("附近有历史风貌线索");
  }
  if (a.waterside && /江|河|滨水|湖|水岸|码头|海/.test(name + " " + marks.map((poi) => poi.name).join(" "))) {
    score += 12; parts.push("附近有滨水线索");
  }
  if (marks.length) { score += Math.min(12, marks.length * 3); parts.push(marks.length + " 个地图地标线索"); }
  if ((cand.openCameras || []).length) { score += 8; parts.push("有周边机位线索"); }

  // 下面几项用的是 profilePoint 已经查回来的高德数据；样例没有这些字段时不加分也不扣分
  if (!cand.indoor && Number.isFinite(cand.openProxy)) {
    if (cand.openProxy >= 100) { score += 10; parts.push("200m 内水岸/桥/广场齐全，构图开阔"); }
    else if (cand.openProxy >= 80) { score += 5; parts.push("周边有开阔机位"); }
    else if (cand.openProxy <= 30) { score -= 6; risks.push("200m 内没有开阔类地点，机位受限"); }
  }
  if (PENALTY_NAME.test(name)) {
    score -= 22; risks.push("名称像棋牌/写字楼等非出片业态");
  }
  if (hasMix(cand.mix)) {
    const total = mixTotal(cand.mix) || 100;
    const heritage = Math.round(heritageShare(cand.mix) / total * 100);
    const office = Math.round((cand.mix[3] || 0) / total * 100);
    if (a.modern) {
      if (office >= 25) { score += 6; parts.push("写字楼占 " + office + "%，现代感足"); }
    } else if (a.historic && office >= 30) {
      score -= 14; risks.push("500m 内写字楼占 " + office + "%，不像老街");
    } else if (office >= 40) {
      score -= 8; risks.push("500m 内写字楼占 " + office + "%");
    }
    if (!a.modern && heritage >= 60) { score += 8; parts.push("500m 风貌业态纯 " + heritage + "%"); }
  }
  if (cand.photo) { score += 4; parts.push("有高德实景图"); }
  const cap = capacityPoints(cand.logistics);
  if (cap.points) { score += cap.points; if (cap.points > 0) parts.push(cap.text); else risks.push(cap.text); }
  if (route && route.status === "ok") {
    score += route.minutes <= 15 ? 15 : route.minutes <= 25 ? 4 : -15;
    parts.push("高德步行 " + route.minutes + " 分钟");
    if (route.minutes > 25) risks.push("步行超过 25 分钟");
  }
  return {
    score,
    parts: parts.length ? parts : ["候选地点 · 待核对剧情要求"],
    tags: parts.slice(0, 3),
    risks,
  };
}

// ---------------------------------------------------------------- 方位与光影
function deltaFor(heading, bearing) {
  return ((bearing - heading + 540) % 360) - 180;
}

function angDiff(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

export function screenSideFor(heading, bearing) {
  const delta = deltaFor(heading, bearing);
  return Math.abs(delta) <= 16 ? "画面中央" : delta < 0 ? "画面左侧" : "画面右侧";
}

export function spaceLight(heading, sun, indoor) {
  if (indoor || !sun || !Number.isFinite(sun.alt) || !Number.isFinite(sun.az)) return "";
  if (sun.alt < -6) return "夜景，天空为深冷色";
  if (sun.alt < 0) return "蓝调时段，低亮度冷色天光";
  const angle = deltaFor(heading, sun.az);
  const abs = Math.abs(angle);
  const side = angle < 0 ? "左" : "右";
  const height = sun.alt <= 18 ? "低角度" : sun.alt < 45 ? "斜上方" : "高角度";
  if (abs < 45) return height + (abs < 12 ? "正前方" : side + "前方") + "逆光";
  if (abs < 135) return height + side + "侧光";
  return height + (abs > 168 ? "正后方" : side + "后方") + "来光，朝镜头的表面受光";
}

function spaceLightEn(heading, sun, indoor) {
  if (indoor || !sun || !Number.isFinite(sun.alt) || !Number.isFinite(sun.az)) return "";
  if (sun.alt < -6) return "night scene, deep cool sky, warm practical lights";
  if (sun.alt < 0) return "blue hour, dim cool skylight with a thin warm horizon";
  const angle = deltaFor(heading, sun.az);
  const abs = Math.abs(angle);
  const side = angle < 0 ? "left" : "right";
  const low = sun.alt <= 18 ? "low-angle " : "";
  if (abs < 45) return low + "backlight from front " + side + ", subject rim-lit, long shadows toward camera";
  if (abs < 135) return low + "side light from the " + side + ", walls split into light and shade";
  return low + "front light from behind the camera, facades fully lit";
}

// 剧本写的时段和日期、坐标算出来的太阳对不对得上
export function slotSunMismatch(slot, sun) {
  if (!sun || !Number.isFinite(sun.alt)) return "";
  const alt = sun.alt;
  if ((slot === "dusk" || slot === "dawn") && (alt > 28 || alt < -8)) {
    return "剧本写" + (slot === "dusk" ? "黄昏" : "清晨") + "，但这个时刻太阳高度角是 " + alt.toFixed(0) + "°，不是低角度逆光";
  }
  if (slot === "night" && alt > -4) return "剧本写夜景，但这个时刻太阳高度角仍有 " + alt.toFixed(0) + "°，天还没黑";
  if (slot === "wide" && alt < 5) return "剧本写白天，但这个时刻太阳高度角只有 " + alt.toFixed(0) + "°";
  return "";
}

// 相邻两场的光线是否自洽。prev / cur: { sun, hour, slot, indoor }
export function lightContinuityCheck(prev, cur, transition) {
  if (!prev || !cur || transition === "cut") return { status: "skip", label: "" };
  if (prev.indoor || cur.indoor || !prev.sun || !cur.sun) return { status: "skip", label: "" };
  const mismatch = slotSunMismatch(cur.slot, cur.sun);
  if (mismatch) return { status: "warn", label: mismatch };
  const gap = Math.abs((cur.hour || 0) - (prev.hour || 0));
  if (gap > 1) return { status: "gap", label: "间隔 " + gap.toFixed(1) + " 小时，光线自然变化，各场 Prompt 按各自太阳写" };
  const az = angDiff(prev.sun.az, cur.sun.az);
  const alt = Math.abs(prev.sun.alt - cur.sun.alt);
  if (az > 20 || alt > 8) return { status: "jump", label: "同一段时间里太阳方位差 " + Math.round(az) + "° / 高度差 " + Math.round(alt) + "°，光线对不上" };
  return { status: "ok", label: "光线连续（方位差 " + Math.round(az) + "°）" };
}

// 正打逆光，反打就是人物脸受光；两镜光比不同，要在 Prompt 里分别锁定
export function lightMirrorNote(camAz, sun, indoor) {
  const facing = spaceLight(camAz, sun, indoor);
  const reverse = spaceLight((camAz + 180) % 360, sun, indoor);
  if (!facing) return "";
  return "正打：" + facing + " ⇄ 反打：" + reverse;
}

// ---------------------------------------------------------------- 画风 / 地域风貌 / 英文名
// 画风是剧集级设定：一部漫剧三镜、多场共用一个画风预设，才不会每镜换风格。
export const COMIC_STYLES = [
  {
    id: "guoman", label: "国漫写实",
    zh: "国漫写实风格，厚涂质感，电影级光影，建筑材质细腻，色调统一",
    en: "Chinese donghua realism, painterly rendering, cinematic lighting, detailed architectural textures, unified color grading",
  },
  {
    id: "shinkai", label: "新海诚光影",
    zh: "新海诚式写实动画背景，通透的高饱和天空与光斑，精细的空气透视",
    en: "Makoto Shinkai style anime background, luminous saturated sky, delicate light flares, fine atmospheric perspective",
  },
  {
    id: "ink", label: "水墨赛璐璐",
    zh: "水墨淡彩与赛璐璐勾线结合，墨色晕染，留白有呼吸感，低饱和统一色调",
    en: "ink wash with cel-shaded line art, soft ink bleeding, generous negative space, muted unified palette",
  },
];

// id 是预设；text 是用户自己写的画风（覆盖预设）。两者都空时用第一个预设，保证每条 Prompt 都带画风。
export function resolveStyle(id, text) {
  const custom = String(text || "").trim();
  const preset = COMIC_STYLES.find((item) => item.id === id) || COMIC_STYLES[0];
  if (custom) return { id: "custom", label: "自定义", zh: custom, en: custom };
  return preset;
}

// 业态向量说不出建筑样貌，这里按城市补一句常识性的地域风貌，避免每个城市都是同一种街。
const REGION_TONE = [
  [/苏州/, "白墙黛瓦、石拱桥与河道倒影", "white-walled dark-tiled houses, stone arch bridges and canal reflections"],
  [/杭州/, "粉墙黛瓦与西湖水岸的垂柳", "whitewashed walls with dark tiles and willow-lined lake shores"],
  [/上海/, "海派石库门、红砖洋楼与梧桐街道", "Shanghai shikumen lanes, red-brick villas and plane-tree streets"],
  [/重庆/, "吊脚楼、石阶与依山而建的坡道", "stilt houses, stone steps and hillside slopes"],
  [/泉州|厦门/, "闽南红砖古厝与燕尾脊", "Minnan red-brick houses with swallowtail ridges"],
  [/北京/, "灰砖胡同与四合院门楼", "grey-brick hutongs and courtyard gate towers"],
  [/成都/, "青瓦川西民居与竹影茶馆", "grey-tiled western Sichuan houses and bamboo-shaded teahouses"],
  [/西安/, "青砖城墙与唐风飞檐", "grey-brick city walls and Tang-style upturned eaves"],
  [/南京/, "民国梧桐老街与明城墙", "Republican-era plane-tree streets and Ming city walls"],
  [/广州/, "骑楼、趟栊门与老西关", "arcaded qilou shophouses and old Xiguan lanes"],
  [/青岛/, "红瓦黄墙的欧式老建筑", "red-roofed yellow-walled European-style old buildings"],
  [/天津/, "近代西式小洋楼与砖石街区", "early-modern Western-style villas and brick-stone blocks"],
  [/武汉/, "近代江岸建筑与里分", "modern riverside architecture and old lilong lanes"],
  [/长沙/, "老城巷弄与江岸夜市灯火", "old town lanes and riverside night-market lights"],
  [/大理|丽江/, "白族民居、青瓦屋檐与石板路", "Bai-style houses, grey tile eaves and flagstone roads"],
];

export function regionTone(city) {
  const hit = REGION_TONE.find((row) => row[0].test(String(city || "")));
  return hit ? { zh: hit[1], en: hit[2] } : null;
}

// 英文 Prompt 里的专有名词：有常见译名用译名；没有就保留引号包住的中文原名，不乱编拼音。
const EN_NAMES = [
  [/平江路/, "Pingjiang Road"], [/相门/, "Xiangmen Gate"], [/盘门/, "Panmen Gate"], [/山塘/, "Shantang Street"],
  [/金鸡湖/, "Jinji Lake"], [/拙政园/, "the Humble Administrator's Garden"], [/观前街/, "Guanqian Street"],
  [/外白渡桥/, "the Waibaidu steel truss bridge"], [/外滩/, "the Bund"], [/东方明珠/, "the Oriental Pearl Tower"],
  [/陆家嘴/, "the Lujiazui skyline"], [/苏州河/, "Suzhou Creek"], [/南京路/, "Nanjing Road"], [/福州路/, "Fuzhou Road"],
  [/洪崖洞/, "the Hongyadong stilt-house complex"], [/朝天门/, "Chaotianmen"], [/解放碑/, "Jiefangbei"],
  [/十八梯/, "Shibati stone steps"], [/千厮门/, "Qiansimen Bridge"], [/西湖/, "West Lake"], [/断桥/, "Broken Bridge"],
  [/宽窄巷子/, "Kuanzhai Alley"], [/鼓浪屿/, "Gulangyu"], [/开元寺/, "Kaiyuan Temple"], [/西街/, "West Street"],
  [/古城墙|城墙/, "the ancient city wall"], [/钟楼/, "the bell tower"], [/鼓楼/, "the drum tower"], [/牌坊/, "a memorial archway"],
];

function enName(name) {
  const text = String(name || "");
  const hit = EN_NAMES.find((row) => row[0].test(text));
  return hit ? hit[1] : "the local landmark";
}

const CITY_EN = {
  上海: "Shanghai", 苏州: "Suzhou", 重庆: "Chongqing", 北京: "Beijing", 杭州: "Hangzhou", 成都: "Chengdu",
  南京: "Nanjing", 西安: "Xi'an", 广州: "Guangzhou", 深圳: "Shenzhen", 武汉: "Wuhan", 厦门: "Xiamen",
  青岛: "Qingdao", 泉州: "Quanzhou", 长沙: "Changsha", 天津: "Tianjin", 大理: "Dali", 丽江: "Lijiang",
};

const CATEGORY_EN = [
  [/桥/, "a bridge"], [/书店/, "a bookstore"], [/茶馆|茶楼/, "a teahouse"], [/咖啡/, "a cafe"],
  [/酒吧|酒馆/, "a bar"], [/剧院|戏楼/, "a theater"], [/博物馆|美术馆|文化/, "a museum building"],
  [/码头/, "a riverside pier"], [/滨水|海滨/, "a waterfront promenade"], [/历史街|街巷|老街/, "a historic old street"],
  [/市集/, "a street market"], [/工业/, "a converted industrial site"], [/古迹|宗教/, "an ancient landmark"],
  [/园林/, "a classical garden"], [/车站/, "an old railway station"], [/校园|学校/, "a school campus"],
  [/老宅|院落/, "an old courtyard house"], [/公园|广场/, "a public square"], [/观景/, "a viewing terrace"],
];

function placeEn(space) {
  const city = CITY_EN[space.city] || "a Chinese city";
  const row = CATEGORY_EN.find((item) => item[0].test(space.category || ""));
  const named = EN_NAMES.find((item) => item[0].test(String(space.place || "")));
  const kind = row ? row[1] : "a real street location";
  if (named) return named[1] + ", " + kind + " in " + city;
  return kind + " in " + city;
}

const DIALOGUE_RE = /拦住|对质|递给|回应|对视|交谈|两人|双方|见面|重逢|告别|谈话|问答|对话|碰面|相见/;

export function inferShotMode(action, character, oppositeCharacter, explicitMode) {
  if (explicitMode === "solo" || explicitMode === "dialogue") return explicitMode;
  if (String(oppositeCharacter || "").trim()) return "dialogue";
  if (DIALOGUE_RE.test(String(action || ""))) return "dialogue";
  return "solo";
}

function asciiClean(text) {
  const s = String(text || "").trim();
  if (!s || /[\u4e00-\u9fff]/.test(s)) return "";
  return s;
}

function enActionFallback(action, shotMode) {
  const text = String(action || "");
  if (/奔跑|追|赶|跑/.test(text)) return "running along the street";
  if (/拦住|对质|争执|质问/.test(text)) return "two characters confronting each other";
  if (/递给|递出/.test(text)) return "one character handing an object to the other";
  if (/捡到|捡起|拾起/.test(text)) return "picking up a small object from the ground";
  if (/举起|对照/.test(text)) return "holding an item up to compare with the view";
  if (/放进|入水/.test(text)) return "placing a paper lantern gently onto the water";
  if (/回望|望向|眺望|凝视/.test(text)) return "gazing toward the distant landmark";
  if (/走|散步|漫步|穿行/.test(text)) return "walking along the street";
  return shotMode === "dialogue" ? "two characters pausing in conversation" : "a quiet character beat in the scene";
}

function hourOf(time) {
  const hit = String(time || "").match(/(\d{1,2}):(\d{2})/);
  return hit ? Number(hit[1]) + Number(hit[2]) / 60 : null;
}

// 只有没有“光影”描述（室内戏）时才用时段词，室外戏的光已经由太阳方位写清楚了
function dayPartWords(time, indoor) {
  const h = hourOf(time);
  if (h == null || !indoor) return null;
  if (h < 6.5) return { zh: "窗外天色微亮", en: "faint dawn light outside the windows" };
  if (h < 11) return { zh: "上午明亮的窗光", en: "bright morning window light" };
  if (h < 14) return { zh: "正午偏白的窗光", en: "pale noon window light" };
  if (h < 17.5) return { zh: "午后斜入的窗光", en: "slanting afternoon window light" };
  if (h < 19.5) return { zh: "黄昏暖色窗光", en: "warm dusk light through the windows" };
  return { zh: "夜里室内灯光为主", en: "interior lamps at night" };
}

function layerOf(meters) {
  const m = Number(meters);
  if (!Number.isFinite(m)) return { zh: "中景", en: "midground" };
  if (m <= 90) return { zh: "前景", en: "foreground" };
  if (m <= 450) return { zh: "中景", en: "midground" };
  return { zh: "远景", en: "background" };
}

const SIDE_EN = { 画面中央: "center of the frame", 画面左侧: "left of the frame", 画面右侧: "right of the frame" };

function lensFor(kind, openProxy, indoor, shotMode) {
  if (kind === "establishing") {
    if (indoor) return { zh: "28mm 广角，室内纵深，人物占画面很小", en: "28mm wide lens, deep interior, characters small in frame" };
    if (Number.isFinite(openProxy) && openProxy >= 80) {
      return { zh: "24mm 广角，深景深，天空占画面三分之一，前中远景分层", en: "24mm wide lens, deep focus, sky filling the upper third, layered foreground midground background" };
    }
    return { zh: "28mm 广角，街巷纵深收窄，前中远景分层", en: "28mm wide lens, narrowing street depth, layered planes" };
  }
  if (kind === "reverse" && shotMode === "solo") {
    return {
      zh: "85mm 特写镜头，浅景深，聚焦人物神情与手中动作细节",
      en: "85mm close-up lens, shallow depth of field, focused on expression and hand detail",
    };
  }
  return {
    zh: "50mm 标准镜头，中景，浅景深，人物位于三分线",
    en: "50mm lens, medium shot, shallow depth of field, subject on a third line",
  };
}

// ---------------------------------------------------------------- Prompt 编译
// 约定：正向 Prompt（establishing / facing / reverse）只写“画面里看得见的东西”。
// “地图方位待核对、未现场确认”这类核验信息进 checks / anchors，在界面侧栏里给人看，不喂给生图模型。
const NEG_BASE_ZH = "水印、字幕、文字、logo、多余手指、人物变形、不同城市的建筑";
const NEG_BASE_EN = "watermark, subtitles, text, letters, logo, extra fingers, distorted face, buildings from a different city";

const EMPTY_COMPILE = {
  environment: "", establishing: "", facing: "", reverse: "",
  negative: { establishing: "", facing: "", reverse: "" },
  en: { establishing: "", facing: "", reverse: "", negative: { establishing: "", facing: "", reverse: "" } },
  motion: { establishing: { zh: "", en: "" }, facing: { zh: "", en: "" }, reverse: { zh: "", en: "" } },
  dynamics: { zh: [], en: [] },
  meta: { style: null, character: "", screenSide: "" },
  parts: {}, anchors: [], fills: [], checks: [], tone: null, mirror: "",
};

function joinSentences() {
  return Array.prototype.slice.call(arguments).flat().filter(Boolean).map((text) => /[。！？]$/.test(text) ? text : text + "。").join("");
}

function trimEnd(text) {
  return String(text || "").trim().replace(/[。！？.!?\s]+$/, "");
}

// 朝向扇区里的地标。给生图模型的短语是纯画面描述；是否确认过放进 confirmed 标志，由界面另行展示。
function markRows(heading, marks, sectorHeading) {
  return (marks || [])
    .filter((item) => item && item.name && Number.isFinite(item.bearing) && angDiff(item.bearing, sectorHeading) <= 45)
    .sort((a, b) => (a.meters || 0) - (b.meters || 0))
    .slice(0, 4)
    .map((item) => {
      const side = screenSideFor(heading, item.bearing);
      const layer = layerOf(item.meters);
      const confirmed = item.visibility === "confirmed";
      return {
        name: item.name,
        confirmed,
        zh: side + layer.zh + (confirmed ? "可见" : "是") + item.name,
        en: layer.en + " " + enName(item.name) + " on the " + SIDE_EN[side],
      };
    });
}

function motionFor(space, shotMode) {
  const text = String((space && space.action) || "");
  if (/奔跑|追|赶|跑/.test(text)) {
    return {
      establishing: { zh: "镜头横向快摇跟拍，交代街区纵深与奔跑路径", en: "brisk lateral tracking pan revealing street depth and running path" },
      facing: { zh: "镜头侧跟人物奔跑，背景街景随速度掠过", en: "side tracking shot following the running character as the street rushes past" },
      reverse: shotMode === "solo"
        ? { zh: "镜头微推至人物急促呼吸与目光的特写", en: "subtle push-in to a close-up of the character catching breath" }
        : { zh: "镜头快速切向对面人物的反应，保持跟拍节奏", en: "quick cut to the opposite character reacting, keeping the pace" },
    };
  }
  if (/拦住|对质|争执|质问/.test(text)) {
    return {
      establishing: { zh: "镜头缓慢推近，收拢两人所处的街巷空间", en: "slow push-in tightening the street space around both characters" },
      facing: { zh: "镜头缓慢推近，压紧人物对峙张力", en: "slow push-in building confrontation tension" },
      reverse: { zh: "镜头切向对面人物并微推，接住对峙视线", en: "reverse cut with subtle push-in catching the confronting eyeline" },
    };
  }
  if (/递给|递出|捡到|捡起|拾起|举起|放进|展开|摊在/.test(text)) {
    return {
      establishing: { zh: "镜头缓慢推近，展开空间纵深", en: "slow push-in revealing the depth of the space" },
      facing: { zh: "镜头先定格中景，随后轻微下摇落向手中动作", en: "steady medium frame tilting gently down toward the hand action" },
      reverse: shotMode === "solo"
        ? { zh: "镜头缓推至人物眼神与手中物件的特写", en: "gentle push-in to a close-up of the character's eyes and the object in hand" }
        : { zh: "镜头横移切向对面人物接过或回应的表情", en: "lateral move to the opposite character's reaction" },
    };
  }
  if (/回望|望向|眺望|对照|凝视/.test(text)) {
    return {
      establishing: { zh: "镜头缓慢拉远，将人物与远景地标纳入同一画幅", en: "slow pull-back framing the character against the distant landmark" },
      facing: { zh: "镜头沿人物视线缓慢摇出，带出远景地标", en: "slow pan along the character's gaze revealing the distant landmark" },
      reverse: shotMode === "solo"
        ? { zh: "镜头缓推至人物侧脸特写，目光落在画外远景", en: "slow push-in to a profile close-up gazing off-frame" }
        : { zh: "镜头切向对面人物回望的眼神", en: "cut to the opposite character looking back" },
    };
  }
  return {
    establishing: { zh: "镜头缓慢推近，展开空间纵深", en: "slow push-in revealing the depth of the space" },
    facing: { zh: "镜头轻微手持跟随，人物保持微动", en: "subtle handheld follow, the characters moving slightly" },
    reverse: shotMode === "solo"
      ? { zh: "镜头缓慢微推至近景特写，聚焦人物神情与细节", en: "slow subtle push-in to a close-up focusing on expression and detail" }
      : { zh: "镜头缓慢横移，切向对面人物，与正打形成对切", en: "slow lateral move to the opposite character, cutting against the facing shot" },
  };
}

function dynamicsFor(space, weather) {
  const zh = ["人物衣角与发丝随风轻摆"];
  const en = ["clothes and hair stirring in the breeze"];
  const text = [space.place, space.category].join(" ");
  if (WATERSIDE.test(text) || /桥|河|江|湖|水/.test(text)) { zh.push("水面倒影缓缓流动"); en.push("reflections drifting slowly on the water"); }
  if (space.weather && /雨/.test(space.weather)) { zh.push("雨丝斜落，路面水光闪动"); en.push("slanting rain and glinting wet pavement"); }
  else if (space.sun && Number.isFinite(space.sun.alt) && space.sun.alt < 8 && !space.indoor) {
    zh.push("灯笼与招牌的暖光轻微闪烁");
    en.push("warm lantern and signboard lights flickering softly");
  }
  return { zh, en };
}

export function compileSpacePrompts(space) {
  if (!space || !space.place) return JSON.parse(JSON.stringify(EMPTY_COMPILE));
  const heading = Number.isFinite(space.heading) ? space.heading : 0;
  const style = resolveStyle(space.style, space.styleText);
  const character = String(space.character || "").trim();
  const oppositeCharacter = String(space.oppositeCharacter || "").trim();
  const characterEn = asciiClean(space.characterEn || space.character);
  const oppositeCharacterEn = asciiClean(space.oppositeCharacterEn || space.oppositeCharacter);
  const shotMode = inferShotMode(space.action, character, oppositeCharacter, space.shotMode);
  const isSolo = shotMode === "solo";
  const screenSide = space.screenSide === "左" || space.screenSide === "右" ? space.screenSide : "";
  const tone = tradeTone(space.tradeMix);
  const region = space.modern ? null : regionTone(space.city);
  const weather = weatherWords(space.weather);
  const dayPart = dayPartWords(space.time, !!space.indoor || !space.light);
  const placeDesc = (space.city || "") + space.place + (space.category ? "，" + space.category : "");

  // 场景描述：只有看得见的内容，没有“地点：”“光影：”“镜头：”这类表单标签
  const base = [
    placeDesc,
    dayPart && dayPart.zh,
    weather && weather.zh,
    region && region.zh,
    tone && tone.zh,
    space.material,
  ].filter(Boolean);
  const light = space.light ? String(space.light).trim() : "";
  const reverseLight = isSolo ? light : (space.reverseLight ? String(space.reverseLight).trim() : "");

  const front = markRows(heading, space.landmarks, heading);
  const back = markRows((heading + 180) % 360, space.landmarks, (heading + 180) % 360);
  const frontMarks = front.map((row) => row.zh);
  const backMarks = isSolo ? frontMarks : back.map((row) => row.zh);
  const reverseMarkRows = isSolo ? front : back;

  const lens = {
    establishing: lensFor("establishing", space.openProxy, space.indoor, shotMode),
    facing: lensFor("facing", space.openProxy, space.indoor, shotMode),
    reverse: lensFor("reverse", space.openProxy, space.indoor, shotMode),
  };

  const action = space.action;
  const trimmedAction = trimEnd(action);
  const reverseAction = space.reverseAction || (isSolo
    ? (trimmedAction ? "特写捕捉人物神情与动作细节（" + trimmedAction.split(/[，,；;]/)[0].slice(0, 22) + "）" : "特写捕捉人物神情与手中细节")
    : (trimmedAction ? "对面的人物回应这一幕（" + trimmedAction.split(/[，,；;]/)[0].slice(0, 22) + "），神情与正打呼应" : "对面的人物转头回应，神情与正打呼应"));
  const reverseActionEn = asciiClean(space.reverseActionEn) || (isSolo
    ? "close-up capturing the character's expression and hand detail"
    : "the opposite character reacts to the moment, expression echoing the facing shot");
  const actionEn = asciiClean(space.actionEn) || enActionFallback(trimmedAction, shotMode);

  // 180° 轴线：双人反打锁视线轴；单人特写保持同一视线方向
  const opposite = screenSide === "左" ? "右" : "左";
  const axis = {
    establishing: "",
    facing: screenSide ? "人物视线朝向画面" + screenSide + "侧" : "",
    reverse: isSolo
      ? (screenSide ? "人物视线仍朝向画面" + screenSide + "侧，情绪连贯" : "与上一镜保持同一视线与情绪连贯")
      : (screenSide ? "对面人物视线朝向画面" + opposite + "侧，保持同一条视线轴，不对调左右站位" : "与正打保持同一条视线轴，不对调左右站位"),
  };
  const axisEn = {
    establishing: "",
    facing: screenSide ? "the character looks toward frame " + (screenSide === "左" ? "left" : "right") : "",
    reverse: isSolo
      ? (screenSide ? "the character still looks toward frame " + (screenSide === "左" ? "left" : "right") + ", consistent eyeline" : "consistent eyeline with the previous shot")
      : (screenSide
        ? "the opposite character looks toward frame " + (screenSide === "左" ? "right" : "left") + ", same eyeline axis, no flipped positions"
        : "same eyeline axis as the facing shot, no flipped positions"),
  };

  const negHistoric = space.historic ? "、现代玻璃幕墙高楼" : "";
  const negHistoricEn = space.historic ? ", modern glass curtain wall towers" : "";
  const negative = {
    establishing: NEG_BASE_ZH + negHistoric,
    facing: NEG_BASE_ZH + negHistoric + (back.length ? "、" + back.map((row) => row.name).join("、") + "（在镜头背后）" : ""),
    reverse: isSolo
      ? NEG_BASE_ZH + negHistoric + "、凭空出现的陌生路人" + (back.length ? "、" + back.map((row) => row.name).join("、") + "（在镜头背后）" : "")
      : NEG_BASE_ZH + negHistoric + (front.length ? "、" + front.map((row) => row.name).join("、") + "（在镜头背后）" : ""),
  };
  const negativeEn = {
    establishing: NEG_BASE_EN + negHistoricEn,
    facing: NEG_BASE_EN + negHistoricEn + (back.length ? ", landmarks that lie behind the camera" : ""),
    reverse: isSolo
      ? NEG_BASE_EN + negHistoricEn + ", extra unrequested bystander"
      : NEG_BASE_EN + negHistoricEn + (front.length ? ", landmarks from the opposite direction" : ""),
  };

  const motion = motionFor(space, shotMode);
  const dynamics = dynamicsFor(space, weather);
  const reverseCharacter = isSolo ? character : (oppositeCharacter || "");
  const reverseCharacterEn = isSolo ? characterEn : (oppositeCharacterEn || "");

  const parts = {
    establishing: { head: "远景建立镜头，交代街区空间", action, base, light, marks: frontMarks, lens: lens.establishing.zh, axis: axis.establishing, character, style: style.zh },
    facing: { head: "中景人物正打，背景沿用同一地点", action, base, light, marks: frontMarks, lens: lens.facing.zh, axis: axis.facing, character, style: style.zh },
    reverse: {
      head: isSolo ? "近景特写反应镜头，背景沿用同一地点虚化" : "中景人物反打，拍摄对面人物",
      action: reverseAction, base, light: reverseLight, marks: backMarks, markNames: reverseMarkRows.map((row) => row.name),
      lens: lens.reverse.zh, axis: axis.reverse, character: reverseCharacter, style: style.zh,
    },
  };
  parts.establishing.markNames = front.map((row) => row.name);
  parts.facing.markNames = front.map((row) => row.name);

  function compose(key) {
    const p = parts[key];
    return joinSentences(p.head, p.action, p.base, p.marks, p.light, p.axis, p.character, p.lens, p.style);
  }

  const place = placeEn(space);
  const toneEn = [region && region.en, tone && tone.en].filter(Boolean).join(", ");
  const weatherEn = weather ? weather.en : "";
  const dayPartEn = dayPart ? dayPart.en : "";
  const lightEn = spaceLightEn(heading, space.sun, space.indoor);
  const lightReverseEn = isSolo ? lightEn : spaceLightEn((heading + 180) % 360, space.sun, space.indoor);
  function composeEn(key, shot, actionText, lightText, marksEn, charEn) {
    return [
      shot, actionText, "at " + place, dayPartEn, weatherEn, toneEn, marksEn.join(", "), lightText, axisEn[key],
      charEn, lens[key].en, style.en, "16:9 composition, clean background without text",
    ].filter(Boolean).join(", ");
  }
  const en = {
    establishing: composeEn("establishing", "establishing wide shot", actionEn, lightEn, front.map((row) => row.en), characterEn),
    facing: composeEn("facing", "medium shot of the character, facing angle", actionEn, lightEn, front.map((row) => row.en), characterEn),
    reverse: composeEn(
      "reverse",
      isSolo ? "close-up reaction shot of the character" : "medium reverse shot of the other character",
      reverseActionEn,
      lightReverseEn,
      reverseMarkRows.map((row) => row.en),
      reverseCharacterEn,
    ),
    negative: negativeEn,
  };

  const hintRows = front.concat(back).filter((row) => !row.confirmed);
  const checks = hintRows.map((row) => row.name + "：只有地图方位，需现场核对");
  const anchors = [
    "POI：" + space.place + (space.poiId ? "（" + space.poiId + "）" : ""),
    space.light && "光影：" + space.light,
    weather && "天气：" + space.weather,
    tone && "业态风貌：" + tone.zh,
    frontMarks.length && "朝向地标：" + frontMarks.length + " 个" + (front.some((row) => !row.confirmed) ? "（含地图方位，待核对）" : ""),
    Number.isFinite(space.openProxy) && !space.indoor && "开阔度：" + (space.openProxy >= 80 ? "开阔" : "一般"),
  ].filter(Boolean);
  const fills = [
    "镜头与景深：" + lens.establishing.zh.split("，")[0] + " / " + lens.facing.zh.split("，")[0],
    "构图：前中远景分层、人物位于三分线",
    "画风：" + style.label,
    "第三镜：" + (isSolo ? "单人特写反应" : "双人 180° 反打"),
    region && "地域风貌：" + region.zh,
  ].filter(Boolean);

  return {
    place: space.place,
    environment: joinSentences(base, frontMarks, light),
    establishing: compose("establishing"),
    facing: compose("facing"),
    reverse: compose("reverse"),
    negative: negative,
    en: en,
    motion: motion,
    dynamics: dynamics,
    meta: {
      style: style,
      character: character,
      oppositeCharacter: oppositeCharacter,
      screenSide: screenSide,
      shotMode: shotMode,
      reverseLabel: isSolo ? "特写反应" : "人物反打",
    },
    parts: parts,
    anchors: anchors,
    fills: fills,
    checks: checks,
    tone: tone,
    mirror: isSolo ? "" : (space.mirror || ""),
  };
}

export const COMIC_PLATFORMS = [
  { id: "standard", label: "通用" },
  { id: "jimeng", label: "即梦" },
  { id: "kling", label: "可灵" },
  { id: "libtv", label: "LibTV" },
  { id: "comfyui", label: "ComfyUI" },
];

const SHOT_NAMES = { establishing: "建立镜头", facing: "人物正打", reverse: "人物反打" };

export function formatNegativePrompt(compiled, platform, shot) {
  if (!compiled) return "";
  if (platform === "comfyui") return (compiled.en && compiled.en.negative && compiled.en.negative[shot]) || "";
  return (compiled.negative && compiled.negative[shot]) || "";
}

// 把同一份高德空间骨架排成不同平台常用的格式。正向与负向彻底分离，避免在即梦/可灵里触发“粉红大象效应”。
export function formatShotPrompt(compiled, platform, shot, override, overrideEn) {
  if (!compiled || !compiled[shot]) return "";
  const zh = override || compiled[shot];
  const p = compiled.parts && compiled.parts[shot];
  const move = compiled.motion && compiled.motion[shot];
  const dyn = compiled.dynamics && compiled.dynamics.zh && compiled.dynamics.zh.length ? compiled.dynamics.zh.join("，") : "";
  const shotLabel = shot === "reverse" && compiled.meta && compiled.meta.reverseLabel ? compiled.meta.reverseLabel : SHOT_NAMES[shot];
  if (platform === "jimeng") {
    return zh + "\n画幅 16:9，电影感漫剧画面，画面干净无文字";
  }
  if (platform === "kling") {
    const motionLines = (move && move.zh ? "\n[运镜] " + move.zh : "") + (dyn ? "\n[动态] " + dyn : "");
    if (p && !override) {
      return "[景别与动作] " + p.head + (p.action ? "，" + trimEnd(p.action) : "") +
        (p.character ? "\n[人物] " + p.character : "") +
        "\n[空间] " + p.base.join("；") + (p.marks.length ? "；" + p.marks.join("；") : "") +
        "\n[光影] " + (p.light || "") +
        "\n[画风] " + (p.style || "") +
        "\n[镜头] " + p.lens + (p.axis ? "；" + p.axis : "") +
        motionLines;
    }
    return "[" + shotLabel + "] " + zh + motionLines;
  }
  if (platform === "libtv") {
    return shotLabel + "｜" + zh.replace(/。/g, "｜").replace(/｜$/, "");
  }
  if (platform === "comfyui") {
    const en = compiled.en || {};
    const pos = asciiClean(overrideEn) || asciiClean(override) || (en[shot] || "");
    const neg = (en.negative && en.negative[shot]) || "";
    return "Positive: " + pos + "\nNegative: " + neg;
  }
  return zh;
}

// ---------------------------------------------------------------- 相邻两场的衔接证据
export function continuityEvidence({ previous, current, route, km, transition, cosine }) {
  if (!previous || !current) return { status: "unknown", label: "有场次待选景", minutes: null };
  if (transition === "cut") return { status: "cut", label: "剧情跳转，不要求连续步行", minutes: null };
  const jump = Number.isFinite(cosine) && cosine < STYLE_JUMP;
  const jumpText = jump ? " · 风貌跳变（周边业态相似度 " + Math.round(cosine * 100) + "%）" : "";
  if (route && route.status === "ok") {
    const far = route.minutes > 25;
    return {
      status: far || jump ? "risk" : "routed",
      label: "高德步行 " + route.minutes + " 分钟 · " + route.km.toFixed(1) + " km" + jumpText,
      minutes: route.minutes,
      reason: far ? "walk" : jump ? "style" : "",
      styleJump: jump,
    };
  }
  return {
    status: km > 8 || jump ? "risk" : "unknown",
    label: "直线 " + km.toFixed(1) + " km · " + (route && route.status === "error" ? "未查到步行路线" : "步行路网待核对") + jumpText,
    minutes: null,
    reason: km > 8 ? "walk" : jump ? "style" : "",
    styleJump: jump,
  };
}

// ---------------------------------------------------------------- 16:9 机位示意图（没有高德 3D 截图时的兜底，明确标注非实景）
// 以前画“假街景”容易被当成实景，现在改成一眼看得懂的罗盘图：机位、正打/反打扇区、太阳方向、地标极坐标。
export function renderShotPlate({ place, camAz, sun, marks, indoor, time, cameraName, estimated, light }) {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const cx = 380, cy = 340, R = 270;
  const polar = (deg, r) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];
  const sector = (center, half, r, fill, stroke, dash) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, (center - half - 90) * Math.PI / 180, (center + half - 90) * Math.PI / 180);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.setLineDash(dash || []);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  };

  ctx.fillStyle = "#f4f6fb";
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(cx, cy, R + 14, 0, Math.PI * 2); ctx.fill();

  // 距离环：100 / 300 / 600 米
  ctx.strokeStyle = "#d5dbe8";
  ctx.lineWidth = 1.5;
  [[100, "100m"], [300, "300m"], [600, "600m"]].forEach((row) => {
    const r = R * row[0] / 600;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#94a3b8";
    ctx.font = "16px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(row[1], cx + 6, cy - r + 16);
  });
  ctx.strokeStyle = "#e2e8f0";
  [0, 90].forEach((deg) => {
    const a = polar(deg, R), b = polar(deg + 180, R);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  });
  ctx.fillStyle = "#475569";
  ctx.font = "700 22px sans-serif";
  ctx.textAlign = "center";
  [["N", 0], ["E", 90], ["S", 180], ["W", 270]].forEach((row) => {
    const p = polar(row[1], R + 34);
    ctx.fillText(row[0], p[0], p[1] + 8);
  });

  // 正打扇区（青）与反打扇区（橙，虚线）
  sector(camAz, 45, R, "rgba(14,165,168,0.20)", "#0ea5a8");
  sector((camAz + 180) % 360, 45, R, "rgba(240,138,60,0.14)", "#f08a3c", [8, 6]);
  const fp = polar(camAz, R - 22);
  ctx.fillStyle = "#0b7f82";
  ctx.font = "700 20px sans-serif";
  ctx.fillText("正打", fp[0], fp[1]);
  const bp = polar((camAz + 180) % 360, R - 22);
  ctx.fillStyle = "#c2410c";
  ctx.fillText("反打", bp[0], bp[1]);

  // 太阳
  const alt = sun && Number.isFinite(sun.alt) ? sun.alt : null;
  if (!indoor && sun && Number.isFinite(sun.az) && alt != null && alt > -4) {
    const a = polar(sun.az, R * 0.55), b = polar(sun.az, R);
    ctx.strokeStyle = "#f59e0b";
    ctx.lineWidth = 3;
    ctx.setLineDash([2, 8]);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = alt < 12 ? "#ff9a3c" : "#ffd24d";
    ctx.beginPath(); ctx.arc(a[0], a[1], 18, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7c4a03";
    ctx.font = "700 16px sans-serif";
    ctx.fillText(Math.round(alt) + "°", a[0], a[1] + 5);
  }

  // 地标：极坐标，方位来自地图，已确认的实心，仅方位的虚线空心
  (marks || []).filter((m) => Number.isFinite(m.bearing)).slice(0, 8).forEach((m) => {
    const r = Math.min(R - 10, Math.max(36, R * ((m.meters || 300) / 600)));
    const p = polar(m.bearing, r);
    const sure = m.visibility === "confirmed";
    ctx.beginPath(); ctx.arc(p[0], p[1], 9, 0, Math.PI * 2);
    ctx.fillStyle = sure ? "#2f3a52" : "#ffffff";
    ctx.fill();
    ctx.setLineDash(sure ? [] : [4, 3]);
    ctx.strokeStyle = "#2f3a52";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#1e293b";
    ctx.font = "600 18px sans-serif";
    ctx.textAlign = p[0] > cx ? "left" : "right";
    ctx.fillText(String(m.name || "").slice(0, 8), p[0] + (p[0] > cx ? 14 : -14), p[1] + 6);
  });

  // 机位与朝向箭头
  ctx.fillStyle = "#4338ca";
  ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill();
  const tip = polar(camAz, 58), l = polar(camAz - 150, 22), r2 = polar(camAz + 150, 22);
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.lineTo(cx + (l[0] - cx) + (tip[0] - cx) * 0.4, cy + (l[1] - cy) + (tip[1] - cy) * 0.4);
  ctx.lineTo(cx + (r2[0] - cx) + (tip[0] - cx) * 0.4, cy + (r2[1] - cy) + (tip[1] - cy) * 0.4);
  ctx.closePath();
  ctx.fill();

  // 右侧说明
  const x0 = 760;
  ctx.textAlign = "left";
  ctx.fillStyle = "#0f172a";
  ctx.font = "800 44px sans-serif";
  ctx.fillText(String(place || "").slice(0, 10), x0, 130);
  ctx.font = "500 24px sans-serif";
  ctx.fillStyle = "#475569";
  const infoRows = [
    (cameraName || "地点中心") + (estimated ? "（方位估算）" : ""),
    "镜头朝向 " + Math.round(camAz) + "°" + (time ? " · " + time : ""),
    indoor ? "室内戏：窗光和站位地图无法确认" : (light || "没有可用的光影推算"),
  ];
  infoRows.forEach((text, i) => ctx.fillText(String(text).slice(0, 26), x0, 190 + i * 42));
  const legend = [
    ["#0ea5a8", "正打视野（±45°）"], ["#f08a3c", "反打视野（180° 对面）"],
    ["#f59e0b", "太阳方向（高度角标在圆点里）"], ["#2f3a52", "实心＝实景已确认，空心＝仅地图方位"],
  ];
  ctx.font = "20px sans-serif";
  legend.forEach((row, i) => {
    ctx.fillStyle = row[0];
    ctx.beginPath(); ctx.arc(x0 + 10, 360 + i * 38, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#334155";
    ctx.fillText(row[1], x0 + 32, 367 + i * 38);
  });
  ctx.fillStyle = "#64748b";
  ctx.font = "18px sans-serif";
  ctx.fillText("机位示意图 · 不是实景 · 以现场为准", x0, 660);
  try { return canvas.toDataURL("image/png"); }
  catch (err) { return ""; }
}
