// Package amap 封装高德服务端调用：路径规划 2.0、专属地图（高德 MCP）、静态图，以及 POI 图片代理。
package amap

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Endpoints 允许测试替换上游地址。
var Endpoints = struct {
	DirectionDriving string
	DirectionWalking string
	StaticMap        string
	MCP              string
}{
	DirectionDriving: "https://restapi.amap.com/v5/direction/driving",
	DirectionWalking: "https://restapi.amap.com/v5/direction/walking",
	StaticMap:        "https://restapi.amap.com/v3/staticmap",
	MCP:              "https://mcp.amap.com/mcp",
}

// HTTPClient 默认超时，测试可替换。
var HTTPClient = &http.Client{Timeout: 15 * time.Second}

// 错误码：
//
//	PLAT_NOMATCH   Key 类型不对（10009）          -> HTTP 409
//	QPS_LIMIT      并发/频率超限，可退避重试         -> HTTP 429 + Retry-After
//	QUOTA_EXCEEDED 当日配额用尽，重试无效            -> HTTP 429
//	AMAP_ERROR     其他上游错误                      -> HTTP 502
const (
	CodePlatNoMatch   = "PLAT_NOMATCH"
	CodeQPSLimit      = "QPS_LIMIT"
	CodeQuotaExceeded = "QUOTA_EXCEEDED"
	CodeAmapError     = "AMAP_ERROR"
)

// Error 带错误码，便于 HTTP 层映射状态码。
type Error struct {
	Code    string
	Message string
}

func (e *Error) Error() string { return e.Message }

func newErr(code, msg string) error { return &Error{Code: code, Message: msg} }

// IsRateLimit 判断是否为限流 / 配额类错误。
func IsRateLimit(err error) bool {
	var ae *Error
	return errors.As(err, &ae) && (ae.Code == CodeQPSLimit || ae.Code == CodeQuotaExceeded)
}

var (
	qpsInfocodes   = map[string]bool{"10004": true, "10014": true, "10019": true, "10020": true, "10021": true, "10022": true, "10023": true}
	quotaInfocodes = map[string]bool{"10003": true, "10044": true}
	qpsInfoRe      = regexp.MustCompile(`(?i)QPS_HAS_EXCEEDED|ACCESS_TOO_FREQUENT`)
	quotaInfoRe    = regexp.MustCompile(`(?i)DAILY_QUERY_OVER_LIMIT`)
)

// classifyFailure 按高德 infocode / info 归类失败原因。
func classifyFailure(infocode, info string) string {
	if infocode == "10009" || info == "USERKEY_PLAT_NOMATCH" {
		return CodePlatNoMatch
	}
	if qpsInfocodes[infocode] || qpsInfoRe.MatchString(info) {
		return CodeQPSLimit
	}
	if quotaInfocodes[infocode] || quotaInfoRe.MatchString(info) {
		return CodeQuotaExceeded
	}
	return CodeAmapError
}

// classifyText 归类高德 MCP 返回的纯文本错误。
func classifyText(text string) string {
	if strings.Contains(text, "USERKEY_PLAT_NOMATCH") {
		return CodePlatNoMatch
	}
	if qpsInfoRe.MatchString(text) {
		return CodeQPSLimit
	}
	if quotaInfoRe.MatchString(text) {
		return CodeQuotaExceeded
	}
	return CodeAmapError
}

func failureErr(code, infocode, info, fallback string) error {
	tag := strings.TrimSpace(infocode + " " + info)
	switch code {
	case CodePlatNoMatch:
		return newErr(code, "这个 Key 不能调用路径规划 2.0，需要 Web 服务类型的 Key")
	case CodeQPSLimit:
		if tag == "" {
			tag = "CUQPS_HAS_EXCEEDED_THE_LIMIT"
		}
		return newErr(code, "高德 QPS 超限（"+tag+"），退避重试后仍被限流，请稍后再试或降低调用频率")
	case CodeQuotaExceeded:
		if tag == "" {
			tag = "DAILY_QUERY_OVER_LIMIT"
		}
		return newErr(code, "高德 Key 当日调用量已用完（"+tag+"），重试无效，请更换 Key 或次日再试")
	}
	if info == "" {
		info = fallback
	}
	return newErr(CodeAmapError, info)
}

