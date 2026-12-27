import { parseScriptText } from "../engine/parse-script.js";
import { buildScenesFromScript } from "../engine/places.js";
import { compileSpacePrompts } from "../engine/comic-space.js";
import { requestDirector } from "../engine/director-llm.js";

// Keep vendor calls behind this boundary; the result shapes are independent of the UI.
export function createWorkspaceApi({ ready = async () => {}, routeMatrix, personalMapRequest } = {}) {
  return {
    async recallScriptLocations(script, { llm, context, onParsed }) {
      const parsed = await parseScriptText(script, llm);
      if (!parsed.scenes.length) throw new Error("没有拆出场次");
      if (onParsed) onParsed(parsed);
      await ready();
      const built = await buildScenesFromScript(parsed.scenes, await context());
      return { parsed, built };
    },
    fetchRouteMatrix(pairs, options) {
      return routeMatrix(pairs, options);
    },
    compileComicPrompts: compileSpacePrompts,
    enhanceComicPrompts(compiled, extra, llm) {
      return requestDirector(compiled, extra, llm);
    },
    async createPersonalMap(payload) {
      if (!personalMapRequest) return { ok: false, code: "FRONTEND_ONLY", error: "当前只能使用高德单点步行导航" };
      return personalMapRequest(payload);
    },
  };
}
