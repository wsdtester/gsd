package amap

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

// useServer 把 Endpoints 指向测试服务，测试结束后还原。
func useServer(t *testing.T, handler http.HandlerFunc) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(handler)
	prev := Endpoints
	t.Cleanup(func() {
		Endpoints = prev
		srv.Close()
	})
	Endpoints.DirectionDriving = srv.URL + "/v5/direction/driving"
	Endpoints.DirectionWalking = srv.URL + "/v5/direction/walking"
	Endpoints.StaticMap = srv.URL + "/v3/staticmap"
	Endpoints.MCP = srv.URL + "/mcp"
	return srv
}

func TestDirectionV5DecodesPolylineAndTime(t *testing.T) {
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if q.Get("key") != "k" || q.Get("strategy") != "32" || q.Get("origin_id") != "B0001" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.Write([]byte(`{"status":"1","info":"OK","route":{"paths":[{
			"distance":"1648",
			"cost":{"duration":"1336"},
			"polyline":"120.1,30.1;120.1,30.1;120.2,30.2",
			"steps":[{"polyline":"120.2,30.2;120.3,30.3"}]
		}]}}`))
	})
	hit, err := DirectionV5(context.Background(),
		Point{Lng: 120.1, Lat: 30.1, PoiID: "B0001"},
		Point{Lng: 120.3, Lat: 30.3, PoiID: "—"}, "k")
	if err != nil {
		t.Fatalf("路线请求失败：%v", err)
	}
	if hit.Minutes != 22 || hit.Km != 1.6 {
		t.Fatalf("耗时/距离不对：%+v", hit)
	}
	if len(hit.Polyline) != 3 {
		t.Fatalf("连续重复点应去掉，期望 3 个点，得到 %v", hit.Polyline)
	}
}

func TestWalkingV5UsesWalkingEndpointAndPathLevelDuration(t *testing.T) {
	var hitPath string
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		hitPath = r.URL.Path
		if r.URL.Query().Get("strategy") != "" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		// 步行返回的耗时可能直接在 path 上，也可能在 cost 里
		w.Write([]byte(`{"status":"1","info":"OK","route":{"paths":[{
			"distance":"900",
			"duration":"600",
			"steps":[{"polyline":"121.49,31.24;121.48,31.23"}]
		}]}}`))
	})
	hit, err := WalkingV5(context.Background(), Point{Lng: 121.49, Lat: 31.24}, Point{Lng: 121.48, Lat: 31.23}, "k")
	if err != nil {
		t.Fatalf("步行请求失败：%v", err)
	}
	if hitPath != "/v5/direction/walking" {
		t.Fatalf("应命中步行端点，实际 %s", hitPath)
	}
	if hit.Minutes != 10 || hit.Km != 0.9 || len(hit.Polyline) != 2 {
		t.Fatalf("步行耗时/距离/折线不对：%+v", hit)
	}
}

func TestRoutesWalkingModeCallsWalkingEndpoint(t *testing.T) {
	var paths []string
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		w.Write([]byte(`{"status":"1","route":{"paths":[{"distance":"100","duration":"60","polyline":"1,2;3,4"}]}}`))
	})
	out, err := Routes(context.Background(), []Pair{{ID: "a"}}, "k", "walking")
	if err != nil || len(out) != 1 || out[0]["minutes"] != 1 {
		t.Fatalf("walking 模式结果不对：%v %v", out, err)
	}
	if len(paths) != 1 || paths[0] != "/v5/direction/walking" {
		t.Fatalf("walking 模式应只请求步行端点，实际 %v", paths)
	}

	paths = nil
	if _, err := Routes(context.Background(), []Pair{{ID: "b"}}, "k", ""); err != nil {
		t.Fatalf("默认模式出错：%v", err)
	}
	if len(paths) != 1 || paths[0] != "/v5/direction/driving" {
		t.Fatalf("默认应走驾车端点，实际 %v", paths)
	}
}