// RetryBackoff 是 QPS 超限后的退避间隔，长度即最大重试次数；测试可替换。
var RetryBackoff = []time.Duration{300 * time.Millisecond, 800 * time.Millisecond}

func sleepCtx(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return nil
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-t.C:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// Point 对应前端路网任务的起终点。
type Point struct {
	Lng   float64 `json:"lng"`
	Lat   float64 `json:"lat"`
	PoiID string  `json:"poiId"`
}

// Pair 对应 /amap/routes 请求里的一段路线。
type Pair struct {
	ID   any   `json:"id"`
	From Point `json:"from"`
	To   Point `json:"to"`
}

// DrivingRoute 是单段路线的结果。
type DrivingRoute struct {
	Minutes   int          `json:"minutes"`
	Km        float64      `json:"km"`
	Polyline  [][2]float64 `json:"polyline"`
	QueriedAt string       `json:"queriedAt"`
}

func llParam(lng, lat float64) string {
	return fmt.Sprintf("%.6f,%.6f", lng, lat)
}

// isRealPoi 过滤掉示例与模拟数据的假 ID，它们不能送到真实接口。
func isRealPoi(id string) bool {
	return id != "" && id != "—" && !strings.HasPrefix(id, "DEMO") && !strings.HasPrefix(id, "MOCK")
}

// decodeDrivingPath 与前端一致：把 polyline 串拆成坐标数组，去掉连续重复点，保留 6 位小数。
func decodeDrivingPath(path map[string]any) [][2]float64 {
	coords := [][2]float64{}
	push := func(pair string) {
		bits := strings.Split(pair, ",")
		if len(bits) < 2 {
			return
		}
		lng, err1 := strconv.ParseFloat(bits[0], 64)
		lat, err2 := strconv.ParseFloat(bits[1], 64)
		if err1 != nil || err2 != nil || math.IsNaN(lng) || math.IsNaN(lat) || math.IsInf(lng, 0) || math.IsInf(lat, 0) {
			return
		}
		p := [2]float64{round6(lng), round6(lat)}
		if n := len(coords); n > 0 && coords[n-1] == p {
			return
		}
		coords = append(coords, p)
	}
	if s := asStr(path["polyline"]); s != "" {
		for _, part := range strings.Split(s, ";") {
			push(part)
		}
	}
	if steps, ok := path["steps"].([]any); ok {
		for _, st := range steps {
			m, _ := st.(map[string]any)
			if s := asStr(m["polyline"]); s != "" {
				for _, part := range strings.Split(s, ";") {
					push(part)
				}
			}
		}
	}
	return coords
}

func round6(v float64) float64 { return math.Round(v*1e6) / 1e6 }

func asStr(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	}
	return ""
}

// toFloat 兼容高德返回的数字字符串与数字。
func toFloat(v any) (float64, bool) {
	switch t := v.(type) {
	case float64:
		return t, true
	case string:
		f, err := strconv.ParseFloat(t, 64)
		return f, err == nil
	}
	return 0, false
}

// DirectionV5 调用路径规划 2.0（驾车，strategy=32）。
func DirectionV5(ctx context.Context, from, to Point, key string) (*DrivingRoute, error) {
	return directionV5(ctx, Endpoints.DirectionDriving, from, to, key, map[string]string{"strategy": "32"})
}

// WalkingV5 调用路径规划 2.0（步行）。首页三段步行路线使用它。
func WalkingV5(ctx context.Context, from, to Point, key string) (*DrivingRoute, error) {
	return directionV5(ctx, Endpoints.DirectionWalking, from, to, key, nil)
}

