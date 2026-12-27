// AI 导演扩写：大模型只补镜头语言和氛围，高德事实（地名、光影方位、地标方位、天气）必须原样保留。
// 骨架 Prompt 来自 compileSpacePrompts；这里不改骨架，只负责请求、解析和事实校验。

const SHOTS = ["establishing", "facing", "reverse"];

export function directorMessages(compiled, extra) {
  const facts = (compiled.anchors || []).join("；");
  const meta = compiled.meta || {};
  const shotMode = meta.shotMode || "dialogue";
  const wantEn = /comfyui/i.test(String((extra && extra.platform) || "")) || (extra && extra.lang === "en");
  const enRule = wantEn
    ? "7) 因为目标平台是 ComfyUI，除 establishing、facing、reverse 外，再额外输出 establishingEn、facingEn、reverseEn（纯英文正向 Prompt，不得出现汉字，保留可见的建筑材质、光线方向和镜头语言）。"
    : "";
  return [
    {
      role: "system",
      content: "你是漫剧分镜导演，替 AI 绘图/视频工具改写画面描述。只输出 JSON 对象，字段 establishing、facing、reverse（必要时含 establishingEn、facingEn、reverseEn），值为整段正向 Prompt。" +
        "硬性规则：1) 骨架里出现的地名、地标名、光线类型（逆光/侧光/来光/蓝调/夜景）、天气必须逐字保留，不得改动或删除；" +
        "2) 不得新增骨架里没有的真实地名、店名或地标，但要结合地域风貌与业态把冷门地名翻译成可见的建筑材质、街巷尺度与环境细节；" +
        "3) 在镜头运动、景深、前中远景层次、人物与环境的关系、氛围上做扩写，动作对应的运镜要自然贴合剧情；" +
        "4) 当第三镜模式为 solo 时，reverse 必须是主角的近景特写或细节反应镜头，严禁凭空编造对面人物；当模式为 dialogue 时，正打拍主角、反打拍对手角色，保持同一条视线轴且反打光比与正打相反；" +
        "5) 画风和人物外观按“画风”“主角外观”“对手外观”原样沿用，不要换风格或换造型；" +
        "6) 每段不超过 220 字；只写画面里看得见的内容，不写“避免”类负面词，不写“光影：”“镜头：”类表单标签，也不写“未现场确认”“地图方位”之类核验用语。" + enRule,
    },
    {
      role: "user",
      content: JSON.stringify({
        高德事实: facts,
        剧情动作: (extra && extra.beat) || "",
        氛围词: (extra && extra.mood) || [],
        画风: (meta.style && meta.style.zh) || "",
        主角外观: meta.character || "",
        对手外观: meta.oppositeCharacter || "",
        第三镜模式: shotMode,
        目标平台: (extra && extra.platform) || "",
        骨架: { establishing: compiled.establishing, facing: compiled.facing, reverse: compiled.reverse },
      }),
    },
  ];
}

const LIGHT_KEYS = /逆光|侧光|来光|蓝调|夜景/;
const CJK_RE = /[\u4e00-\u9fff]/;

// 每一镜必须保留：地名、朝向里的地标名、光线类型。否则这一镜退回骨架。
// 核验用语（“未现场确认”等）不再进正向 Prompt，所以也不再要求保留。
export function mustKeep(compiled, shot) {
  const part = compiled.parts && compiled.parts[shot];
  if (!part) return [];
  const keep = [compiled.place].concat(part.markNames || []);
  const light = LIGHT_KEYS.exec(part.light || "");
  if (light) keep.push(light[0]);
  return keep.filter((fact, i, all) => fact && all.indexOf(fact) === i);
}

export function parseDirectorJson(text, compiled) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("大模型没有返回 JSON");
  const data = JSON.parse(raw.slice(start, end + 1));
  const out = {};
  const dropped = [];
  SHOTS.forEach((shot) => {
    const value = String(data[shot] || "").trim();
    if (!value) return;
    const missing = mustKeep(compiled, shot).filter((fact) => value.indexOf(fact) < 0);
    if (missing.length) { dropped.push(shot); return; }
    out[shot] = value;
  });
  SHOTS.forEach((shot) => {
    const enKey = shot + "En";
    const enVal = String(data[enKey] || "").trim();
    if (enVal && !CJK_RE.test(enVal)) out[enKey] = enVal;
  });
  if (!SHOTS.some((shot) => out[shot] || out[shot + "En"])) throw new Error("扩写丢掉了高德事实，已全部丢弃");
  out.dropped = dropped;
  return out;
}

// llm.useBackend 时走同源 Go 后端 /api/llm/director，事实校验在服务端再做一遍；直连分支保持原样。
async function requestDirectorViaBackend(compiled, extra, llm, send) {
  const base = String(llm.backendBase || "").replace(/\/+$/, "");
  const res = await send(base + "/api/llm/director", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ compiled: compiled, extra: extra || {} }),
  });
  const data = await res.json().catch(function () { return {}; });
  if (!res.ok || !data.ok) throw new Error(data.error || "服务端大模型 " + res.status);
  const out = {};
  ["establishing", "facing", "reverse", "establishingEn", "facingEn", "reverseEn"].forEach(function (shot) {
    if (typeof data[shot] === "string" && data[shot]) out[shot] = data[shot];
  });
  if (!SHOTS.some((shot) => out[shot] || out[shot + "En"])) throw new Error("扩写丢掉了高德事实，已全部丢弃");
  out.dropped = Array.isArray(data.dropped) ? data.dropped : [];
  return out;
}

export async function requestDirector(compiled, extra, llm, fetchImpl) {
  const send = fetchImpl || fetch;
  if (llm && llm.useBackend) return requestDirectorViaBackend(compiled, extra, llm, send);
  const base = String(llm.baseUrl).replace(/\/+$/, "");
  const res = await send(base + "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + llm.key },
    body: JSON.stringify({ model: llm.model, temperature: 0.6, messages: directorMessages(compiled, extra) }),
  });
  if (!res.ok) throw new Error("大模型接口 " + res.status);
  const data = await res.json();
  const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
  return parseDirectorJson(content, compiled);
}
