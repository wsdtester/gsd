/* 场景母版和打卡图卡的面板标记。判断在 scene-master / checkin-card，这里只排版。 */

import { FIT_LABEL, SHOT_LABEL } from "./scene-master.js";

// 模拟数据不能标成高德检索：MOCK 开头的编号，或开着 mock 时的检索结果
export function isMockCandidate(cand, mockOn) {
  return /^MOCK/.test((cand && cand.poiId) || "") || !!(mockOn && cand && cand.source === "amap-js");
}

export function sourceLabel(cand, mockOn, recorded) {
  if (isMockCandidate(cand, mockOn)) return "演示数据";
  if (!cand || cand.source !== "amap-js") return "内置样例";
  return recorded ? "高德回放" : "高德检索";
}

export const DOCK_TABS = [["view", "看点"], ["prompt", "三镜 Prompt"], ["setup", "设置"]];

const known = (value) => Number.isFinite(value);
const num = (value) => Math.round(value * 10) / 10;

// 机位罗盘：上北下南。只画已经算出来的朝向、太阳和地标方位
export function compassSvg(view, esc) {
  const cx = 170, cy = 99, r = 82;
  const at = (deg, len) => [num(cx + Math.sin(deg * Math.PI / 180) * len), num(cy - Math.cos(deg * Math.PI / 180) * len)];
  const sector = (center, cls) => {
    const a = at(center - 45, r), b = at(center + 45, r);
    return '<path class="' + cls + '" d="M' + cx + " " + cy + "L" + a.join(" ") + "A" + r + " " + r + " 0 0 1 " + b.join(" ") + 'Z"/>';
  };
  const text = (pos, cls, value, anchor) => '<text class="' + cls + '" x="' + pos[0] + '" y="' + num(pos[1] + 4) +
    '" text-anchor="' + (anchor || "middle") + '">' + esc(value) + "</text>";
  const heading = known(view.heading) ? view.heading : 0;
  const sun = view.sun && known(view.sun.az) && known(view.sun.alt) && view.sun.alt > -4 && !view.indoor ? view.sun : null;

  const used = [];
  const named = new Set();
  const marks = (view.marks || []).filter((m) => known(m.bearing)).slice()
    .sort((a, b) => (a.meters || 0) - (b.meters || 0)).slice(0, 6).map((mark) => {
      const len = Math.min(r - 6, Math.max(22, r * ((mark.meters || 300) / 600)));
      const dot = at(mark.bearing, len);
      const right = dot[0] >= cx;
      const label = [right ? r + cx + 8 : cx - r - 8, dot[1]];
      // 同一侧的标签挨得太近就只留圆点，不叠字
      const clash = named.has(mark.name) || used.some((u) => u.right === right && Math.abs(u.y - label[1]) < 13);
      if (!clash) { used.push({ right: right, y: label[1] }); named.add(mark.name); }
      const cls = mark.visibility === "confirmed" ? "cp-mark is-sure" : "cp-mark";
      return (clash ? "" : '<path class="cp-lead" d="M' + dot.join(" ") + "L" + (label[0] + (right ? -3 : 3)) + " " + label[1] + '"/>') +
        '<circle class="' + cls + '" cx="' + dot[0] + '" cy="' + dot[1] + '" r="4"><title>' + esc(mark.name) + "</title></circle>" +
        (clash ? "" : text(label, "cp-name", String(mark.name || "").slice(0, 6), right ? "start" : "end"));
    }).join("");

  return '<svg class="compass" viewBox="0 0 340 192" role="img" aria-label="机位朝向 ' + Math.round(heading) + '度">' +
    '<circle class="cp-ring" cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>' +
    '<circle class="cp-ring cp-ring--in" cx="' + cx + '" cy="' + cy + '" r="' + r / 2 + '"/>' +
    sector(heading, "cp-front") + sector((heading + 180) % 360, "cp-back") +
    text([cx, cy - r - 8], "cp-north", "N") +
    text(at(heading, r * 0.66), "cp-front-label", "正打") + text(at((heading + 180) % 360, r * 0.66), "cp-back-label", "反打") +
    marks +
    (sun ? '<path class="cp-sunray" d="M' + cx + " " + cy + "L" + at(sun.az, r).join(" ") + '"/>' +
      '<circle class="cp-sun" cx="' + at(sun.az, r)[0] + '" cy="' + at(sun.az, r)[1] + '" r="11"/>' +
      text(at(sun.az, r), "cp-sun-alt", Math.round(sun.alt) + "°") : "") +
    '<circle class="cp-cam" cx="' + cx + '" cy="' + cy + '" r="6"/>' +
    "</svg>";
}

