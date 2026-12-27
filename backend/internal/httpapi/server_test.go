package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"lenspin-backend/internal/amap"
	"lenspin-backend/internal/config"
	"lenspin-backend/internal/qianyu"
)

// newTestServer 生成一个前端目录里只有 index.html 的服务，MCP 上游指向给定地址。
func newTestServer(t *testing.T, cfg config.Config) http.Handler {
	t.Helper()
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<!doctype html><title>寻镜</title>"), 0o644); err != nil {
		t.Fatal(err)
	}
	cfg.FrontendDir = dir
	if cfg.MCPUpstream == "" {
		cfg.MCPUpstream = "http://127.0.0.1:1" // 故意不可达
	}
	if cfg.DeepSeekScriptModel == "" {
		cfg.DeepSeekScriptModel = "deepseek-flash"
	}
	if cfg.DeepSeekDirectorModel == "" {
		cfg.DeepSeekDirectorModel = "deepseek-v4-pro"
	}
	h, err := NewServer(cfg)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func do(t *testing.T, h http.Handler, method, path, body string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func webKey(k string) map[string]string { return map[string]string{"X-Amap-Web-Key": k} }

func llmKey(k string) map[string]string { return map[string]string{"X-LLM-Key": k} }

func decode(t *testing.T, rec *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var out map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
		t.Fatalf("响应不是 JSON：%s", rec.Body.String())
	}
	return out
}

func TestHealthReportsCapabilitiesWithoutKeys(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodGet, "/health", "", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("/health 应 200，实际 %d", rec.Code)
	}
	body := decode(t, rec)
	if body["backend"] != "go" || body["keyMode"] != "request" || body["tourPage"] != true {
		t.Fatalf("能力字段不对：%v", body)
	}
	if body["mcpReachable"] != false {
		t.Fatalf("上游不可达时 mcpReachable 应为 false：%v", body)
	}
	for _, field := range []string{"llmConfigured", "amapWebConfigured", "amapJsKey", "amapServiceProxy"} {
		if _, ok := body[field]; ok {
			t.Fatalf("/health 不应再报告服务端 Key 字段 %s：%v", field, body)
		}
	}
}

