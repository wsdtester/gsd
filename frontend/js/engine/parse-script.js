/* 剧本切分：有大模型配置时先请求 OpenAI 兼容接口，跨域或失败则退回规则解析。 */

const SLOT_WORD = [
  { slot: "dawn", re: /晨光|清晨|日出|黎明|早晨|凌晨|破晓/ },
  { slot: "dusk", re: /黄昏|日落|傍晚|夕阳|落日|余晖|暮色/ },
  { slot: "night", re: /夜间|夜景|夜晚|深夜|霓虹|华灯|夜色|晚间|入夜/ },
  { slot: "wide", re: /午间|中午|正午|日间|白天|上午|下午|午后/ },
];

function splitBlocks(text) {
  const raw = String(text || "").trim();
  if (!raw) return [];
  let blocks = raw.split(/\n\s*\n+/).map(function (b) { return b.trim(); }).filter(Boolean);
  if (blocks.length === 1) {
    const byHeading = raw.split(/(?=(?:^|\n)\s*(?:第\s*[0-9０-９一二三四五六七八九十百零两]+\s*[幕场场景集]|INT\.|EXT\.|I\/E\.|内景|外景|SCENE))/i)
      .map(function (b) { return b.trim(); }).filter(Boolean);
    if (byHeading.length > 1) blocks = byHeading;
  }
  return blocks.slice(0, 8);
}

function slotOf(text, header) {
  if (header) {
    const h = SLOT_WORD.findIndex(function (item) { return item.re.test(header); });
    if (h >= 0) return SLOT_WORD[h].slot;
  }
  const i = SLOT_WORD.findIndex(function (item) { return item.re.test(text); });
  return i >= 0 ? SLOT_WORD[i].slot : "wide";
}

function tidyLocation(raw) {
  return String(raw || "")
    .replace(/[（(][^）)]*[）)]/g, "")
    .replace(/相遇|独白|重逢|夜话|对质|对峙|交接|取景|回望|告别/g, "")
    .replace(/^(?:清晨|黄昏|白天|夜间|夜景|午间|傍晚|夜晚|晨光)\s*[·.\-—:：]?\s*/, "")
    .replace(/^第\s*[0-9０-９一二三四五六七八九十百零两]+\s*[幕场场景集]\s*/, "")
    .trim();
}

function guessLocation(header, body) {
  const paren = header.match(/[（(]([^）)]+)[）)]/);
  if (paren && !/光影|时间窗|夜景|倒叙|回忆|室内|外景/.test(paren[1])) {
    const cleaned = tidyLocation(paren[1]);
    if (cleaned.length >= 2) return cleaned.slice(0, 24);
  }
  const cleanHeader = String(header || "").replace(/[（(][^）)]*[）)]/g, "");
  const parts = cleanHeader.split(/[·•|]/).map(function (s) { return tidyLocation(s); }).filter(function (s) { return s.length >= 2; });
  const hit = parts.find(function (p) {
    return /路|桥|馆|店|街|园|滩|楼|寺|塔|湖|江|山|巷|坊|里|广场|公园|博物|茶|书|酒|站|门|堤|岸|渡|梯|洞|台/.test(p);
  });
  if (hit) return hit.slice(0, 24);
  const blob = cleanHeader + " " + body;
  const named = blob.match(/[\u4e00-\u9fa5A-Za-z0-9]{2,16}(?:路|桥|馆|店|街|园|滩|楼|寺|塔|湖|巷|坊|里|广场|公园|博物馆|茶馆|茶社|书店|书肆|酒家|酒店|车站|码头|步道|梯|洞)/);
  if (named) return named[0];
  return (parts[parts.length - 1] || tidyLocation(cleanHeader) || "外景").slice(0, 24);
}

function clockOf(text, slot) {
  const m = text.match(/(\d{1,2})\s*[:：]\s*(\d{2})/);
  if (m) return ("0" + Math.min(23, +m[1])).slice(-2) + ":" + m[2];
  if (slot === "dawn") return "06:10";
  if (slot === "dusk") return "17:15";
  if (slot === "night") return "19:30";
  return "12:00";
}

const MOOD_WORD = ["潮湿", "雨", "雾", "霓虹", "怀旧", "复古", "古旧", "烟火", "安静", "热闹", "昏暗", "灯笼", "夕阳", "清冷"];

function moodOf(blob) {
  return MOOD_WORD.filter(function (w) { return blob.indexOf(w) >= 0; }).slice(0, 4);
}

