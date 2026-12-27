# 寻镜 LensPin · 基于高德空间智能的剧本真实选景、时空排期与影旅打卡引擎

> 第二届高德空间智能开发者大赛 · V2 形式 B（独立 AI 应用 + 标准 Skill / CLI）

寻镜（LensPin）面向**真人轻实拍短剧**与 **AI 漫剧/短剧**创作者（导演、美术、制片及地方文旅项目团队），以高德开放平台底层能力为共享空间底座，打通「剧本解构 → 真实 POI 召回与对标平替 → 开阔机位双向量光影 → 联合选点时空排期（含同时间段内顺序优化）/ 漫剧地理连续性校验 → 剧播后高德专属打卡地图与文旅巡礼 H5」完整闭环。

---

## 一、系统架构

```mermaid
flowchart LR
  User["创作者 / 外部 Agent"] --> WebUI["前端双模工作台\n(index.html / workspace.html)"]
  User --> CLI["CLI Skill\n(cli/lenspin.mjs + SKILL.md)"]
  User --> GoSrv["Go 同源服务 (:8787)\n静态托管 + API（Key 只随请求传入）"]

  WebUI -->|"/health · /api/* · /amap/*"| GoSrv
  WebUI -->|"使用者自己的 JS Key"| AmapJS["高德 JS API 2.1Beta / 2.0\n(3D 地图 / PlaceSearch / Weather)"]
  GoSrv -->|"/amap/crowd"| Qianyu["高德千舆 MCP\n(stay_statistics 逐小时驻留)"]
  GoSrv -->|"/amap/routes · /amap/static-map"| AmapWeb["高德 Web 服务 API 2.0\n(v5/direction · v3/staticmap)"]
  GoSrv -->|"/amap/personal-map"| AmapMCP["高德官方远程 MCP\n(maps_schema_personal_map)"]
  GoSrv -->|"/api/llm/* (事实校验护栏)"| LLM["DeepSeek / OpenAI 兼容模型"]
  GoSrv -->|"/mcp · /session"| NodeMCP["自建 Node MCP (:8788)\n(mcp/server.mjs)"]

  NodeMCP --> AmapLive["mcp/amap-live.mjs"]
  CLI --> AmapLive
  AmapLive -->|"v5/place/text · around · driving · walking"| AmapWeb
```

---

## 二、目录结构

```text
gaode/planA/
├── start.sh                 # 单命令一键启动（Node MCP :8788 + Go 服务 :8787）
├── README.md                # 本文档
├── backend/                 # Go 1.24 同源后端（静态托管、高德与千舆代调、LLM 事实校验、文旅巡礼 H5、SSRF 防护）
│   ├── cmd/server/main.go
│   ├── internal/amap/       # 路径规划 2.0 与模拟路线、高德远程 MCP personal_map、静态图、图床白名单代理
│   ├── internal/qianyu/     # 千舆逐小时驻留统计（提交 / 续查 / 缓存）与模拟曲线
│   ├── internal/llm/        # 剧本拆场 + 导演扩写（MustKeep 高德事实强制校验）
│   ├── internal/tour/       # 剧后轻量文旅巡礼 H5 (/t/{id})
│   ├── internal/webhook/    # Webhook 推送（默认拦截私网/回环防 SSRF）
│   └── .env.example         # 环境变量模板
├── frontend/                # 无构建依赖原生 ES Module 前端
│   ├── index.html           # 双模入口首页（JS API 渲染截图 basemap.jpg + 高德步行路径）
│   ├── workspace.html       # 空间选景、3D 光影故事板、时空排期、漫剧分镜画布与发布交付
│   └── js/engine/           # 确定性空间算子（places / comic-space / comic-studio / roads / weather / map-tools）
├── mcp/                     # 对外 MCP Server（Streamable HTTP & --stdio）
│   ├── server.mjs           # 暴露 lenspin_select_locations 等 4 个标准工具
│   └── amap-live.mjs        # 高德 Web 服务 API 2.0 实时召回与打分
└── cli/                     # 开放生态 Skill & CLI
    ├── SKILL.md             # 标准 Agent Skill 描述
    ├── lenspin.mjs          # 命令行批量选景与资产包导出
    └── lenspin.test.mjs     # CLI 自动化测试
```

---

## 三、Key 与模拟模式

