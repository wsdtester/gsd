// Package httpapi 组装所有 HTTP 路由：健康检查、LLM、高德、Webhook、MCP 代理与前端静态托管。
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"lenspin-backend/internal/amap"
	"lenspin-backend/internal/config"
	"lenspin-backend/internal/llm"
	"lenspin-backend/internal/proxy"
	"lenspin-backend/internal/qianyu"
	"lenspin-backend/internal/respond"
	"lenspin-backend/internal/tour"
	"lenspin-backend/internal/webhook"
)

const maxJSONBody = 1 << 20

type server struct {
	cfg    config.Config
	tours  *tour.Store
	qianyu *qianyu.Service
}

// NewServer 返回完整的 http.Handler。
func NewServer(cfg config.Config) (http.Handler, error) {
	s := &server{cfg: cfg, tours: tour.NewStore(), qianyu: qianyu.NewService()}
	mcp, err := proxy.NewMCPProxy(cfg.MCPUpstream)
	if err != nil {
		return nil, err
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.health)
	mux.HandleFunc("POST /api/llm/parse-script", s.parseScript)
	mux.HandleFunc("POST /api/llm/director", s.director)
	mux.HandleFunc("POST /api/tour", s.tours.CreateHandler)
	mux.HandleFunc("GET /api/tour/{id}", s.tours.JSONHandler)
	mux.HandleFunc("GET /t/{id}", s.tours.PageHandler)
	mux.HandleFunc("POST /amap/routes", s.routes)
	mux.HandleFunc("POST /amap/personal-map", s.personalMap)
	mux.HandleFunc("POST /amap/crowd", s.crowd)
	mux.Handle("GET /amap/static-map", amap.StaticMap(s.webKeyFrom))
	mux.HandleFunc("GET /api/image-proxy", amap.ImageProxy)
	mux.HandleFunc("POST /api/webhook/push", webhook.Handler(cfg.AllowLocalHook))
	mux.Handle("/mcp", mcp)
	mux.Handle("/session", mcp)
	mux.Handle("/", staticHandler(cfg.FrontendDir))

	return withCommon(mux), nil
}

// withCommon 统一 CORS（仅本机来源）与安全头。
func withCommon(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" && isLocalOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS, DELETE")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, X-Amap-Web-Key, X-LLM-Key, X-LLM-Base-Url, X-LLM-Model")
			w.Header().Set("Access-Control-Expose-Headers", "Mcp-Session-Id")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		next.ServeHTTP(w, r)
	})
}

func isLocalOrigin(origin string) bool {
	u, err := url.Parse(origin)
	if err != nil {
		return false
	}
	host := u.Hostname()
	return host == "localhost" || host == "127.0.0.1" || host == "[::1]" || host == "::1"
}

func staticHandler(dir string) http.Handler {
	abs, err := filepath.Abs(dir)
	if err != nil {
		abs = dir
	}
	if info, err := os.Stat(abs); err != nil || !info.IsDir() {
		log.Printf("前端目录不存在：%s（静态页面不可用，API 仍可用）", abs)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			respond.Error(w, http.StatusServiceUnavailable, "FRONTEND_MISSING", "前端目录不存在："+abs)
		})
	}
	return http.FileServer(http.Dir(abs))
}

// webKeyFrom 只认请求头里使用者自己填的 Web 服务 Key，服务端不代填。
func (s *server) webKeyFrom(r *http.Request) string {
	return strings.TrimSpace(r.Header.Get("X-Amap-Web-Key"))
}

