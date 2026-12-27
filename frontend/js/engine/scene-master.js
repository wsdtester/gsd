/* 漫剧场景母版：按这场戏的条件锁景，图片与定稿按版本失效。不读取业态分数。 */

export const SHOT_IDS = ["establishing", "facing", "reverse"];

export const SHOT_LABEL = {
  establishing: "建立镜头",
  facing: "人物正打",
  reverse: "人物反打",
};

export const FIT_LABEL = { match: "符合", miss: "不符", unknown: "待确认" };

export function projectKeyOf(project) {
  const script = String((project && project.scriptText) || "").trim();
  const basis = script || (String((project && project.title) || "") + "\n" + String((project && project.city) || ""));
  return "p:" + hashText(basis);
}

export function locationKey(scene) {
  return String((scene && (scene.matchKey || scene.name)) || "").replace(/\s+/g, "").slice(0, 32);
}

export function isSchedulableScene(scene) {
  return !!(scene && scene.status !== "不可用" && !scene.pendingLocation && scene.candidates && scene.candidates.length);
}

export function nextFit(status) {
  if (status === "unknown") return "match";
  if (status === "match") return "miss";
  return "unknown";
}

export function newImageId() {
  return "img-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

function hashText(text) {
  let h = 2166136261;
  const src = String(text || "");
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function blankShot() {
  return {
    prompt: "",
    promptEdited: false,
    promptVersion: 1,
    importImage: null,
    reviewSharedVersion: 0,
    approved: false,
  };
}

export function candidateKey(candidate) {
  if (!candidate) return "";
  return String(candidate.id || candidate.poiId || candidate.name || "");
}

export function defaultRequirements(scene) {
  const beat = String((scene && (scene.beat || scene.mood)) || "").trim();
  const rows = [];
  if (beat) rows.push({ id: "action", text: "能完成这场动作：" + beat, source: "script" });
  rows.push({ id: "recognize", text: "建立镜头里能认出这一处", source: "script" });
  return rows.map(function (row) {
    return { id: row.id, text: row.text, source: row.source, checks: {} };
  });
}

function seedLandmarks(scene) {
  return ((scene && scene.landmarks) || []).slice(0, 8).map(function (item, index) {
    return {
      id: "lm-" + index,
      name: item.name,
      bearing: item.bearing,
      meters: item.meters,
      visibility: "unknown",
      source: "map",
    };
  });
}

export function createMaster(scene, projectKey) {
  const shots = {};
  SHOT_IDS.forEach(function (id) { shots[id] = blankShot(); });
  return {
    schema: "lenspin.scene-master.v1",
    projectKey: projectKey || "",
    sceneId: (scene && scene.id) || "",
    scriptNo: (scene && (scene.scriptNo || scene.no)) || 0,
    locationKey: locationKey(scene),
    scriptAction: String((scene && (scene.beat || scene.mood)) || ""),
    requirements: defaultRequirements(scene),
    lockedCandidateId: "",
    place: { name: "", lng: null, lat: null, poiId: "" },
    reference: null,
    stalePlates: [],
    landmarks: seedLandmarks(scene),
    entrances: [],
    blocking: { characters: "", props: "", screenSide: "", confirmed: false },
    costume: "",
    timeNote: String((scene && (scene.storyTime || scene.time)) || ""),
    lightNote: "",
    lightConfirmed: false,
    stand: {
      name: "",
      lng: null,
      lat: null,
      heading: null,
      poiId: "",
      publicAccess: "unknown",
      matchesFrame: "unknown",
      confirmed: false,
    },
    publishMode: "private",
    masterVersion: 1,
    sharedVersion: 1,
    shots: shots,
  };
}

export function assessFit(requirement, candidate, landmarks) {
  const key = candidateKey(candidate);
  const saved = requirement && requirement.checks && requirement.checks[key];
  if (saved === "match" || saved === "miss" || saved === "unknown") return saved;
  const text = String((requirement && requirement.text) || "");
  const indoor = !!(candidate && candidate.indoor);
  if (/室内/.test(text) && candidate && candidate.indoor === false) return "miss";
  if (/外景|室外/.test(text) && indoor) return "miss";
  const visibilityClaim = /认出|看见|视野|通视/.test(text);
  if (visibilityClaim) {
    const seen = (landmarks || []).some(function (item) {
      return item && item.visibility === "confirmed" && item.name && text.indexOf(item.name) >= 0;
    });
    return seen ? "match" : "unknown";
  }
  const name = String((candidate && candidate.name) || "");
  if (name && name.length >= 2 && text.indexOf(name.slice(0, Math.min(name.length, 8))) >= 0) return "match";
  return "unknown";
}

function bumpShared(master) {
  master.sharedVersion += 1;
  SHOT_IDS.forEach(function (id) {
    const shot = master.shots[id];
    shot.approved = false;
    shot.reviewSharedVersion = master.sharedVersion;
  });
}

function retireReference(master, reason) {
  if (!master.reference) return;
  master.stalePlates.push({
    id: master.reference.id,
    kind: master.reference.kind,
    reason: reason || "已换主参考",
  });
  master.reference = null;
}

export function applyMasterEdit(master, action) {
  const next = clone(master);
  const error = reduceMaster(next, action || {});
  if (error) return { master: master, error: error };
  return { master: next, error: "" };
}

function reduceMaster(master, action) {
  if (action.type === "set-spatial") {
    master.spatial = Object.assign({}, master.spatial, action.values);
    return "";
  }
  if (action.type === "set-requirement-text") {
    const row = master.requirements.find(function (item) { return item.id === action.id; });
    if (!row) return "没有这条条件";
    if (row.text === action.text) return "";
    row.text = String(action.text || "");
    bumpShared(master);
    return "";
  }
  if (action.type === "add-requirement") {
    master.requirements.push({
      id: action.id || ("req-" + master.requirements.length + "-" + Date.now().toString(36)),
      text: String(action.text || "新的场景条件"),
      source: "author",
      checks: {},
    });
    bumpShared(master);
    return "";
  }
  if (action.type === "remove-requirement") {
    const before = master.requirements.length;
    master.requirements = master.requirements.filter(function (item) { return item.id !== action.id; });
    if (master.requirements.length === before) return "";
    bumpShared(master);
    return "";
  }
  if (action.type === "set-fit") {
    const row = master.requirements.find(function (item) { return item.id === action.requirementId; });
    if (!row) return "没有这条条件";
    if (action.status !== "match" && action.status !== "miss" && action.status !== "unknown") return "未知的判断";
    row.checks[action.candidateId] = action.status;
    return "";
  }
  if (action.type === "lock-candidate") {
    const place = action.place || { name: "", lng: null, lat: null, poiId: "" };
    const same = master.lockedCandidateId === action.candidateId && master.place && master.place.poiId === (place.poiId || "");
    master.lockedCandidateId = action.candidateId || "";
    master.place = {
      name: place.name || "",
      lng: place.lng == null ? null : place.lng,
      lat: place.lat == null ? null : place.lat,
      poiId: place.poiId || "",
    };
    if (!same) {
      master.stand.confirmed = false;
      const ref = master.reference;
      if (ref && ref.kind === "map" && (ref.poiId !== master.place.poiId || (action.cameraKey && ref.cameraKey !== action.cameraKey))) {
        retireReference(master, "换了点位或机位，旧地图截图只供回看");
      }
      bumpShared(master);
    }
    return "";
  }
  if (action.type === "set-reference") {
    const image = action.image || {};
    if (!image.id) return "没有图片";
    if (master.reference && master.reference.id !== image.id) retireReference(master, "已换主参考");
    const kind = image.kind || "photo";
    master.reference = {
      id: image.id,
      kind: kind,
      poiId: image.poiId || "",
      cameraKey: image.cameraKey || "",
      confirmed: kind === "map" ? false : !!image.confirmed,
      countsAsVisibility: false,
    };
    bumpShared(master);
    return "";
  }
  if (action.type === "retire-map-plate") {
    const ref = master.reference;
    if (!ref || ref.kind !== "map") return "";
    if (ref.poiId === (action.poiId || "") && ref.cameraKey === (action.cameraKey || "")) return "";
    retireReference(master, action.reason || "点位或机位已换，旧地图截图只供回看");
    bumpShared(master);
    return "";
  }
  if (action.type === "set-landmark-visibility") {
    const mark = master.landmarks.find(function (item) { return item.id === action.id; });
    if (!mark) return "没有这个地标";
    if (action.visibility !== "confirmed" && action.visibility !== "hint" && action.visibility !== "unknown") return "未知的可见性";
    if (mark.visibility === action.visibility) return "";
    mark.visibility = action.visibility;
    bumpShared(master);
    return "";
  }
  if (action.type === "set-blocking") {
    const prev = JSON.stringify(master.blocking);
    master.blocking = {
      characters: action.characters != null ? String(action.characters) : master.blocking.characters,
      props: action.props != null ? String(action.props) : master.blocking.props,
      screenSide: action.screenSide != null ? String(action.screenSide) : master.blocking.screenSide,
      confirmed: action.confirmed != null ? !!action.confirmed : master.blocking.confirmed,
    };
    if (JSON.stringify(master.blocking) !== prev) bumpShared(master);
    return "";
  }
  if (action.type === "set-costume") {
    const text = String(action.costume || "");
    if (text === master.costume) return "";
    master.costume = text;
    bumpShared(master);
    return "";
  }
  if (action.type === "set-time") {
    const text = String(action.timeNote || "");
    if (text === master.timeNote) return "";
    master.timeNote = text;
    bumpShared(master);
    return "";
  }
  if (action.type === "set-light") {
    const note = action.lightNote != null ? String(action.lightNote) : master.lightNote;
    const confirmed = action.lightConfirmed != null ? !!action.lightConfirmed : master.lightConfirmed;
    if (note === master.lightNote && confirmed === master.lightConfirmed) return "";
    master.lightNote = note;
    master.lightConfirmed = confirmed;
    bumpShared(master);
    return "";
  }
  if (action.type === "add-entrance") {
    master.entrances.push({
      id: action.id || ("door-" + master.entrances.length),
      name: String(action.name || "入口"),
      note: String(action.note || ""),
      publicAccess: "unknown",
    });
    bumpShared(master);
    return "";
  }
  if (action.type === "remove-entrance") {
    const before = master.entrances.length;
    master.entrances = master.entrances.filter(function (item) { return item.id !== action.id; });
    if (master.entrances.length !== before) bumpShared(master);
    return "";
  }
  if (action.type === "set-shot-prompt") {
    const shot = master.shots[action.shotId];
    if (!shot) return "没有这一镜";
    const text = String(action.text || "");
    if (text === shot.prompt) return "";
    shot.prompt = text;
    shot.promptEdited = true;
    shot.promptVersion += 1;
    shot.approved = false;
    shot.reviewSharedVersion = 0;
    return "";
  }
  if (action.type === "import-shot") {
    const shot = master.shots[action.shotId];
    if (!shot) return "没有这一镜";
    if (!action.imageId) return "没有导回图片";
    shot.importImage = {
      id: action.imageId,
      promptVersion: shot.promptVersion,
      sharedVersion: master.sharedVersion,
      masterVersion: master.masterVersion,
    };
    shot.approved = false;
    shot.reviewSharedVersion = 0;
    return "";
  }
  if (action.type === "approve-shot") {
    const shot = master.shots[action.shotId];
    if (!shot) return "没有这一镜";
    if (!shot.importImage) return "没有导回图片";
    if (shot.importImage.promptVersion !== shot.promptVersion) return "图片不属于这一镜当前 Prompt";
    if (shot.importImage.masterVersion !== master.masterVersion) return "图片不属于当前母版";
    shot.importImage = Object.assign({}, shot.importImage, { sharedVersion: master.sharedVersion });
    shot.reviewSharedVersion = 0;
    shot.approved = true;
    return "";
  }
  if (action.type === "set-publish") {
    if (["replica", "prototype", "private"].indexOf(action.mode) < 0) return "未知的发布方式";
    master.publishMode = action.mode;
    return "";
  }
  if (action.type === "set-stand") {
    master.stand = Object.assign({}, master.stand, action.stand || {}, { confirmed: false });
    return "";
  }
  if (action.type === "confirm-stand") {
    const stand = action.stand || {};
    if (stand.lng == null || stand.lat == null || stand.heading == null) return "还没有机位坐标或朝向";
    master.stand = Object.assign({}, master.stand, stand, { confirmed: true });
    return "";
  }
  return "未知的母版操作";
}

export function bindCompiledPrompts(master, compiled) {
  let changed = false;
  SHOT_IDS.forEach(function (id) {
    const shot = master.shots[id];
    const text = String((compiled && compiled[id]) || "");
    if (!shot.promptEdited && shot.prompt !== text) {
      shot.prompt = text;
      shot.promptVersion += 1;
      shot.approved = false;
      changed = true;
    }
  });
  return changed;
}

export function currentFinalId(master, shotId) {
  const shot = master && master.shots && master.shots[shotId];
  if (!shot || !shot.approved || !shot.importImage) return "";
  const image = shot.importImage;
  if (image.promptVersion !== shot.promptVersion) return "";
  if (image.sharedVersion !== master.sharedVersion) return "";
  if (image.masterVersion !== master.masterVersion) return "";
  if (shot.reviewSharedVersion === master.sharedVersion) return "";
  return image.id;
}

export function imageIdsOf(master) {
  const ids = [];
  if (!master) return ids;
  if (master.reference && master.reference.id) ids.push(master.reference.id);
  (master.stalePlates || []).forEach(function (item) { if (item.id) ids.push(item.id); });
  SHOT_IDS.forEach(function (id) {
    const shot = master.shots[id];
    if (shot && shot.importImage && shot.importImage.id) ids.push(shot.importImage.id);
  });
  return ids;
}

export function matchMaster(records, scene, projectKey) {
  const rows = (records || []).filter(function (row) { return row && row.projectKey === projectKey; });
  const byId = rows.find(function (row) { return row.sceneId === scene.id; });
  if (byId) return byId;
  const key = locationKey(scene);
  const no = scene.scriptNo || scene.no;
  return rows.find(function (row) {
    return row.scriptNo === no && placesMatch(row.locationKey, key);
  }) || null;
}

function placesMatch(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  return String(a).indexOf(b) >= 0 || String(b).indexOf(a) >= 0;
}

export function shotReviewLabel(master, shotId) {
  const finalId = currentFinalId(master, shotId);
  if (finalId) return "当前定稿";
  const shot = master.shots[shotId];
  if (!shot.importImage) return "还没有导回";
  if (shot.importImage.promptVersion !== shot.promptVersion) return "Prompt 已改，这张图不能当定稿";
  if (shot.reviewSharedVersion === master.sharedVersion || shot.importImage.sharedVersion !== master.sharedVersion) {
    return "场景约束已变，待复核";
  }
  return "已导回，尚未定稿";
}