func TestDirectionV5PlatNoMatchIs409Code(t *testing.T) {
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"status":"0","info":"USERKEY_PLAT_NOMATCH","infocode":"10009"}`))
	})
	_, err := DirectionV5(context.Background(), Point{}, Point{}, "k")
	var ae *Error
	if !errors.As(err, &ae) || ae.Code != "PLAT_NOMATCH" {
		t.Fatalf("应返回 PLAT_NOMATCH，实际 %v", err)
	}
}

func noBackoff(t *testing.T) {
	t.Helper()
	prev := RetryBackoff
	RetryBackoff = []time.Duration{0, 0}
	t.Cleanup(func() { RetryBackoff = prev })
}

func TestClassifyFailure(t *testing.T) {
	cases := []struct{ infocode, info, want string }{
		{"10009", "USERKEY_PLAT_NOMATCH", CodePlatNoMatch},
		{"10021", "CUQPS_HAS_EXCEEDED_THE_LIMIT", CodeQPSLimit},
		{"10004", "ACCESS_TOO_FREQUENT", CodeQPSLimit},
		{"", "CKQPS_HAS_EXCEEDED_THE_LIMIT", CodeQPSLimit},
		{"10003", "DAILY_QUERY_OVER_LIMIT", CodeQuotaExceeded},
		{"10044", "USER_DAILY_QUERY_OVER_LIMIT", CodeQuotaExceeded},
		{"20003", "NOROUTE", CodeAmapError},
	}
	for _, c := range cases {
		if got := classifyFailure(c.infocode, c.info); got != c.want {
			t.Fatalf("%s/%s 应归为 %s，实际 %s", c.infocode, c.info, c.want, got)
		}
	}
}

func TestDirectionV5RetriesQPSThenSucceeds(t *testing.T) {
	noBackoff(t)
	calls := 0
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		if calls < 3 {
			w.Write([]byte(`{"status":"0","info":"CUQPS_HAS_EXCEEDED_THE_LIMIT","infocode":"10021"}`))
			return
		}
		w.Write([]byte(`{"status":"1","route":{"paths":[{"distance":"1000","cost":{"duration":"600"},"polyline":"1,2;3,4"}]}}`))
	})
	hit, err := DirectionV5(context.Background(), Point{}, Point{}, "k")
	if err != nil || hit.Minutes != 10 {
		t.Fatalf("QPS 超限应退避重试后成功：%v %v", hit, err)
	}
	if calls != 3 {
		t.Fatalf("应请求 3 次（2 次限流 + 1 次成功），实际 %d", calls)
	}
}

func TestDirectionV5QPSExhaustedReturnsQPSLimit(t *testing.T) {
	noBackoff(t)
	calls := 0
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Write([]byte(`{"status":"0","info":"CUQPS_HAS_EXCEEDED_THE_LIMIT","infocode":"10021"}`))
	})
	_, err := DirectionV5(context.Background(), Point{}, Point{}, "k")
	var ae *Error
	if !errors.As(err, &ae) || ae.Code != CodeQPSLimit {
		t.Fatalf("重试耗尽应返回 QPS_LIMIT，实际 %v", err)
	}
	if !strings.Contains(ae.Message, "10021") || !IsRateLimit(err) {
		t.Fatalf("错误信息应带高德 infocode：%q", ae.Message)
	}
	if calls != 1+len(RetryBackoff) {
		t.Fatalf("应重试 %d 次后放弃，实际请求 %d 次", len(RetryBackoff), calls)
	}
}

func TestDirectionV5QuotaIsNotRetried(t *testing.T) {
	noBackoff(t)
	calls := 0
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Write([]byte(`{"status":"0","info":"DAILY_QUERY_OVER_LIMIT","infocode":"10003"}`))
	})
	_, err := DirectionV5(context.Background(), Point{}, Point{}, "k")
	var ae *Error
	if !errors.As(err, &ae) || ae.Code != CodeQuotaExceeded {
		t.Fatalf("应返回 QUOTA_EXCEEDED，实际 %v", err)
	}
	if calls != 1 {
		t.Fatalf("配额用尽重试无意义，应只请求 1 次，实际 %d", calls)
	}
}

func TestRoutesAllRateLimitedReturnsErrorButPartialKeepsPerPairCode(t *testing.T) {
	noBackoff(t)
	all := func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"status":"0","info":"CUQPS_HAS_EXCEEDED_THE_LIMIT","infocode":"10021"}`))
	}
	srv := useServer(t, all)
	_, err := Routes(context.Background(), []Pair{{ID: "a"}, {ID: "b"}}, "k", "")
	var ae *Error
	if !errors.As(err, &ae) || ae.Code != CodeQPSLimit {
		t.Fatalf("全部被限流应整体返回 QPS_LIMIT，实际 %v", err)
	}
	srv.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("origin") == "1.000000,1.000000" {
			w.Write([]byte(`{"status":"1","route":{"paths":[{"distance":"100","cost":{"duration":"60"},"polyline":"1,2;3,4"}]}}`))
			return
		}
		all(w, r)
	})
	out, err := Routes(context.Background(), []Pair{
		{ID: "ok", From: Point{Lng: 1, Lat: 1}},
		{ID: "limited", From: Point{Lng: 2, Lat: 2}},
	}, "k", "")
	if err != nil || len(out) != 2 {
		t.Fatalf("部分成功应返回 200 风格结果：%v %v", out, err)
	}
	if out[0]["code"] != nil || out[1]["code"] != CodeQPSLimit {
		t.Fatalf("失败路段应带 QPS_LIMIT 码：%v", out)
	}
}

