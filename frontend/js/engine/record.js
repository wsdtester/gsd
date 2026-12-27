/* 把一次成功的高德召回存进本机，网络失败时按时间戳回放。 */

const KEY = "lenspin.replay.v1";
const modeKey = (mode) => KEY + "." + mode;

export function saveSnapshot(payload, mode = "live") {
  const body = Object.assign({ recordedAt: new Date().toISOString() }, payload);
  try {
    localStorage.setItem(modeKey(mode), JSON.stringify(body));
  } catch (err) {
    body.stored = false;
    body.storeError = err && err.message ? err.message : "localStorage 写入失败";
    return body;
  }
  body.stored = true;
  return body;
}

export function loadSnapshot(mode = "live") {
  try {
    const raw = localStorage.getItem(modeKey(mode));
    const body = JSON.parse(raw || localStorage.getItem(KEY));
    if (!body || !Array.isArray(body.scenes) || !body.scenes.length) return null;
    if (!raw) {
      // 迁移旧版共用回放时，避免把漫剧的候选当成真人剧勘景结果。
      const comic = body.scenes.some((scene) => scene.comicIntent || scene.pendingLocation);
      if (comic !== (mode === "comic")) return null;
    }
    return body;
  } catch (err) {
    return null;
  }
}

export function downloadSnapshot(payload) {
  const body = Object.assign({ recordedAt: new Date().toISOString() }, payload);
  const blob = new Blob([JSON.stringify(body)], { type: "application/json" });
  const a = document.createElement("a");
  const stamp = String(body.recordedAt).replace(/[:.]/g, "-");
  a.href = URL.createObjectURL(blob);
  a.download = "lenspin-replay-" + stamp + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
  return body;
}