// 推荐理由只挑三条最能说明问题的客观证据
export function pickReason(parts) {
  const rules = [
    [/^地名命中$/, () => "地名命中"],
    [/^命中场景类型$/, () => "场景类型吻合"],
    [/滨水线索/, () => "临水"],
    [/历史风貌/, () => "有老街风貌"],
    // 步行近才算优点，超过 25 分钟只进风险提示
    [/步行 (\d+) 分钟/, (m) => Number(m[1]) <= 25 ? "步行 " + m[1] + " 分钟" : ""],
    [/水岸\/桥\/广场/, () => "构图开阔"],
    [/风貌业态纯 (\d+)%/, (m) => "风貌纯度 " + m[1] + "%"],
    [/(\d+) 个地图地标/, (m) => m[1] + " 个地标"],
    [/开阔机位|机位线索/, () => "有开阔机位"],
  ];
  const out = [];
  for (const [re, text] of rules) {
    const hit = (parts || []).map((part) => re.exec(part)).find(Boolean);
    const value = hit && text(hit);
    if (value) out.push(value);
    if (out.length === 3) break;
  }
  return out.join(" · ");
}

// 剧本要什么 → 找到哪几处：让"以剧找景"的过程看得见
export function chainHtml(view, esc) {
  const found = view.found || [];
  if (!(view.want || []).length && !found.length) return "";
  const row = (label, items) => '<div class="chain-row"><span class="chain-label">' + label + '</span><div class="chain-items">' + items + "</div></div>";
  return '<div class="dock-chain">' +
    row("剧本要", (view.want || []).map((text) => '<span class="chain-want">' + esc(text) + "</span>").join("")) +
    row("找到 " + found.length + " 处", found.map((item) =>
      '<button type="button" class="chain-cand' + (item.on ? " is-on" : "") + (item.risk ? " has-risk" : "") +
      '" data-dock-cand="' + esc(item.idx) + '" aria-pressed="' + !!item.on + '" title="' +
      esc(item.name + (item.best ? " · 推荐" : "") + (item.risk ? " · 有风险" : "")) + '">' +
      (item.best ? "★ " : item.risk ? "⚠ " : "") + "<span>" + esc(item.name) + "</span><b>" + esc(item.score) + "</b></button>").join("")) +
    "</div>";
}

function statHtml(stat, esc) {
  const empty = stat.value == null || stat.value === "";
  return '<div class="dock-stat' + (empty ? " is-empty" : "") + (stat.bad ? " is-bad" : "") + '">' +
    "<span>" + esc(stat.label) + "</span>" +
    "<b>" + esc(empty ? "待核对" : stat.value) + (!empty && stat.unit ? "<i>" + esc(stat.unit) + "</i>" : "") + "</b>" +
    "<em>" + esc(stat.sub || "") + "</em></div>";
}

export function capacityBarsHtml(dims, advice, esc) {
  if (!(dims || []).length) return '<p class="master-muted">周边承接数据待核对。</p>';
  return '<div class="cap-bars">' + dims.map((row) => {
    const share = row.max ? Math.round(row.score / row.max * 100) : 0;
    return '<div class="cap-bar' + (share < 40 ? " is-weak" : "") + '" title="' + esc(row.text) + '"><div><span>' + esc(row.label) + "</span><b>" +
      esc(row.score) + "/" + esc(row.max) + '</b></div><i><s style="width:' + share + '%"></s></i></div>';
  }).join("") + "</div>" +
    ((advice || []).length ? '<p class="cap-tip master-muted">导流：' + esc(advice[0]) + "</p>" : "");
}

