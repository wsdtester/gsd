/* 首页示例数据：上海《外滩晨昏》4 幕。坐标为高德 GCJ-02，底图为 assets/map/basemap.jpg（高德 JS API 2.0 渲染截图，zoom 16），三段路线由高德路径规划 2.0（步行）实时返回。 */
window.LENSPIN_DATA = {
  project: {
    city: "上海",
    title: "《外滩晨昏》",
    summary: "4 幕排期",
    tabs: ["真人实拍排期", "AI 分镜资产", "同款打卡"],
    activeTab: 0,
  },

  // 4 个取景点，坐标为高德 GCJ-02
  spots: [
    {
      id: "bund",
      lnglat: [121.490926, 31.240821],
      no: 1,
      name: "外滩观景平台",
      time: "06:00",
      light: "晨光逆光",
      color: "#2f6af0",
      photo: "assets/img/spot-bund.jpg",
      labelAt: "left-low",
    },
    {
      id: "nanjing",
      lnglat: [121.477072, 31.234663],
      no: 2,
      name: "南京东路",
      time: "11:30",
      light: "午间人潮",
      color: "#2f6af0",
      photo: "assets/img/spot-nanjing-road.jpg",
      labelAt: "right",
    },
    {
      id: "waibaidu",
      lnglat: [121.49006, 31.242896],
      no: 3,
      name: "外白渡桥",
      time: "17:15",
      light: "黄昏逆光",
      color: "#6a4dff",
      photo: "assets/img/spot-waibaidu-bridge.jpg",
      labelAt: "left",
    },
    {
      id: "taishengyuan",
      lnglat: [121.47116, 31.234005],
      no: 4,
      name: "苔圣园 · 黄河路",
      time: "19:00",
      light: "华灯初上",
      color: "#f08a1e",
      photo: "assets/img/spot-taishengyuan.jpg",
      labelAt: "below",
    },
  ],

  // 路线样式，与 LENSPIN_MAP.routes 按顺序对应；offset 为并行路段错开的像素
  routeStyles: [
    { color: "#2f6af0", offset: 0 },
    { color: "#6a4dff", offset: 3.6 },
    { color: "#f08a1e", offset: 3.6 },
  ],

  // 底图上的地名（lnglat 为 GCJ-02，dx/dy 为投影后的微调像素）
  geoLabels: [
    { text: "苏州河", kind: "water", lnglat: [121.480782, 31.2411], dx: -24, dy: -10, rotate: -12 },
    { text: "黄浦江", kind: "water", lnglat: [121.4926, 31.235], dx: -8, dy: -30, vertical: true },
    { text: "南京路步行街", kind: "street", lnglat: [121.483, 31.2369], dx: -50, dy: -10, rotate: -27 },
    { text: "人民广场", kind: "area", lnglat: [121.475, 31.2319], dx: -28, dy: -8 },
  ],

  // 日落光线：从取景点向日落方向画扇区
  sun: { spot: "waibaidu", azimuth: 262, altitude: 3.8, length: 300, spread: 10 },

  // 左上角悬浮的“当前选中场景”卡片
  featured: {
    spot: "waibaidu",
    tag: "第 3 幕 · 苏州河口取景位",
    window: "17:15–17:55",
    title: "外白渡桥 · 黄昏逆光",
  },

  // 全天排期（时间均为当地时间）
  schedule: {
    title: "全天时空排期",
    subtitle: "联合选点 · 4 幕 1 天拍完",
    range: [5, 22],
    sunrise: "05:50",
    sunset: "17:55",
    golden: [["05:50", "06:40"], ["17:05", "17:55"]],
    blue: [["17:55", "18:25"]],
    transits: [["06:50", "07:12"], ["12:40", "12:55"], ["17:55", "18:09"]],
    blocks: [
      { from: "06:00", to: "06:50", color: "#2f6af0", label: "01 晨光" },
      { from: "11:30", to: "12:40", color: "#2f6af0", label: "02 人潮" },
      { from: "17:15", to: "17:55", color: "#6a4dff", label: "03 逆光" },
      { from: "19:00", to: "20:30", color: "#f08a1e", label: "04 夜景" },
    ],
    legend: [
      { color: "#ffd8ad", label: "黄金光影" },
      { color: "#cfdcff", label: "蓝调时刻" },
      { color: "#c7cfdb", label: "转场" },
    ],
  },

  // AI 漫剧预览：和真人剧同等分量的入口。内容取自工作区内置的苏州《水巷灯笺》，
  // 数值（业态相似度、承接度）由 home.js 按同一套公式现算，Prompt 节选来自 comic-space.js 的真实输出。
  comic: {
    project: { city: "苏州", title: "《水巷灯笺》", summary: "4 镜 · 空间分镜" },
    // 首页漫剧分镜大图（新海诚光影风格），顺序：建立 / 正打 / 反打
    frames: [
      { src: "assets/img/comic-shot1-establish.jpg", tag: "建立镜头" },
      { src: "assets/img/comic-shot2-front.jpg", tag: "正打" },
      { src: "assets/img/comic-shot3-reverse.jpg", tag: "反打" },
    ],
    chain: [
      { id: "pingjiang", no: 1, name: "平江路", time: "16:40", mix: [26, 28, 6, 4, 18, 18], district: "姑苏区" },
      { id: "xiangmen", no: 2, name: "相门古城墙", time: "17:05", mix: [8, 10, 40, 2, 30, 10], district: "姑苏区" },
      { id: "jinji", no: 3, name: "金鸡湖畔", time: "17:40", mix: [14, 8, 26, 42, 4, 6], district: "工业园区" },
      { id: "shantang", no: 4, name: "山塘街", time: "19:20", mix: [22, 30, 8, 3, 20, 17], district: "姑苏区", cut: true },
    ],
    substitute: { name: "相门护城河步道", mix: [10, 12, 38, 4, 28, 8], district: "姑苏区" },
    light: {
      place: "平江路 · 河岸西向", heading: 270, sun: { az: 262, alt: 12 },
      facing: "低角度正前方逆光", reverse: "低角度正后方来光，朝镜头的表面受光",
    },
    shots: [
      { tag: "建立镜头", text: "远景建立镜头，交代街区空间。少女阿禾在平江路的石板岸边捡到一张湿透的灯笺。苏州平江路，历史街区。白墙黛瓦、石拱桥与河道倒影。画面右侧前景可见平江河。光影：低角度正前方逆光。镜头：24mm 广角……国漫写实风格，厚涂质感，电影级光影" },
      { tag: "人物正打", text: "中景人物正打，背景沿用同一地点。……光影：低角度正前方逆光。人物视线朝向画面左侧。人物外观：阿禾，齐肩短发，米白风衣。镜头：50mm 标准镜头，中景，浅景深……国漫写实风格" },
      { tag: "人物反打", text: "中景人物反打，拍摄对面人物。对面的人物回应这一幕（少女阿禾在平江路的石板岸边捡到一张湿透的灯笺），神情与正打呼应。光影：低角度正后方来光，朝镜头的表面受光。对面人物视线朝向画面右侧，保持同一条视线轴……" },
    ],
    capacity: {
      place: "平江路", grade: "A+", score: 97, sample: true,
      dims: [
        { label: "餐饮", score: 27, max: 30 }, { label: "住宿", score: 20, max: 20 },
        { label: "公共交通", score: 25, max: 25 }, { label: "停车与公厕", score: 25, max: 25 },
      ],
      advice: "剧后承接充足：可作为主打卡点，配套夜游 / 团购等文旅产品",
    },
  },
};
