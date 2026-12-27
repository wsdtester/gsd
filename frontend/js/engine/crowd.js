/* 「热门点」可解释代理。纯函数，浏览器工作台、MCP 与 CLI 共用同一份口径。
   只用高德返回的客观字段，不宣称读取点位级实时客流。 */

export function publicOutdoor(typecode) {
  return /^(11|19)/.test(String(typecode || ""));
}

// 先要求是户外公共空间（11 风景名胜 / 19 地名地址类目），再按“知名度 + 周边商业与交通密度”累计热度分，≥3 才算热门。
// 因此同一片区里更冷门、周边配套稀疏的同类点会得到 crowdHot=false，避峰排期才有可替换的低密度候选。
// input: { typecode, foodN, transitN, hotelN, rating, recallRank }
export function estimateCrowdHot(input) {
  const f = input || {};
  const code = String(f.typecode || "");
  if (!publicOutdoor(code)) return false;
  const food = Number(f.foodN) || 0;
  const transit = Number(f.transitN) || 0;
  const hotel = Number(f.hotelN) || 0;
  const rating = Number(f.rating) || 0;
  let heat = 0;
  if (/^11/.test(code)) heat += 1; // 风景名胜类目本身就是游客目的地
  if (food >= 15) heat += 2; else if (food >= 8) heat += 1;
  if (transit >= 4) heat += 2; else if (transit >= 2) heat += 1;
  if (hotel >= 4) heat += 1;
  if (rating >= 4.5) heat += 1;
  if (f.recallRank === 0) heat += 1; // 高德检索排序第一，知名度代理
  return heat >= 3;
}

// 逐小时人数（24 项，缺失为 null）→ 这个点自己的高峰时段：包住最大值、且连续不低于峰值 75% 的整段。
export function peakWindow(hours) {
  if (!Array.isArray(hours)) return null;
  let at = -1;
  for (let h = 0; h < 24; h++) {
    if (Number.isFinite(hours[h]) && hours[h] > 0 && (at < 0 || hours[h] > hours[at])) at = h;
  }
  if (at < 0) return null;
  const busy = (h) => Number.isFinite(hours[h]) && hours[h] >= hours[at] * 0.75;
  let first = at;
  let last = at;
  while (first > 0 && busy(first - 1)) first -= 1;
  while (last < 23 && busy(last + 1)) last += 1;
  return { start: first, end: last + 1 };
}