网页服务端**不持有任何 Key**。没在页面里填 Key 就是模拟数据，使用者在工作台右上角「设置」填了自己的 Key（只存本机浏览器 `localStorage`），才调用对应的真实接口。三类 Key 分开判断：

| 页面里填的 Key | 决定什么 | 没填时 |
| :--- | :--- | :--- |
| 高德 Web 端（JS API）Key（及安全密钥） | 真实 3D 地图、地点检索、天气 | 模拟地点与天气，底图是预先截取的高德静态图（只覆盖样例区域：上海、重庆、苏州、车墩一带），页面不请求高德 |
| 高德 Web 服务 Key | 路径规划 2.0、专属地图、千舆逐小时客流、MCP 选景 | 路线按直线距离估算（`source: "mock"`），客流为确定性模拟曲线，不生成专属地图 |
| 大模型 Key（地址 + 模型 + Key） | 剧本拆场、导演扩写 | 本地规则拆场、高德确定性空间骨架 |

- 模拟结果在界面和 Spatial Trace 里都标「模拟数据」。真实调用失败时显示错误，不会换成模拟数据。
- Web 服务 Key 经本机 Go 服务代调（请求头 `X-Amap-Web-Key`），不落盘、不写日志。必须是「Web 服务」类型；查千舆还需同一账号开通并有积分。
- 千舆客流**只在点击「查询千舆客流」时调用**（按地点消耗使用者的积分）。取与拍摄日同星期几、且不晚于两天前的历史日期，不是拍摄日预测。同一 Key、地点、日期的任务与结果缓存在内存里（按 Key 哈希区分），续查不重复提交。
- `backend/.env` 只用于端口、模型默认值等服务配置，见 `.env.example`。其中若写了高德或大模型 Key，网页服务不会读取；CLI 仍会读取其中的 `AMAP_WEB_KEY`。

```bash
cp gaode/planA/backend/.env.example gaode/planA/backend/.env   # 可选
```

---

## 四、启动方式

### 1. 单命令一键启动（推荐）

```bash
cd gaode/planA
./start.sh
```

启动完成后访问：`http://127.0.0.1:8787`（首页）或 `http://127.0.0.1:8787/workspace.html`（工作台）。

### 2. 分步手动启动

```bash
# 终端 1：启动 Node MCP
PORT=8788 node gaode/planA/mcp/server.mjs

# 终端 2：启动 Go 同源服务
cd gaode/planA/backend && go run ./cmd/server
```

---

## 五、复现步骤（换城市 / 换剧本 / 对标平替 / CLI & MCP）

1. **体验内置三城样板**：打开 `http://127.0.0.1:8787/workspace.html`，在「剧本」页（真人剧模式）一键切换 **上海 · 外滩晨昏**（6 幕，写明地名：先核验 + 备选 + 排期，核验不到再按类型召回）、**重庆 · 雾城信使**（5 幕，写明地名）或 **苏州 · 江南灯影**（6 幕，只写场景类型、不写地名：由系统按类型召回并推荐，取景范围姑苏区；写明地名的上海 / 重庆样板与只写类型的苏州样板走同一个召回入口）；AI 漫剧模式另有 4 场的苏州《平江路的灯笺》，点击解析即可看到高德实时 POI 召回、3D 太阳扇区、联合选点时空排期对比与调用账本（Spatial Trace）。
2. **自定义城市与剧本**：在「剧本」页选择任意省份/城市（或点击地图多边形框选范围），粘贴自定义分场剧本（每幕一段，如 `第1幕 黄昏 · 地点名`），重新解析即可完成跨城泛化。
3. **对标剧取景平替**：在「勘景排期」页点击某幕的「找同款平替」，输入对标剧名或地标名，系统通过高德检索核验原址并按 6 位 `typecode` + 500m 六类业态余弦相似度 + 200m 开阔代理召回目标城市平替点，一键入池触发排期重算。
4. **AI 漫剧模式与剧后打卡**：顶部切换至「AI 漫剧」，查看同集跨区穿帮检测、180° 正反打三镜 Prompt 与四维剧后承接度，在「发布与交付」页一键生成高德专属地图链接与移动端文旅巡礼 H5（`/t/{id}`）。
5. **CLI Skill 批处理复现**（与 Web 工作台共用 `schedule.js` 联合选点与时间窗排期）：
   ```bash
   # 真实高德 Web 服务 API 2.0 召回 + 路径规划 2.0 联合排期（推荐苏州姑苏低层古城样板）
   node gaode/planA/cli/lenspin.mjs --preset suzhou-live --peak-start 10 --peak-end 17 --out ./lenspin-out --amap-key "$AMAP_WEB_KEY"

   # 无 Key 离线演示（同样跑通联合排期求解器，输出显式标注 sample-fallback）
   node gaode/planA/cli/lenspin.mjs --preset shanghai --offline-demo --out ./demo-out
   ```