// 即使环境变量里有 Key，配置也不会读进来，服务端没有可代填的 Key。
func TestServerEnvKeysAreIgnored(t *testing.T) {
	t.Setenv("AMAP_WEB_KEY", "server-web-key")
	t.Setenv("AMAP_JS_KEY", "server-js-key")
	t.Setenv("AMAP_JS_SECURITY_CODE", "server-js-code")
	t.Setenv("DEEPSEEK_API_KEY", "server-llm-key")
	calls := 0
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Write([]byte(`{}`))
	}))
	defer up.Close()
	prevEp, prevQY := amap.Endpoints, qianyu.Endpoint
	amap.Endpoints.DirectionDriving, amap.Endpoints.DirectionWalking = up.URL, up.URL
	amap.Endpoints.StaticMap, amap.Endpoints.MCP, qianyu.Endpoint = up.URL, up.URL, up.URL
	defer func() { amap.Endpoints, qianyu.Endpoint = prevEp, prevQY }()

	cfg := config.Load()
	cfg.DeepSeekBaseURL = up.URL
	h := newTestServer(t, cfg)

	rec := do(t, h, http.MethodPost, "/amap/routes", `{"mode":"walking","pairs":[{"id":"a","from":{"lng":120.63,"lat":31.31},"to":{"lng":120.64,"lat":31.32}}]}`, nil)
	body := decode(t, rec)
	routes, _ := body["routes"].([]any)
	if rec.Code != http.StatusOK || body["source"] != "mock" || body["simulated"] != true || len(routes) != 1 {
		t.Fatalf("没带 Key 应返回模拟路线：%d %s", rec.Code, rec.Body.String())
	}
	if first := routes[0].(map[string]any); first["minutes"].(float64) < 1 || len(first["polyline"].([]any)) != 5 {
		t.Fatalf("模拟路线字段不对：%v", first)
	}
	rec = do(t, h, http.MethodPost, "/amap/personal-map", `{"orgName":"寻镜","lineList":[{}]}`, nil)
	body = decode(t, rec)
	if body["ok"] != false || body["simulated"] != true || body["link"] != nil {
		t.Fatalf("没带 Key 不应生成专属地图链接：%s", rec.Body.String())
	}
	rec = do(t, h, http.MethodPost, "/amap/crowd", `{"date":"2026-12-26","points":[{"id":"a","poiId":"B00155","typecode":"110200"}]}`, nil)
	body = decode(t, rec)
	if rec.Code != http.StatusOK || body["simulated"] != true || body["source"] != "mock" {
		t.Fatalf("没带 Key 应返回模拟客流：%s", rec.Body.String())
	}
	if rec = do(t, h, http.MethodGet, "/amap/static-map?location=120.6,31.3", "", nil); rec.Code != http.StatusConflict {
		t.Fatalf("静态图没带 Key 应 409，实际 %d", rec.Code)
	}
	if rec = do(t, h, http.MethodPost, "/api/llm/parse-script", `{"script":"x"}`, nil); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("大模型没带 Key 应 503，实际 %d", rec.Code)
	}
	if rec = do(t, h, http.MethodPost, "/api/llm/director", `{"compiled":{"place":"平江路","establishing":"骨架"},"extra":{}}`, nil); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("大模型没带 Key 应 503，实际 %d", rec.Code)
	}
	if calls != 0 {
		t.Fatalf("没带 Key 不应请求任何上游，实际 %d 次", calls)
	}
}

func TestRoutesUseHeaderKey(t *testing.T) {
	var keys []string
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		keys = append(keys, r.URL.Query().Get("key"))
		w.Write([]byte(`{"status":"1","route":{"paths":[{"distance":"1200","cost":{"duration":"600"},"polyline":"120.63,31.31;120.64,31.32"}]}}`))
	}))
	defer up.Close()
	prev := amap.Endpoints
	amap.Endpoints.DirectionWalking = up.URL
	defer func() { amap.Endpoints = prev }()

	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/amap/routes", `{"mode":"walking","pairs":[{"id":"a","from":{"lng":1,"lat":1},"to":{"lng":2,"lat":2}}]}`,
		map[string]string{"X-Amap-Web-Key": "user-key"})
	body := decode(t, rec)
	if body["source"] != "direction-v5" || len(keys) != 1 || keys[0] != "user-key" {
		t.Fatalf("应用请求头的 Key 调用路径规划：%s %v", rec.Body.String(), keys)
	}
}

func TestParseScriptWithoutKeyIs503(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/api/llm/parse-script", `{"script":"平江路晨光。"}`, nil)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("没有 Key 应 503，实际 %d", rec.Code)
	}
	if decode(t, rec)["code"] != "LLM_NOT_CONFIGURED" {
		t.Fatalf("错误码不对：%s", rec.Body.String())
	}
}

func TestParseScriptEmptyIs400(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/api/llm/parse-script", `{"script":"  "}`, llmKey("k"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("空剧本应 400，实际 %d", rec.Code)
	}
}

