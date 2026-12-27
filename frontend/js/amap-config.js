/* 高德 JS API 配置。用不用真高德，由使用者在工作台「设置」里填的 Key 决定：
   - 没填高德 JS Key：mock = true，地图、检索、天气用本地模拟数据，不请求高德；
   - 填了 JS Key：加载真实高德 JS API，安全密钥 securityJsCode 也由使用者自己填写。
   Web 服务 Key（路径规划、专属地图、千舆客流）和大模型 Key 各自单独判断。仓库里不放任何 Key。 */
window.LENSPIN_AMAP = {
  mock: (function () {
    try { return !String(localStorage.getItem("lenspin.amapKey") || "").trim(); }
    catch (err) { return true; }
  })(),
  key: "",
  securityJsCode: "",
  version: "2.1Beta",
  fallbackVersion: "2.0",
  mapStyle: "amap://styles/light",
};