// clientFor 只使用请求头里的 X-LLM-Key；没带时返回未配置的客户端，前端退回本地规则。
// 模型默认按链路（script / director）选择，X-LLM-Model 同时覆盖两条链路。
func (s *server) clientFor(r *http.Request, kind string) (*llm.Client, error) {
	defaultModel := s.cfg.DeepSeekScriptModel
	if kind == "director" {
		defaultModel = s.cfg.DeepSeekDirectorModel
	}
	key := strings.TrimSpace(r.Header.Get("X-LLM-Key"))
	// 默认地址来自服务端配置，可信；只有请求头覆盖的地址需要校验，避免被当成任意地址的中转。
	base := strings.TrimSpace(r.Header.Get("X-LLM-Base-Url"))
	if base == "" {
		base = s.cfg.DeepSeekBaseURL
	} else if u, err := url.Parse(base); err != nil || u.Scheme != "https" || u.Host == "" {
		return nil, errors.New("X-LLM-Base-Url 必须是 https 地址")
	}
	model := strings.TrimSpace(r.Header.Get("X-LLM-Model"))
	if model == "" {
		model = defaultModel
	}
	return llm.NewClient(base, key, model), nil
}

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxJSONBody))
	if err != nil {
		respond.Error(w, http.StatusRequestEntityTooLarge, "TOO_LARGE", "请求体超过 1MB")
		return false
	}
	if len(strings.TrimSpace(string(raw))) == 0 {
		raw = []byte("{}")
	}
	if err := json.Unmarshal(raw, v); err != nil {
		respond.Error(w, http.StatusBadRequest, "BAD_JSON", "请求体不是合法 JSON")
		return false
	}
	return true
}

// mcpReachable 快速探测 Node MCP 上游是否在听（800ms 超时，前端据此显示 MCP 状态点）。
func mcpReachable(ctx context.Context, upstream string) bool {
	ctx, cancel := context.WithTimeout(ctx, 800*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, upstream+"/health", nil)
	if err != nil {
		return false
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	return res.StatusCode < 500
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	respond.JSON(w, http.StatusOK, map[string]any{
		"ok":               true,
		"backend":          "go",
		"keyMode":          "request",
		"llmModel":         s.cfg.DeepSeekScriptModel,
		"llmScriptModel":   s.cfg.DeepSeekScriptModel,
		"llmDirectorModel": s.cfg.DeepSeekDirectorModel,
		"imageProxy":       true,
		"tourPage":         true,
		"webhookLocal":     s.cfg.AllowLocalHook,
		"mcpUpstream":      s.cfg.MCPUpstream,
		"mcpReachable":     mcpReachable(r.Context(), s.cfg.MCPUpstream),
	})
}

// POST /api/llm/parse-script  body: {script}
func (s *server) parseScript(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Script string `json:"script"`
	}
	if !readJSON(w, r, &body) {
		return
	}
	if strings.TrimSpace(body.Script) == "" {
		respond.Error(w, http.StatusBadRequest, "EMPTY_SCRIPT", "需要 script")
		return
	}
	client, err := s.clientFor(r, "script")
	if err != nil {
		respond.Error(w, http.StatusBadRequest, "BAD_LLM_CONFIG", err.Error())
		return
	}
	if !client.Configured() {
		respond.Error(w, http.StatusServiceUnavailable, "LLM_NOT_CONFIGURED", llm.ErrNotConfigured.Error()+"，前端会退回本地规则拆场")
		return
	}
	scenes, err := llm.ParseScript(r.Context(), client, body.Script)
	if err != nil {
		respond.Error(w, http.StatusBadGateway, "LLM_FAILED", err.Error())
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"source": "llm",
		"model":  client.Model,
		"scenes": scenes,
	})
}

// POST /api/llm/director  body: {compiled, extra}
func (s *server) director(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Compiled llm.Compiled      `json:"compiled"`
		Extra    llm.DirectorExtra `json:"extra"`
	}
	if !readJSON(w, r, &body) {
		return
	}
	if body.Compiled.Establishing == "" && body.Compiled.Facing == "" && body.Compiled.Reverse == "" {
		respond.Error(w, http.StatusBadRequest, "EMPTY_COMPILED", "需要 compiled 骨架（establishing/facing/reverse）")
		return
	}
	client, err := s.clientFor(r, "director")
	if err != nil {
		respond.Error(w, http.StatusBadRequest, "BAD_LLM_CONFIG", err.Error())
		return
	}
	if !client.Configured() {
		respond.Error(w, http.StatusServiceUnavailable, "LLM_NOT_CONFIGURED", llm.ErrNotConfigured.Error()+"，前端会沿用本地骨架")
		return
	}
	out, err := llm.Direct(r.Context(), client, body.Compiled, body.Extra)
	if err != nil {
		respond.Error(w, http.StatusBadGateway, "LLM_FAILED", err.Error())
		return
	}
	out["ok"] = true
	out["source"] = "llm"
	respond.JSON(w, http.StatusOK, out)
}