export function ruleScenes(text) {
  return splitBlocks(text).map(function (blk, idx) {
    const lines = blk.split(/\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    const header = lines[0] || ("场景 " + (idx + 1));
    const body = lines.slice(1).join(" ");
    const blob = header + " " + body;
    const slot = slotOf(blob, header);
    return {
      index: idx,
      title: tidyLocation(header).slice(0, 28) || header.slice(0, 28),
      location: guessLocation(header, body),
      slot: slot,
      storyTime: clockOf(blob, slot),
      indoorHint: /室内|茶馆|书店|餐厅|酒家|咖啡馆|商场|博物馆/.test(blob),
      openHint: (blob.match(/(\d{1,2}:\d{2})\s*[-–~]\s*(\d{1,2}:\d{2})/g) || []).join(", "),
      excerpt: body.slice(0, 160),
      transition: /倒叙|闪回|叙事跳回|切到另一日|多年[前后]/.test(blob) ? "cut" : "",
      searchKeywords: [],
      moodTags: moodOf(blob),
    };
  }).filter(function (sc) { return sc.location; });
}

function cleanList(value, max, len) {
  if (!Array.isArray(value)) return [];
  return value.map(function (v) { return String(v || "").trim().slice(0, len); }).filter(Boolean).slice(0, max);
}

function parseModelJson(text) {
  const fenced = String(text || "").match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = fenced ? fenced[1] : text;
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) throw new Error("模型没有返回场景数组");
  const data = JSON.parse(raw.slice(start, end + 1));
  if (!Array.isArray(data)) throw new Error("模型没有返回场景数组");
  return data.slice(0, 8).map(function (item, idx) {
    const slot = ["dawn", "wide", "dusk", "night"].indexOf(item.slot) >= 0 ? item.slot : slotOf(JSON.stringify(item));
    return {
      index: idx,
      title: String(item.title || item.location || "场景").slice(0, 28),
      location: String(item.location || item.place || item.title || "").slice(0, 24),
      slot: slot,
      storyTime: clockOf(String(item.storyTime || item.time || ""), slot),
      indoorHint: !!item.indoor,
      openHint: String(item.openHours || ""),
      excerpt: String(item.note || ""),
      transition: item.transition === "cut" ? "cut" : "",
      searchKeywords: cleanList(item.searchKeywords, 4, 12),
      moodTags: cleanList(item.moodTags, 5, 10),
    };
  }).filter(function (sc) { return sc.location; });
}

// llm.useBackend 时走同源 Go 后端 /api/llm/parse-script（DeepSeek Key 只在服务端）。后端不可用时退回本地规则。
async function parseViaBackend(text, llm, fallback) {
  const base = String(llm.backendBase || "").replace(/\/+$/, "");
  try {
    const res = await fetch(base + "/api/llm/parse-script", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ script: String(text) }),
    });
    const data = await res.json().catch(function () { return {}; });
    if (!res.ok || !data.ok) throw new Error(data.error || "服务端大模型 " + res.status);
    const scenes = Array.isArray(data.scenes) ? data.scenes : [];
    if (!scenes.length) throw new Error("大模型没有拆出场次");
    return { scenes: scenes, source: "llm", llmError: "" };
  } catch (err) {
    return {
      scenes: fallback,
      source: "rules",
      llmError: err && err.message ? err.message : "服务端大模型不可用",
    };
  }
}

export async function parseScriptText(text, llm) {
  const fallback = ruleScenes(text);
  if (llm && llm.useBackend) return parseViaBackend(text, llm, fallback);
  if (!llm || !llm.key || !llm.baseUrl || !llm.model) {
    return { scenes: fallback, source: "rules", llmError: "" };
  }
  const base = String(llm.baseUrl).replace(/\/+$/, "");
  try {
    const res = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + llm.key,
      },
      body: JSON.stringify({
        model: llm.model,
        temperature: 0.1,
        messages: [
          {
            role: "system",
            content: "你是剧本场次拆解器。只输出 JSON 数组，不要解释。每项字段：title, location, slot, storyTime, indoor, openHours, note, transition, searchKeywords, moodTags。slot 只能是 dawn、wide、dusk、night。location 保留剧本明示的地名；没有地名就保留场景描述，不编造真实地点。searchKeywords 是 1 到 4 个能直接放进高德地图搜索框的短词（如「老街」「古桥」「旧书店」「滨江步道」），把文学化的场景描述翻译成真实存在的地点类型，不要编造具体店名。moodTags 是 2 到 4 个画面氛围词（如「潮湿」「怀旧」「霓虹」）。note 简要保留角色、动作和环境线索。仅明确倒叙、跳时或换场时 transition 写 cut，否则留空。",
          },
          { role: "user", content: String(text).slice(0, 6000) },
        ],
      }),
    });
    if (!res.ok) throw new Error("大模型接口 " + res.status);
    const data = await res.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    const scenes = parseModelJson(content);
    if (!scenes.length) throw new Error("大模型没有拆出场次");
    return { scenes: scenes, source: "llm", llmError: "" };
  } catch (err) {
    return {
      scenes: fallback,
      source: "rules",
      llmError: err && err.message ? err.message : "大模型不可用",
    };
  }
}