func TestParseScriptUsesLLMAndReturnsScenes(t *testing.T) {
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer sk-test" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Write([]byte(`{"choices":[{"message":{"content":"[{\"location\":\"平江路\",\"slot\":\"dawn\",\"storyTime\":\"06:20\",\"searchKeywords\":[\"古巷\"]}]"}}]}`))
	}))
	defer fake.Close()

	h := newTestServer(t, config.Config{DeepSeekBaseURL: fake.URL})
	rec := do(t, h, http.MethodPost, "/api/llm/parse-script", `{"script":"清晨平江路。"}`, llmKey("sk-test"))
	if rec.Code != http.StatusOK {
		t.Fatalf("应 200，实际 %d：%s", rec.Code, rec.Body.String())
	}
	body := decode(t, rec)
	scenes, _ := body["scenes"].([]any)
	if body["source"] != "llm" || len(scenes) != 1 {
		t.Fatalf("返回不对：%v", body)
	}
	first := scenes[0].(map[string]any)
	if first["location"] != "平江路" || first["storyTime"] != "06:20" {
		t.Fatalf("场次字段不对：%v", first)
	}
}

func TestLLMUpstreamFailureIs502(t *testing.T) {
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusInternalServerError)
	}))
	defer fake.Close()
	h := newTestServer(t, config.Config{DeepSeekBaseURL: fake.URL})
	rec := do(t, h, http.MethodPost, "/api/llm/parse-script", `{"script":"x"}`, llmKey("sk"))
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("上游 500 应 502，实际 %d", rec.Code)
	}
}

func TestDirectorValidatesFactsEndToEnd(t *testing.T) {
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// 模型丢了地名：应被校验掉
		w.Write([]byte(`{"choices":[{"message":{"content":"{\"establishing\":\"远景，逆光中的桥\",\"facing\":\"阿禾站在岸边，平江路的河埠头旁\"}"}}]}`))
	}))
	defer fake.Close()
	h := newTestServer(t, config.Config{DeepSeekBaseURL: fake.URL})
	body := `{"compiled":{"place":"平江路","establishing":"骨架远景","facing":"骨架正打","parts":{"establishing":{"light":"逆光"},"facing":{"markNames":["河埠头"]}}},"extra":{"beat":"阿禾沿河走","platform":"通用"}}`
	rec := do(t, h, http.MethodPost, "/api/llm/director", body, llmKey("sk"))
	if rec.Code != http.StatusOK {
		t.Fatalf("应 200，实际 %d：%s", rec.Code, rec.Body.String())
	}
	out := decode(t, rec)
	if _, ok := out["establishing"]; ok {
		t.Fatalf("establishing 丢了平江路，应被丢弃：%v", out)
	}
	if _, ok := out["facing"]; !ok {
		t.Fatalf("facing 保留了平江路和河埠头，应保留：%v", out)
	}
	dropped, _ := out["dropped"].([]any)
	if len(dropped) != 1 || dropped[0] != "establishing" {
		t.Fatalf("dropped 不对：%v", out["dropped"])
	}
}

func TestScriptAndDirectorUseTheirOwnModels(t *testing.T) {
	var models []string
	fake := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Model string `json:"model"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		models = append(models, body.Model)
		w.Write([]byte(`{"choices":[{"message":{"content":"[{\"location\":\"平江路\"}]"}}]}`))
	}))
	defer fake.Close()

	h := newTestServer(t, config.Config{DeepSeekBaseURL: fake.URL})
	do(t, h, http.MethodPost, "/api/llm/parse-script", `{"script":"清晨平江路。"}`, llmKey("sk"))
	// 导演扩写即使模型输出不合格（被事实校验丢弃），也已经带着导演模型名发出了请求
	do(t, h, http.MethodPost, "/api/llm/director", `{"compiled":{"place":"平江路","establishing":"骨架"},"extra":{}}`, llmKey("sk"))

	if len(models) != 2 || models[0] != "deepseek-flash" || models[1] != "deepseek-v4-pro" {
		t.Fatalf("拆场应用 deepseek-flash、导演应用 deepseek-v4-pro，实际 %v", models)
	}

	rec := do(t, h, http.MethodGet, "/health", "", nil)
	body := decode(t, rec)
	if body["llmScriptModel"] != "deepseek-flash" || body["llmDirectorModel"] != "deepseek-v4-pro" {
		t.Fatalf("/health 应同时报告两个模型：%v", body)
	}
}