// POST /amap/routes  body: {mode?: "walking"|"driving", pairs: [{id, from:{lng,lat,poiId}, to:{...}}]}
func (s *server) routes(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Mode  string      `json:"mode"`
		Pairs []amap.Pair `json:"pairs"`
	}
	if !readJSON(w, r, &body) {
		return
	}
	pairs := body.Pairs
	if len(pairs) == 0 {
		respond.Error(w, http.StatusBadRequest, "", "需要 pairs")
		return
	}
	if body.Mode != "" && body.Mode != "walking" && body.Mode != "driving" {
		respond.Error(w, http.StatusBadRequest, "", "mode 只能是 walking 或 driving")
		return
	}
	if len(pairs) > 8 {
		pairs = pairs[:8]
	}
	key := s.webKeyFrom(r)
	if key == "" {
		respond.JSON(w, http.StatusOK, map[string]any{
			"ok":        true,
			"source":    "mock",
			"simulated": true,
			"note":      "模拟数据：按直线距离估算，未调用高德",
			"routes":    amap.MockRoutes(pairs, body.Mode),
		})
		return
	}
	routes, err := amap.Routes(r.Context(), pairs, key, body.Mode)
	if err != nil {
		writeAmapError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"source": "direction-v5",
		"note":   "查询时刻预估，不是拍摄日交通预测",
		"routes": routes,
	})
}

// POST /amap/personal-map  body: {orgName, lineList}
func (s *server) personalMap(w http.ResponseWriter, r *http.Request) {
	var body struct {
		OrgName  string `json:"orgName"`
		LineList []any  `json:"lineList"`
	}
	if !readJSON(w, r, &body) {
		return
	}
	if body.OrgName == "" || len(body.LineList) == 0 {
		respond.Error(w, http.StatusBadRequest, "", "需要 orgName 和 lineList")
		return
	}
	key := s.webKeyFrom(r)
	if key == "" {
		respond.JSON(w, http.StatusOK, map[string]any{
			"ok":        false,
			"simulated": true,
			"code":      "NO_WEB_KEY",
			"error":     "模拟模式：没有填 Web 服务 Key，不生成高德专属地图，单点导航仍可用",
		})
		return
	}
	orgName := []rune(body.OrgName)
	if len(orgName) > 40 {
		orgName = orgName[:40]
	}
	lines := body.LineList
	if len(lines) > 5 {
		lines = lines[:5]
	}
	link, raw, err := amap.PersonalMap(r.Context(), key, string(orgName), lines)
	if err != nil {
		if errors.Is(err, amap.ErrNoLink) {
			rawPreview := []rune(raw)
			if len(rawPreview) > 300 {
				rawPreview = rawPreview[:300]
			}
			respond.JSON(w, http.StatusBadGateway, map[string]any{
				"ok": false, "error": err.Error(), "raw": string(rawPreview),
			})
			return
		}
		writeAmapError(w, err)
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{
		"ok":     true,
		"link":   link,
		"source": "maps_schema_personal_map",
	})
}

func writeAmapError(w http.ResponseWriter, err error) {
	var ae *amap.Error
	if errors.As(err, &ae) {
		status := http.StatusBadGateway
		switch ae.Code {
		case amap.CodePlatNoMatch:
			status = http.StatusConflict
		case amap.CodeQPSLimit:
			status = http.StatusTooManyRequests
			w.Header().Set("Retry-After", "2")
		case amap.CodeQuotaExceeded:
			status = http.StatusTooManyRequests
		}
		respond.Error(w, status, ae.Code, ae.Message)
		return
	}
	respond.Error(w, http.StatusBadGateway, "AMAP_ERROR", err.Error())
}