func TestRoutesStopsOnPlatNoMatchButKeepsPerPairErrors(t *testing.T) {
	calls := 0
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.Write([]byte(`{"status":"0","info":"NOROUTE"}`))
	})
	out, err := Routes(context.Background(), []Pair{{ID: "7"}, {}}, "k", "")
	if err != nil {
		t.Fatalf("普通失败应按段记录，不应整体报错：%v", err)
	}
	if len(out) != 2 || out[0]["id"] != "7" || out[0]["error"] == nil {
		t.Fatalf("逐段错误记录不对：%v", out)
	}
	if calls != 2 {
		t.Fatalf("应逐段请求两次，实际 %d", calls)
	}
}

func TestExtractLinkFindsHttpOrAmapUri(t *testing.T) {
	cases := map[string]string{
		"专属地图已生成：https://www.amap.com/abc?x=1 请打开": "https://www.amap.com/abc?x=1",
		"打开 amapuri://route/plan?from=1 即可":        "amapuri://route/plan?from=1",
		"没有链接": "",
	}
	for in, want := range cases {
		if got := ExtractLink(in); got != want {
			t.Fatalf("ExtractLink(%q) = %q，期望 %q", in, got, want)
		}
	}
}

func TestPersonalMapRunsMCPHandshakeAndReturnsLink(t *testing.T) {
	var methods []string
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("key") != "k" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		body, _ := io.ReadAll(r.Body)
		var rpc struct {
			Method string `json:"method"`
		}
		_ = json.Unmarshal(body, &rpc)
		methods = append(methods, rpc.Method)
		switch rpc.Method {
		case "initialize":
			w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{}}`))
		case "notifications/initialized":
			w.WriteHeader(http.StatusAccepted)
		case "tools/call":
			w.Write([]byte(`{"jsonrpc":"2.0","id":2,"result":{"content":[{"type":"text","text":"地图链接：https://uri.amap.com/xyz"}]}}`))
		}
	})
	link, _, err := PersonalMap(context.Background(), "k", "寻镜", []any{map[string]any{"name": "平江路"}})
	if err != nil {
		t.Fatalf("专属地图失败：%v", err)
	}
	if link != "https://uri.amap.com/xyz" {
		t.Fatalf("链接不对：%s", link)
	}
	if strings.Join(methods, ",") != "initialize,notifications/initialized,tools/call" {
		t.Fatalf("MCP 握手顺序不对：%v", methods)
	}
}

func TestPersonalMapPlatNoMatchFromMCPText(t *testing.T) {
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if strings.Contains(string(body), "tools/call") {
			w.Write([]byte(`{"result":{"content":[{"type":"text","text":"USERKEY_PLAT_NOMATCH"}]}}`))
			return
		}
		w.Write([]byte(`{}`))
	})
	_, _, err := PersonalMap(context.Background(), "k", "寻镜", []any{"x"})
	var ae *Error
	if !errors.As(err, &ae) || ae.Code != "PLAT_NOMATCH" {
		t.Fatalf("应返回 PLAT_NOMATCH，实际 %v", err)
	}
}

func TestCheckImageURLAllowlist(t *testing.T) {
	ok := []string{
		"https://store.is.autonavi.com/pic/a.jpg",
		"https://aos-cdn.alicdn.com/x.png",
		"https://img.amap.com/photo.jpg",
		"https://amap.com/a.jpg",
	}
	bad := []string{
		"http://store.is.autonavi.com/a.jpg", // 非 https
		"https://evil.com/a.jpg",             // 非白名单
		"https://amap.com.evil.com/a.jpg",    // 后缀伪装
		"https://user@store.amap.com/a.jpg",  // 带用户信息
		"https://store.amap.com:8443/a.jpg",  // 非默认端口
		"https://127.0.0.1/a.jpg",            // 内网地址
		"https://localhost/a.jpg",
	}
	for _, raw := range ok {
		u, _ := url.Parse(raw)
		if err := CheckImageURL(u); err != nil {
			t.Fatalf("%s 应放行：%v", raw, err)
		}
	}
	for _, raw := range bad {
		u, _ := url.Parse(raw)
		if err := CheckImageURL(u); err == nil {
			t.Fatalf("%s 应拒绝", raw)
		}
	}
}

func TestImageProxyRejectsNonAllowlistedHostWithoutFetching(t *testing.T) {
	req := httptest.NewRequest(http.MethodGet, "/api/image-proxy?url="+url.QueryEscape("https://169.254.169.254/latest/meta-data"), nil)
	rec := httptest.NewRecorder()
	ImageProxy(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("非白名单应 400，实际 %d：%s", rec.Code, rec.Body.String())
	}
}

func TestImageProxyRequiresURL(t *testing.T) {
	rec := httptest.NewRecorder()
	ImageProxy(rec, httptest.NewRequest(http.MethodGet, "/api/image-proxy", nil))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("缺少 url 应 400，实际 %d", rec.Code)
	}
}

func TestStaticMapProxiesImageWithCacheHeader(t *testing.T) {
	var gotQuery url.Values
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		gotQuery = r.URL.Query()
		w.Header().Set("Content-Type", "image/png")
		w.Write([]byte("\x89PNG-test"))
	})
	h := StaticMap(func(*http.Request) string { return "server-key" })
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodGet, "/amap/static-map?location=121.4805,31.2392&zoom=15&size=872*852&scale=1", nil))
	if rec.Code != http.StatusOK || rec.Body.String() != "\x89PNG-test" {
		t.Fatalf("应透传图片，实际 %d %q", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Cache-Control") == "" {
		t.Fatal("静态图应带 Cache-Control，避免首页每次重新请求")
	}
	if gotQuery.Get("key") != "server-key" || gotQuery.Get("zoom") != "15" || gotQuery.Get("size") != "872*852" {
		t.Fatalf("上游参数不对：%v", gotQuery)
	}
}

func TestStaticMapUpstreamErrorNeverEchoesKey(t *testing.T) {
	useServer(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"info":"USERKEY_PLAT_NOMATCH","infocode":"10009","status":"0","key":"server-key"}`))
	})
	h := StaticMap(func(*http.Request) string { return "server-key" })
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodGet, "/amap/static-map?location=121.4805,31.2392", nil))
	if rec.Code != http.StatusBadGateway {
		t.Fatalf("上游非图片应 502，实际 %d", rec.Code)
	}
	if strings.Contains(rec.Body.String(), "server-key") {
		t.Fatalf("错误响应不能回显 Key：%s", rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "USERKEY_PLAT_NOMATCH") {
		t.Fatalf("应保留 info 便于排查：%s", rec.Body.String())
	}
}

func TestStaticMapNeedsKeyAndValidatesParams(t *testing.T) {
	noKey := StaticMap(func(*http.Request) string { return "" })
	rec := httptest.NewRecorder()
	noKey(rec, httptest.NewRequest(http.MethodGet, "/amap/static-map?location=120.1,30.1", nil))
	if rec.Code != http.StatusConflict {
		t.Fatalf("没有 Key 应 409，实际 %d", rec.Code)
	}

	withKey := StaticMap(func(*http.Request) string { return "k" })
	rec = httptest.NewRecorder()
	withKey(rec, httptest.NewRequest(http.MethodGet, "/amap/static-map?location=drop;table", nil))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("非法 location 应 400，实际 %d", rec.Code)
	}
}
