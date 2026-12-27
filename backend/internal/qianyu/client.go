// Package qianyu 调用高德千舆 MCP 的驻留统计（stay_statistics），并提供无 Key 时的模拟曲线。
//
// 协议按高德官方开源客户端（AMap-Web/gaode-dsh-experts）实现：Streamable HTTP 的 MCP，
// Key 放在请求头 key 里；stay_statistics 是异步任务，参数包在 request 里，
// 查询结果用扁平参数 {taskId, taskType}。
package qianyu

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// Endpoint 是千舆 MCP 地址，测试可替换。
var Endpoint = "https://aicloud.amap.com/rest/api/qianyu/mcp"

const (
	protocolVersion = "2025-06-18"
	maxBody         = 8 << 20
)

// HTTPClient 不跟随重定向，避免 key 请求头被带到别的地址。
var HTTPClient = &http.Client{
	Timeout:       20 * time.Second,
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

// 错误码。
const (
	CodeNoPoi     = "NO_REAL_POI"
	CodeCredits   = "NO_CREDITS"
	CodeKey       = "KEY_REJECTED"
	CodeUpstream  = "QIANYU_ERROR"
	CodeUncertain = "SUBMIT_UNCERTAIN"
)

// Error 带错误码。Uncertain 表示请求可能已被受理（提交时连接中断或响应异常），不能直接重提。
type Error struct {
	Code      string
	Message   string
	Uncertain bool
}

func (e *Error) Error() string { return e.Message }

type session struct {
	key       string
	sessionID string
	version   string
	nextID    int
}

func newSession(ctx context.Context, key string) (*session, error) {
	s := &session{key: key}
	result, err := s.rpc(ctx, "initialize", map[string]any{
		"protocolVersion": protocolVersion,
		"capabilities":    map[string]any{},
		"clientInfo":      map[string]any{"name": "lenspin", "version": "1.0"},
	})
	if err != nil {
		return nil, asPreSubmit(err)
	}
	if v, ok := result["protocolVersion"].(string); ok {
		s.version = v
	}
	if _, err := s.post(ctx, map[string]any{"jsonrpc": "2.0", "method": "notifications/initialized"}); err != nil {
		return nil, asPreSubmit(err)
	}
	return s, nil
}

// 握手阶段还没有发出任何计费请求，不算“受理不确定”。
func asPreSubmit(err error) error {
	var e *Error
	if errors.As(err, &e) {
		return &Error{Code: e.Code, Message: e.Message}
	}
	return err
}

// call 执行一次 tools/call，返回工具结果的 JSON 对象。
func (s *session) call(ctx context.Context, tool string, args map[string]any) (map[string]any, error) {
	result, err := s.rpc(ctx, "tools/call", map[string]any{"name": tool, "arguments": args})
	if err != nil {
		return nil, err
	}
	isError, _ := result["isError"].(bool)
	value, _ := result["structuredContent"].(map[string]any)
	text := ""
	if value == nil {
		content, _ := result["content"].([]any)
		for _, c := range content {
			block, _ := c.(map[string]any)
			if block["type"] == "text" {
				text, _ = block["text"].(string)
				break
			}
		}
		_ = json.Unmarshal([]byte(text), &value)
	}
	if isError {
		if value == nil {
			value = map[string]any{"message": text}
		}
		return nil, s.serviceError(value, false)
	}
	if value == nil {
		return nil, &Error{Code: CodeUpstream, Message: "千舆返回的结果不是 JSON 对象", Uncertain: true}
	}
	return value, nil
}

func (s *session) rpc(ctx context.Context, method string, params map[string]any) (map[string]any, error) {
	s.nextID++
	id := s.nextID
	envelope, err := s.post(ctx, map[string]any{"jsonrpc": "2.0", "id": id, "method": method, "params": params})
	if err != nil {
		return nil, err
	}
	if rpcErr, ok := envelope["error"].(map[string]any); ok {
		return nil, s.serviceError(rpcErr, false)
	}
	result, ok := envelope["result"].(map[string]any)
	if got, _ := envelope["id"].(float64); !ok || int(got) != id {
		return nil, &Error{Code: CodeUpstream, Message: "千舆响应与请求不匹配", Uncertain: true}
	}
	return result, nil
}

func (s *session) post(ctx context.Context, payload map[string]any) (map[string]any, error) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, Endpoint, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("key", s.key)
	req.Header.Set("Accept", "application/json, text/event-stream")
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "lenspin/1.0")
	if s.version != "" {
		req.Header.Set("MCP-Protocol-Version", s.version)
	}
	if s.sessionID != "" {
		req.Header.Set("Mcp-Session-Id", s.sessionID)
	}
	res, err := HTTPClient.Do(req)
	if err != nil {
		return nil, &Error{Code: CodeUpstream, Message: "连接千舆失败或超时", Uncertain: true}
	}
	defer res.Body.Close()
	if id := res.Header.Get("Mcp-Session-Id"); id != "" && payload["method"] == "initialize" {
		s.sessionID = id
	}
	_, hasID := payload["id"]
	if !hasID && res.StatusCode/100 == 2 {
		return nil, nil
	}

	var envelope map[string]any
	if strings.HasPrefix(res.Header.Get("Content-Type"), "text/event-stream") && res.StatusCode == http.StatusOK {
		envelope, err = readSSE(res.Body)
	} else {
		var body []byte
		body, err = io.ReadAll(io.LimitReader(res.Body, maxBody))
		if err == nil {
			err = json.Unmarshal(body, &envelope)
		}
	}
	// 网关拒绝（Key 错误等）以 HTTP 200 返回高德通用错误结构，不是 JSON-RPC；这类请求没有受理。
	if err == nil && envelope["jsonrpc"] == nil && envelope["infocode"] != nil {
		return nil, s.serviceError(envelope, false)
	}
	if res.StatusCode != http.StatusOK {
		if inner, ok := envelope["error"].(map[string]any); ok {
			envelope = inner
		}
		if envelope == nil {
			envelope = map[string]any{"message": fmt.Sprintf("千舆返回 HTTP %d", res.StatusCode)}
		}
		return nil, s.serviceError(envelope, res.StatusCode >= 500)
	}
	if err != nil {
		return nil, &Error{Code: CodeUpstream, Message: "千舆返回内容无法解析", Uncertain: true}
	}
	return envelope, nil
}