export function tradeBarHtml(mix, labels, colors, esc) {
  const total = (mix || []).reduce((n, v) => n + (Number(v) || 0), 0);
  if (!total) return '<p class="master-muted">周边业态数据待核对。</p>';
  const rows = mix.map((value, i) => ({ label: labels[i], color: colors[i], share: Math.round((Number(value) || 0) / total * 100) }))
    .filter((row) => row.share > 0).sort((a, b) => b.share - a.share);
  return '<div class="trade-bar">' + rows.map((row) =>
    '<i style="flex:' + row.share + ";background:" + row.color + '" title="' + esc(row.label + " " + row.share + "%") + '"></i>').join("") +
    '</div><div class="trade-legend">' + rows.map((row) =>
      '<span><i style="background:' + row.color + '"></i>' + esc(row.label) + " <b>" + row.share + "%</b></span>").join("") + "</div>";
}

export function spatialDockHtml(view, esc) {
  const head = '<aside class="master-dock" id="sceneMasterDock" aria-label="高德空间母版">';
  if (view.pending) {
    return head + '<p class="master-script dock-pending">' + esc(view.action || "") + "</p>" +
      '<p class="master-warn">没有可用地点。修改剧本中的场景描述，或缩小到你熟悉的街区，再试一次。</p></aside>';
  }
  const tab = DOCK_TABS.some((row) => row[0] === view.tab) ? view.tab : "view";
  const field = (key, label, value, placeholder) =>
    '<label class="master-line"><span>' + label + '</span><input data-space-field="' + key + '" value="' +
    esc(value || "") + '" placeholder="' + placeholder + '"/></label>';
  const bibleField = (key, label, value, placeholder) =>
    '<label class="master-line"><span>' + label + '</span><input data-bible-field="' + key + '" value="' +
    esc(value || "") + '" placeholder="' + placeholder + '"/></label>';
  const chips = (list, cls) => (list || []).map((text) => '<span class="fact-chip ' + cls + '">' + esc(text) + "</span>").join("");
  const section = (title, body, note, action) => '<section class="dock-section"><h4>' + title +
    (note ? "<small>" + esc(note) + "</small>" : "") + (action || "") + "</h4>" + body + "</section>";
  const pane = (key, body) => '<div class="dock-pane" data-dock-pane="' + key + '"' + (tab === key ? "" : " hidden") + ">" + body + "</div>";

  const hero = '<div class="dock-hero dock-hero--' + esc(view.tone || "noon") + '">' +
    (view.art ? '<img alt="本场画面" src="' + esc(view.art) + '"/>' : "") +
    '<span class="dock-source">' + (view.pick ? "<b" + (view.pick === "推荐" ? ' class="is-best"' : "") + ">" + esc(view.pick) + "</b>" : "") +
    esc(view.source || "") + "</span>" +
    '<div class="dock-hero-foot"><div><strong>' + esc(view.place || "待选景") + "</strong>" +
    (view.reason || view.time ? "<span>" + esc(view.reason || view.time) + "</span>" : "") + "</div>" +
    '<button type="button" id="lockSpaceBtn"' + (view.locked ? " disabled" : "") + ">" +
    (view.locked ? "已采用此地点" : "采用此地点") + "</button></div></div>";

  const altitude = view.sun && known(view.sun.alt) ? " · 太阳高度角 " + Math.round(view.sun.alt) + "°" : "";
  const lightLine = view.indoor ? "室内戏 · 地图不能确认站位和窗光"
    : view.lightText ? view.lightText + altitude : "没有可用的室外光影推算";
  const compass = compassSvg(view, esc) + '<p class="compass-light">' + esc(lightLine) + "</p>";

  const risks = (view.risks || []).map((text) => '<p class="dock-risk">⚠ ' + esc(text) + "</p>").join("");
  const subButton = '<button type="button" class="dock-sub-btn" data-space-sub="1">找同风貌平替</button>';
  const viewPane = chainHtml(view, esc) + hero +
    '<div class="dock-stats">' + (view.stats || []).map((stat) => statHtml(stat, esc)).join("") + "</div>" +
    (risks ? '<div class="dock-risks">' + subButton + risks + "</div>" : "") +
    section("光影罗盘", compass, known(view.heading) ? "朝向 " + Math.round(view.heading) + "°" : "") +
    section("剧后承接度", capacityBarsHtml(view.capacityDims, view.capacityAdvice, esc),
      known(view.capacityScore) ? view.capacityScore + "/100 · " + (view.capacity || "") : "") +
    section("500m 业态", tradeBarHtml(view.mix, view.mixLabels || [], view.mixColors || [], esc), "", risks ? "" : subButton);

  const platform = (view.platforms || []).map((item) =>
    '<button type="button" class="plat-btn' + (item.on ? " is-active" : "") + '" data-plat="' + esc(item.id) + '">' + esc(item.label) + "</button>").join("");
  const shotBlocks = (view.shots || []).map((shot) =>
    '<details class="shot-pack" open><summary>' + esc(shot.label) + (shot.expanded ? " · AI 导演扩写" : "") + '</summary>' +
    '<textarea readonly aria-label="' + esc(shot.label) + '">' + esc(shot.text) + '</textarea>' +
    '<div class="shot-pack-actions"><button type="button" data-space-copy="' + esc(shot.id) + '">复制这一镜</button>' +
    (shot.negative ? '<button type="button" data-space-copy-neg="' + esc(shot.id) + '">复制负向词</button>' : '') +
    '</div>' +
    (shot.negative ? '<p class="master-muted shot-neg">负向参考：' + esc(shot.negative) + '</p>' : '') +
    '</details>').join("");
  const promptPane =
    (view.action ? '<p class="master-script">' + esc(view.action) + "</p>" : "") +
    '<div class="plat-row">' + platform + "</div>" +
    '<div class="fact-row"><b>' + esc(view.factLabel || "高德事实") + "</b>" + chips(view.anchors, "is-fact") + "</div>" +
    '<div class="fact-row"><b>画面补全</b>' + chips(view.fills, "is-fill") + "</div>" +
    '<div class="shot-pack-actions dock-actions"><button type="button" data-space-copy="environment">复制空间段</button>' +
    '<button type="button" data-space-copy="all">复制三镜</button>' +
    '<button type="button" data-space-expand="1" title="可选增强：填入自己的大模型 Key 后，由大模型润色镜头与氛围；未填写时使用高德确定性空间骨架，零费用"' + (view.expandBusy ? " disabled" : "") + '>' +
    (view.expandBusy ? "AI 导演扩写中…" : view.expandedAny ? "重新扩写" : "AI 导演扩写") + "</button></div>" +
    shotBlocks;

  const marks = (view.landmarks || []).map((item) =>
    '<label class="master-check"><input type="checkbox" data-space-visible="' + esc(item.id) + '"' +
    (item.visibility === "confirmed" ? " checked" : "") + "/> " + esc(item.name) +
    ' <small>' + esc(item.inFrame ? "朝向扇区内" : "朝向扇区外") + "</small></label>"
  ).join("");
  const frame = view.frameUrl
    ? '<img class="master-ref" alt="已上传的漫剧画面" src="' + esc(view.frameUrl) + '"/>' : "";
  const lightWarn = (view.lightChecks || []).map((row) =>
    '<p class="' + (row.bad ? "master-warn" : "master-muted") + '">☀ ' + esc(row.text) + "</p>").join("");
  const setupPane =
    section("地点与机位",
      '<p class="master-muted">' + esc(view.source + (view.poiId ? " · " + view.poiId : "")) + "</p>" +
      '<p class="master-muted">' + esc(view.camera) + "</p>" +
      ((view.evidence || []).length ? '<div class="fact-row"><b>选这里的依据</b>' + chips(view.evidence, "is-fact") + "</div>" : "") +
      (view.mirror ? '<p class="master-muted">正反打光比 · ' + esc(view.mirror) + "</p>" : "") + lightWarn +
      ((view.cameras || []).length ? '<label class="master-line"><span>候选机位</span><select data-space-field="cameraChoice">' +
        option("", "自动推荐", view.cameraChoice) + view.cameras.map((cam) => option(esc(cam.key), esc(cam.name), esc(view.cameraChoice))).join("") +
        "</select></label>" : "") +
      '<label class="master-line"><span>与上一场</span><select data-space-field="transition">' +
      option("", "检查步行衔接", view.transition) + option("cut", "切场 / 倒叙", view.transition) +
      "</select></label>") +
    section("实景可见地标",
      '<p class="master-muted">方位来自地图，已按画面左右/远近写进 Prompt；到现场看到后勾选，核对清单会随之减少。</p>' +
      ((view.checks || []).length ? '<details class="master-checks"><summary>待现场核对 ' + view.checks.length + " 项</summary>" +
        view.checks.map((text) => '<p class="master-muted">' + esc(text) + "</p>").join("") + "</details>" : "") +
      (marks || '<p class="master-muted">暂无相关地标线索。</p>')) +
    section("画风与角色",
      '<label class="master-line"><span>画风</span><select data-bible-field="style">' +
        (view.styles || []).map((item) => option(esc(item.id), esc(item.label), view.style)).join("") + "</select></label>" +
      bibleField("styleText", "自定义画风", view.styleText, "可选，填了会覆盖上面的预设") +
      bibleField("character", "主角外观", view.character, "例如：阿禾，齐肩短发，米白风衣，红围巾") +
      bibleField("oppositeCharacter", "对手外观", view.oppositeCharacter, "可选，双人反打时填对面角色外观") +
      '<label class="master-line"><span>第三镜</span><select data-space-field="shotMode">' +
        option("", "自动判断（单人特写 / 双人反打）", view.shotMode) +
        option("solo", "单人特写反应", view.shotMode) +
        option("dialogue", "双人 180° 反打", view.shotMode) + "</select></label>" +
      '<label class="master-line"><span>视线朝向</span><select data-space-field="screenSide">' +
        option("", "未定（只保持同一视线轴）", view.screenSide) + option("左", "正打人物朝画面左", view.screenSide) +
        option("右", "正打人物朝画面右", view.screenSide) + "</select></label>" +
      field("material", "实景特征", view.material, "可选，只填实际看到的材质或结构") +
      '<p class="master-muted">画风和角色外观是全剧共用设定，三镜、各场都会带上。</p>') +
    section("漫剧成片 / 分镜图", frame +
      '<div class="shot-pack-actions"><label class="file-btn">' + (view.frameUrl ? "换一张" : "上传这一场的成片") +
      '<input type="file" accept="image/*" data-space-frame="1" hidden /></label></div>' +
      '<p class="master-muted">上传后，打卡海报上半是你的漫剧画面、下半是高德 POI 照片或 3D 机位的实景参考，上下对照；没传时只用实景参考。</p>');

  return head + '<div class="dock-tabs" role="tablist">' + DOCK_TABS.map((row) =>
    '<button type="button" role="tab" data-dock-tab="' + row[0] + '" aria-selected="' + (tab === row[0]) + '">' + row[1] + "</button>").join("") +
    "</div>" + pane("view", viewPane) + pane("prompt", promptPane) + pane("setup", setupPane) + "</aside>";
}

