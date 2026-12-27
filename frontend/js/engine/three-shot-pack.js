/* 三镜包是独立交付，不改原来的 storyboard.json，也不伪装成某个生图平台的工作流。 */

export const THREE_SHOT_USAGE = [
  "每个镜头单独复制、单独生成。三条提示词共用 references 里的同一张参考图；没有参考图就不要另找一张街景顶上。",
  "反打按人物视线和左右站位接上正打。不要把地图旋转 180 度当成反打。",
  "提示词里没有写的城市和建筑，不要自行补成别的城市风貌。",
  "这是通用中文提示词和清单，不是某个生图平台的工作流文件。",
].join("\n");

export function threeShotBundle(scenes) {
  const files = [];
  const manifest = { schema: "lenspin.three-shot.v1", scenes: [] };
  const blocks = [];
  (scenes || []).forEach(function (scene, index) {
    const no = ("0" + (index + 1)).slice(-2);
    const prompts = scene.prompts || {};
    blocks.push(
      "场 " + no + " · " + (scene.place || scene.name || "未命名") + "\n" +
      "建立镜头\n" + (prompts.establishing || "") + "\n\n" +
      "人物正打\n" + (prompts.facing || "") + "\n\n" +
      "人物反打\n" + (prompts.reverse || "") + "\n"
    );
    const refName = scene.reference && scene.reference.bytes ? ("references/" + no + "-" + scene.id + scene.reference.ext) : "";
    manifest.scenes.push({
      index: index + 1,
      sceneId: scene.id,
      city: scene.city || "",
      place: scene.place || "",
      prompts: {
        establishing: prompts.establishing || "",
        facing: prompts.facing || "",
        reverse: prompts.reverse || "",
      },
      reference: refName,
    });
    if (refName) files.push({ name: refName, data: scene.reference.bytes });
  });
  files.unshift(
    { name: "prompts.txt", data: blocks.join("\n") },
    { name: "manifest.json", data: JSON.stringify(manifest, null, 2) },
    { name: "使用说明.txt", data: THREE_SHOT_USAGE }
  );
  return files;
}

export function legacyStoryboardRemains(payload) {
  const copy = JSON.parse(JSON.stringify(payload || {}));
  copy.threeShot = { schema: "lenspin.three-shot.v1", note: "三镜包另存，不替换本文件" };
  return copy;
}