func readSSE(r io.Reader) (map[string]any, error) {
	scanner := bufio.NewScanner(io.LimitReader(r, maxBody))
	scanner.Buffer(make([]byte, 64<<10), maxBody)
	var data []string
	flush := func() (map[string]any, bool) {
		if len(data) == 0 {
			return nil, false
		}
		var msg map[string]any
		err := json.Unmarshal([]byte(strings.Join(data, "\n")), &msg)
		data = nil
		return msg, err == nil && msg["id"] != nil
	}
	for scanner.Scan() {
		line := strings.TrimRight(scanner.Text(), "\r")
		if line == "" {
			if msg, ok := flush(); ok {
				return msg, nil
			}
		} else if rest, ok := strings.CutPrefix(line, "data:"); ok {
			data = append(data, strings.TrimPrefix(rest, " "))
		}
	}
	if msg, ok := flush(); ok {
		return msg, nil
	}
	return nil, errors.New("事件流结束但没有结果")
}

// serviceError 把上游错误归类，并从文本里抹掉 Key。
func (s *session) serviceError(body map[string]any, uncertain bool) error {
	code := scalar(body["code"])
	if code == "" {
		code = scalar(body["infocode"])
	}
	msg := scalar(body["message"])
	if msg == "" {
		msg = scalar(body["info"])
	}
	if msg == "" {
		msg = "千舆服务请求失败"
	}
	msg = s.redact(msg)
	switch {
	case code == "2001" || strings.Contains(msg, "余额不足") || strings.Contains(msg, "积分不足"):
		return &Error{Code: CodeCredits, Message: "千舆积分不足：" + msg}
	case strings.Contains(msg, "INVALID_USER_KEY") || strings.Contains(msg, "USERKEY_PLAT_NOMATCH") ||
		code == "10001" || code == "10009":
		return &Error{Code: CodeKey, Message: "千舆拒绝了这个 Key（需要高德 Web 服务 Key 且开通千舆）：" + msg}
	}
	if code != "" {
		msg = msg + "（" + s.redact(code) + "）"
	}
	return &Error{Code: CodeUpstream, Message: msg, Uncertain: uncertain || code == "5076"}
}

func (s *session) redact(text string) string {
	if s.key != "" {
		text = strings.ReplaceAll(text, s.key, "***")
	}
	if len(text) > 200 {
		text = strings.ToValidUTF8(text[:200], "")
	}
	return text
}

func scalar(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case float64:
		return fmt.Sprintf("%.0f", t)
	}
	return ""
}

// downloadJSON 读取任务结果里的文件引用。不带任何 Key；只允许 https，本机测试上游时放行回环 http。
func downloadJSON(ctx context.Context, raw string) (map[string]any, error) {
	fail := &Error{Code: CodeUpstream, Message: "千舆结果文件无法读取"}
	u, err := url.Parse(raw)
	if err != nil || u.Host == "" || u.User != nil {
		return nil, fail
	}
	if u.Scheme != "https" && !(u.Scheme == "http" && isLoopback(u.Hostname()) && strings.HasPrefix(Endpoint, "http://")) {
		return nil, fail
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, raw, nil)
	if err != nil {
		return nil, fail
	}
	res, err := HTTPClient.Do(req)
	if err != nil {
		return nil, fail
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fail
	}
	var data map[string]any
	if err := json.NewDecoder(io.LimitReader(res.Body, maxBody)).Decode(&data); err != nil {
		return nil, fail
	}
	return data, nil
}

func isLoopback(host string) bool {
	if host == "localhost" {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func requestID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}