function fitClass(status) {
  if (status === "match") return "is-match";
  if (status === "miss") return "is-miss";
  return "is-unknown";
}

export function masterDockHtml(view, esc) {
  const requirements = (view.requirements || []).map(function (row) {
    const fits = (row.fits || []).map(function (fit) {
      return '<button type="button" class="fit-chip ' + fitClass(fit.status) + '" data-fit-req="' + esc(row.id) + '" data-fit-cand="' + esc(fit.candidateId) + '" data-fit-status="' + esc(fit.status) + '" title="点击改判断。没有现场证据时保持待确认，不看业态分数">' +
        esc(fit.name) + " · " + esc(FIT_LABEL[fit.status] || "待确认") + "</button>";
    }).join("");
    return '<label class="master-req">' +
      '<input type="text" data-req-text="' + esc(row.id) + '" value="' + esc(row.text) + '"/>' +
      '<button type="button" class="master-icon" data-req-del="' + esc(row.id) + '" aria-label="删除条件">×</button>' +
      "</label>" +
      '<div class="fit-row">' + (fits || '<span class="master-muted">这场还没有候选点</span>') + "</div>";
  }).join("");
  const marks = (view.landmarks || []).map(function (mark) {
    return '<label class="master-line"><span>' + esc(mark.name) + '</span><select data-lm-vis="' + esc(mark.id) + '">' +
      option("unknown", "待确认", mark.visibility) +
      option("hint", "仅方位", mark.visibility) +
      option("confirmed", "已看见", mark.visibility) +
      "</select></label>";
  }).join("");
  const plates = (view.stalePlates || []).map(function (plate) {
    const thumb = plate.url ? '<img alt="" src="' + esc(plate.url) + '"/>' : "";
    return '<div class="stale-plate">' + thumb + "<span>" + esc(plate.reason || "只可回看") + "</span></div>";
  }).join("");
  const shots = (view.shots || []).map(function (shot) {
    const thumb = shot.importUrl ? '<img alt="" src="' + esc(shot.importUrl) + '"/>' : "";
    return '<section class="shot-pack" data-shot-drop="' + esc(shot.id) + '">' +
      '<div class="shot-pack-head"><strong>' + esc(shot.label || SHOT_LABEL[shot.id]) + "</strong><span>" + esc(shot.review) + "</span></div>" +
      '<textarea data-shot-prompt="' + esc(shot.id) + '" spellcheck="false">' + esc(shot.prompt) + "</textarea>" +
      '<div class="shot-pack-actions">' +
      '<button type="button" data-copy-shot="' + esc(shot.id) + '">复制这一镜</button>' +
      '<label class="file-btn">导回图片<input type="file" accept="image/*" data-shot-file="' + esc(shot.id) + '" hidden /></label>' +
      '<button type="button" data-approve-shot="' + esc(shot.id) + '"' + (shot.canApprove ? "" : " disabled") + ">标为定稿</button>" +
      "</div>" +
      (thumb ? '<div class="shot-import">' + thumb + "</div>" : "") +
      "</section>";
  }).join("");
  const ref = view.reference && view.reference.url
    ? '<img class="master-ref" alt="主参考" src="' + esc(view.reference.url) + '"/><p class="master-muted">' + esc(view.reference.note) + "</p>"
    : '<p class="master-muted">还没有主参考。可以跳过，未确认的图不会标成已核实。</p>';
  return '<aside class="master-dock" id="sceneMasterDock" aria-label="场景母版">' +
    '<div class="master-head"><strong>场景母版</strong><span>' + esc(view.placeName || "未锁景") + "</span></div>" +
    (view.pending ? '<p class="master-warn">这一场没有检索到地点，仍留在画布上。不会用分数凑一个景。</p>' : "") +
    '<p class="master-script">' + esc(view.scriptAction || "剧本没有写下动作") + "</p>" +
    '<div class="master-block"><div class="master-label">这场需要什么</div>' + requirements +
    '<button type="button" class="master-add" id="addRequirementBtn">加一条条件</button></div>' +
    '<div class="master-block"><div class="master-label">锁定的景</div>' +
    (view.pending ? "" : '<button type="button" id="lockSceneBtn">' + (view.locked ? "重新锁定当前候选" : "锁定当前候选") + "</button>") +
    '<p class="master-muted">' + esc(view.lockNote || "") + "</p></div>" +
    '<div class="master-block"><div class="master-label">主参考</div>' + ref +
    '<div class="shot-pack-actions"><label class="file-btn">上传图片<input type="file" accept="image/*" id="masterRefFile" hidden /></label>' +
    '<select id="masterRefKind"><option value="photo">实景照片</option><option value="generated">生成参考</option><option value="schematic">构图示意</option></select></div>' +
    (plates ? '<div class="master-label">旧图回看</div>' + plates : "") +
    "</div>" +
    '<div class="master-block"><div class="master-label">在地辨识</div>' +
    (marks || '<p class="master-muted">地图还没有给出地标。有了也只是方位，看见了再改成已看见。</p>') +
    "</div>" +
    '<div class="master-block"><div class="master-label">人物、服装、光线</div>' +
    '<label class="master-line"><span>站位</span><input data-block="characters" value="' + esc(view.blocking.characters) + '"/></label>' +
    '<label class="master-line"><span>道具</span><input data-block="props" value="' + esc(view.blocking.props) + '"/></label>' +
    '<label class="master-line"><span>视线</span><select data-block="screen">' +
    option("", "未定", view.blocking.screenSide) + option("左", "画面左", view.blocking.screenSide) + option("右", "画面右", view.blocking.screenSide) +
    "</select></label>" +
    '<label class="master-line"><span>服装</span><input id="masterCostume" value="' + esc(view.costume) + '"/></label>' +
    '<label class="master-line"><span>时间</span><input id="masterTime" value="' + esc(view.timeNote) + '"/></label>' +
    '<label class="master-line"><span>光线</span><input id="masterLight" value="' + esc(view.lightNote) + '"/></label>' +
    '<label class="master-check"><input type="checkbox" id="masterBlockOk"' + (view.blocking.confirmed ? " checked" : "") + "/> 站位已在现场确认</label>" +
    '<div class="master-label">入口</div>' +
    (view.entrances || []).map(function (door) {
      return '<div class="master-line"><span>' + esc(door.name) + '</span><button type="button" data-door-del="' + esc(door.id) + '">移除</button></div>';
    }).join("") +
    '<div class="shot-pack-actions"><input id="entranceName" placeholder="巷口、门厅、步道入口" value=""/><button type="button" id="addEntranceBtn">记下入口</button></div>' +
    '<label class="master-check"><input type="checkbox" id="masterLightOk"' + (view.lightConfirmed ? " checked" : "") + "/> 我已在现场确认这个光线</label>" +
    (view.suggestedLight ? '<button type="button" id="useSuggestedLight">填入地图推算，仍标为未确认</button>' : "") +
    "</div>" +
    '<div class="master-block"><div class="master-label">三镜</div>' + shots +
    '<button type="button" id="downloadThreeShotBtn">下载这一场三镜包</button></div>' +
    "</aside>";
}