func TestDirectorNeedsCompiled(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/api/llm/director", `{"extra":{}}`, llmKey("sk"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("缺少骨架应 400，实际 %d", rec.Code)
	}
}

func TestLocalHeaderKeyOverrideRequiresHTTPS(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/api/llm/parse-script", `{"script":"x"}`, map[string]string{
		"X-LLM-Key":      "sk-user",
		"X-LLM-Base-Url": "http://evil.local/v1",
	})
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("非 https 的覆盖地址应 400，实际 %d", rec.Code)
	}
}

func TestRoutesRejectsUnknownMode(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/amap/routes", `{"mode":"bike","pairs":[{"id":"1"}]}`, webKey("k"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("未知 mode 应 400，实际 %d %s", rec.Code, rec.Body.String())
	}
}

func TestRoutesQPSLimitIs429WithCode(t *testing.T) {
	up := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"status":"0","info":"CUQPS_HAS_EXCEEDED_THE_LIMIT","infocode":"10021"}`))
	}))
	defer up.Close()
	prevEp, prevBackoff := amap.Endpoints, amap.RetryBackoff
	amap.Endpoints.DirectionDriving = up.URL
	amap.RetryBackoff = []time.Duration{0}
	defer func() { amap.Endpoints, amap.RetryBackoff = prevEp, prevBackoff }()

	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/amap/routes", `{"pairs":[{"id":"1","from":{"lng":1,"lat":1},"to":{"lng":2,"lat":2}}]}`, webKey("k"))
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("QPS 超限应 429，实际 %d %s", rec.Code, rec.Body.String())
	}
	if decode(t, rec)["code"] != "QPS_LIMIT" || rec.Header().Get("Retry-After") == "" {
		t.Fatalf("应返回 QPS_LIMIT 与 Retry-After：%s %v", rec.Body.String(), rec.Header())
	}
}

func TestPersonalMapValidatesBody(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodPost, "/amap/personal-map", `{"orgName":"寻镜"}`, webKey("k"))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("缺少 lineList 应 400，实际 %d", rec.Code)
	}
}

func TestMCPProxyForwardsAndReports503WhenDown(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"path":"` + r.URL.Path + `","echo":` + string(b) + `}`))
	}))
	defer upstream.Close()

	up := newTestServer(t, config.Config{MCPUpstream: upstream.URL})
	rec := do(t, up, http.MethodPost, "/mcp", `{"jsonrpc":"2.0","id":1,"method":"tools/list"}`, nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"path":"/mcp"`) || !strings.Contains(rec.Body.String(), "tools/list") {
		t.Fatalf("/mcp 没有正确转发：%d %s", rec.Code, rec.Body.String())
	}

	down := newTestServer(t, config.Config{MCPUpstream: "http://127.0.0.1:1"})
	rec = do(t, down, http.MethodPost, "/session", `{}`, nil)
	if rec.Code != http.StatusServiceUnavailable || decode(t, rec)["code"] != "MCP_UPSTREAM_DOWN" {
		t.Fatalf("上游未启动应 503 MCP_UPSTREAM_DOWN，实际 %d %s", rec.Code, rec.Body.String())
	}
}

func TestStaticFrontendIsServed(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodGet, "/", "", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), "寻镜") {
		t.Fatalf("首页应由后端托管，实际 %d", rec.Code)
	}
}

func TestCORSAllowsLocalOriginOnly(t *testing.T) {
	h := newTestServer(t, config.Config{})
	rec := do(t, h, http.MethodGet, "/health", "", map[string]string{"Origin": "http://localhost:8765"})
	if rec.Header().Get("Access-Control-Allow-Origin") != "http://localhost:8765" {
		t.Fatal("本机来源应允许 CORS")
	}
	rec = do(t, h, http.MethodGet, "/health", "", map[string]string{"Origin": "https://evil.example"})
	if rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("外部来源不应获得 CORS")
	}
}