6. **外部 Agent 接入 MCP**：将 MCP 客户端指向 `http://127.0.0.1:8787/mcp`（或 stdio 启动 `node gaode/planA/mcp/server.mjs --stdio`），调用 `lenspin_select_locations`（含真实高德召回与共享 `schedule.js` 联合选点/时间窗排期、避峰参数 `peakStart`/`peakEnd` 及通视/路网边界 Trace）、`lenspin_get_storyboard`、`lenspin_check_continuity`、`lenspin_export_amap_checkin`（后者只构建打卡点位包，由调用方提交高德远程 MCP）。

---

## 六、高德开放平台能力调用清单

| 能力来源 | 具体接口 / 插件 | 代码位置 | 业务用途 |
| :--- | :--- | :--- | :--- |
| **高德官方远程 MCP** | `maps_schema_personal_map` | `backend/internal/amap/personal_map.go`、`mcp/server.mjs` | 剧播后一键打包真实取景地与顺路商户为高德专属打卡地图 |
| **高德 Web 服务 API 2.0** | `v5/direction/driving` | `backend/internal/amap/routes.go`、`mcp/server.mjs` | 工作台跨幕候选点真实路网耗时与折线路径 |
| **高德 Web 服务 API 2.0** | `v5/direction/walking` | `backend/internal/amap/routes.go`（`mode: "walking"`） | 首页三段步行路线折线与耗时 |
| **高德 Web 服务 API 2.0** | `v5/place/text`、`v5/place/around`、`v5/direction/driving`、`v5/direction/walking` | `mcp/amap-live.mjs`、`cli/lenspin.mjs` | MCP 与 CLI 侧真实 POI 召回、周边视觉地标检索、跨场次驾车路网矩阵（用于共享 `schedule.js` 联合选点与排期）及步行连续性计算 |
| **高德千舆 MCP** | `stay_statistics`、`get_task_result` | `backend/internal/qianyu/` | 候选地点历史逐小时驻留人数，决定热门点各自的避峰时段（使用者填 Key 并点击后调用） |
| **高德 Web 服务 API 2.0** | `v3/staticmap` | `backend/internal/amap/proxy.go`（`GET /amap/static-map`） | 备用接口，首页当前未使用 |
| **高德 JS API 2.0（离线截图）** | `AMap.Map` 渲染一次后截图 | `frontend/assets/map/basemap.jpg`、`frontend/js/home.js` | 首页底图：以 `121.4805,31.2392`、zoom 16 渲染 1536×1536（2304px 文件），首页只读这张静态图，并在页面上保留高德版权标注；**提交前请核对高德对地图截图使用的条款** |
| **高德 JS API 2.1Beta / 2.0** | 3D 地图、`AMap.Buildings`、卫星/路网/路况图层 | `frontend/js/engine/map-tools.js`、`workspace.js` | 工作台实时底图、3D 机位视角、太阳入射扇区与动线渲染（首页不加载 JS API） |
| **高德 JS API 2.1Beta / 2.0** | `AMap.PlaceSearch`、`AMap.Geocoder`、`AMap.DistrictSearch`、`AMap.MouseTool`、`AMap.AutoComplete` | `frontend/js/engine/places.js`、`map-tools.js` | 文本/周边/多边形选景、500m 六类业态向量、200m 开阔与 250m 机位、300m 后勤与 500m 承接度、行政边界核验 |
| **高德 JS API 2.1Beta / 2.0** | `AMap.Weather` | `frontend/js/engine/weather.js` | 城市实时与预报天气，驱动雨天 15 分钟室内备选触发 |

---

## 七、运行自动化测试

```bash
# 1. Go 后端单元测试（配置、Key 只认请求头、千舆提交与续查、LLM 事实校验、Webhook SSRF 防护、巡礼 H5）
cd gaode/planA/backend && go test ./...

# 2. 前端引擎与 CLI 单元测试
node --test gaode/planA/frontend/js/engine/*.test.mjs gaode/planA/cli/lenspin.test.mjs
```