function option(value, label, current) {
  return '<option value="' + value + '"' + (current === value ? " selected" : "") + ">" + label + "</option>";
}

export function checkinSectionHtml(view, esc) {
  const rows = (view.scenes || []).map(function (scene) {
    const shots = (scene.shots || []).map(function (shot) {
      return '<div class="checkin-shot"><span>' + esc(shot.label) + " · " + esc(shot.review) + "</span>" +
        (shot.publish ? '<button type="button" data-dl-card="' + esc(scene.id) + '" data-dl-shot="' + esc(shot.id) + '">下载图卡</button>' : "<em>" + esc(shot.reason) + "</em>") +
        "</div>";
    }).join("");
    return '<article class="checkin-scene" data-checkin-scene="' + esc(scene.id) + '">' +
      "<h3>" + esc(scene.name) + "</h3>" +
      '<label class="master-line"><span>对外</span><select data-publish-mode="' + esc(scene.id) + '">' +
      option("private", "不公开", scene.publishMode) +
      option("prototype", "原型参考", scene.publishMode) +
      option("replica", "可复刻", scene.publishMode) +
      "</select></label>" +
      (scene.publishMode === "replica"
        ? '<label class="master-line"><span>站位</span><input data-stand-name="' + esc(scene.id) + '" value="' + esc(scene.standName) + '"/></label>' +
          '<label class="master-line"><span>能否进入</span><select data-stand-public="' + esc(scene.id) + '">' +
          option("unknown", "待确认", scene.publicAccess) + option("yes", "游客可到", scene.publicAccess) + option("no", "不开放", scene.publicAccess) +
          "</select></label>" +
          '<label class="master-line"><span>与画面</span><select data-stand-match="' + esc(scene.id) + '">' +
          option("unknown", "待确认", scene.matchesFrame) + option("yes", "对得上", scene.matchesFrame) + option("no", "对不上", scene.matchesFrame) +
          "</select></label>" +
          '<button type="button" data-confirm-stand="' + esc(scene.id) + '">确认当前机位可公开</button>' +
          '<p class="master-muted">' + esc(scene.standNote) + "</p>"
        : "") +
      shots +
      "</article>";
  }).join("");
  return '<div class="wide-box checkin-box">' +
    '<div class="wide-box-title"><span>定稿打卡图卡</span><span>扫码是步行导航，不是专属地图</span></div>' +
    '<p class="master-muted">' + esc(view.note) + "</p>" +
    (view.mapNote ? '<p class="master-warn">' + esc(view.mapNote) + "</p>" : "") +
    rows +
    '<button type="button" id="downloadCheckinZip">下载可公开的图卡</button>' +
    "</div>";
}
