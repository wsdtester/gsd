// 场标行，如【水巷石板岸 · 16:40 黄昏 · 低角度西晒侧逆光】；不是场标则返回 null。
export function parseSlugLine(line) {
  const match = /^【(.+)】$/.exec(String(line || "").trim());
  if (!match) return null;
  const slug = { setting: "", place: "", time: "", period: "", light: "", hours: "", flashback: false };
  for (const part of match[1].split("·").map((item) => item.trim()).filter(Boolean)) {
    const clock = /^(\d{1,2}[:：]\d{2})\s*(.*)$/.exec(part);
    if (clock) {
      slug.time = clock[1];
      slug.period = clock[2];
    } else if (part.startsWith("营业")) slug.hours = part;
    else if (/闪回|倒叙|叙事跳回/.test(part)) slug.flashback = true;
    else if (/^半?[内外]景(\/半?[内外]景)*$/.test(part)) slug.setting = part;
    else if (!slug.place) slug.place = part;
    else if (!slug.light) slug.light = part;
  }
  return slug;
}

// 把「建立镜头：……」这类前缀提成景别标签，其余留作正文；台词和拍摄提示不受影响。
export function splitShotLabels(lines) {
  const shots = [];
  const prose = lines.map((line) => {
    const match = /^([^：:，。“”]{2,10})[：:]\s*(.+)$/.exec(line);
    if (!match || /提示/.test(match[1]) || !/镜|景|特写|跟拍|广角|建立|闪回|正打|反打/.test(match[1])) return line;
    shots.push(match[1].replace(/（cut）/i, ""));
    return match[2];
  });
  return { shots, prose };
}

// 剧本整段压成给面板和 Prompt 用的动作描述：去掉场标、景别前缀、台词和提示，只保留完整句子
export function cleanAction(lines, max = 120) {
  const kept = (lines || []).map((line) => String(line).trim())
    .filter((line) => line && !parseSlugLine(line) && !/^(分镜|拍摄)提示/.test(line));
  const prose = splitShotLabels(kept).prose.filter((line) => !/^[^。！？“”]{1,16}[：:]\s*“/.test(line)).join("");
  let out = "";
  for (const sentence of prose.match(/[^。！？]*[。！？]/g) || [prose]) {
    if (out && (out + sentence).length > max) break;
    out += sentence;
  }
  return out.trim();
}

export function scriptInputKey({ text, city, area, scope, ring }) {
  const polygon = scope === "polygon";
  return JSON.stringify([String(text || "").trim(), city, polygon ? "polygon" : "city",
    polygon ? (ring || []) : String(area || "").trim()]);
}

// 两阶段：
// - 剧本页（第 1 步）只看剧本，canEnter 仅取决于是否已选定非空剧本，不调用高德。
// - 勘景页（第 2 步）负责检索与推荐：canParse 表示可以发起检索，ready 表示当前城市/取景范围的结果已就绪。
export function scriptStepState({ chosen, text, key, resultKey, parsing }) {
  const canEnter = !!chosen && !!String(text || "").trim();
  return {
    canEnter,
    canParse: canEnter && !parsing,
    ready: canEnter && !parsing && !!resultKey && key === resultKey,
  };
}