func directionV5(ctx context.Context, endpoint string, from, to Point, key string, extra map[string]string) (*DrivingRoute, error) {
	params := url.Values{}
	params.Set("key", key)
	params.Set("origin", llParam(from.Lng, from.Lat))
	params.Set("destination", llParam(to.Lng, to.Lat))
	params.Set("show_fields", "cost,polyline")
	for k, v := range extra {
		params.Set(k, v)
	}
	if isRealPoi(from.PoiID) {
		params.Set("origin_id", from.PoiID)
	}
	if isRealPoi(to.PoiID) {
		params.Set("destination_id", to.PoiID)
	}
	var body map[string]any
	for attempt := 0; ; attempt++ {
		b, err := getJSON(ctx, endpoint+"?"+params.Encode())
		if err != nil {
			return nil, newErr(CodeAmapError, err.Error())
		}
		if asStr(b["status"]) == "1" {
			body = b
			break
		}
		infocode, failInfo := asStr(b["infocode"]), asStr(b["info"])
		code := classifyFailure(infocode, failInfo)
		if code == CodeQPSLimit && attempt < len(RetryBackoff) {
			if err := sleepCtx(ctx, RetryBackoff[attempt]); err != nil {
				return nil, newErr(CodeAmapError, err.Error())
			}
			continue
		}
		return nil, failureErr(code, infocode, failInfo, "路径规划 2.0 没有返回路线")
	}
	info := asStr(body["info"])
	route, _ := body["route"].(map[string]any)
	paths, _ := route["paths"].([]any)
	var path map[string]any
	if len(paths) > 0 {
		path, _ = paths[0].(map[string]any)
	}
	if asStr(body["status"]) != "1" || path == nil {
		if info == "" {
			info = "路径规划 2.0 没有返回路线"
		}
		return nil, newErr("AMAP_ERROR", info)
	}
	cost, _ := path["cost"].(map[string]any)
	seconds, ok := toFloat(cost["duration"])
	if !ok {
		seconds, ok = toFloat(path["duration"])
	}
	if !ok {
		return nil, newErr("AMAP_ERROR", "路径规划 2.0 没有返回耗时")
	}
	distance, _ := toFloat(path["distance"])
	return &DrivingRoute{
		Minutes:   maxInt(1, int(math.Round(seconds/60))),
		Km:        math.Round(distance/100) / 10,
		Polyline:  decodeDrivingPath(path),
		QueriedAt: time.Now().UTC().Format(time.RFC3339Nano),
	}, nil
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

// RoutesResult 单条结果：成功带 minutes/km/polyline，失败带 error。
type RoutesResult map[string]any

// Routes 逐段调用路径规划；mode 为 "walking" 时走步行，其余（含空值）走驾车。
// 遇到 Key 类型不对时整体返回 PLAT_NOMATCH；所有路段都被限流 / 配额挡住时整体返回
// QPS_LIMIT / QUOTA_EXCEEDED（HTTP 层映射为 429）；部分失败时每条失败结果带 code。
func Routes(ctx context.Context, pairs []Pair, key, mode string) ([]RoutesResult, error) {
	plan := DirectionV5
	if mode == "walking" {
		plan = WalkingV5
	}
	out := []RoutesResult{}
	var firstRate error
	failed := 0
	for i, pair := range pairs {
		id := idString(pair.ID, i)
		hit, err := plan(ctx, pair.From, pair.To, key)
		if err != nil {
			code := CodeAmapError
			var ae *Error
			if errors.As(err, &ae) {
				code = ae.Code
				if code == CodePlatNoMatch {
					return nil, err
				}
			}
			if IsRateLimit(err) && firstRate == nil {
				firstRate = err
			}
			failed++
			out = append(out, RoutesResult{"id": id, "error": err.Error(), "code": code})
			continue
		}
		out = append(out, RoutesResult{
			"id":        id,
			"minutes":   hit.Minutes,
			"km":        hit.Km,
			"polyline":  hit.Polyline,
			"queriedAt": hit.QueriedAt,
		})
	}
	if firstRate != nil && failed == len(pairs) {
		return nil, firstRate
	}
	return out, nil
}

func idString(id any, fallback int) string {
	if id == nil {
		return strconv.Itoa(fallback)
	}
	if s := asStr(id); s != "" {
		return s
	}
	return strconv.Itoa(fallback)
}

func getJSON(ctx context.Context, rawURL string) (map[string]any, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, err
	}
	res, err := HTTPClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("高德请求失败：%w", err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	var data map[string]any
	if err := json.Unmarshal(raw, &data); err != nil {
		return nil, fmt.Errorf("高德返回不是 JSON（HTTP %d）", res.StatusCode)
	}
	return data, nil
}
