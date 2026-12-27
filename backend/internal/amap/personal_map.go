package amap

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

// ErrNoLink 表示高德 MCP 有回复，但文本里没有可打开的链接。
var ErrNoLink = errors.New("专属地图没有返回可打开的链接")

var linkRe = regexp.MustCompile(`https?://[^\s"'<>]+|amapuri://[^\s"'<>]+`)

// ExtractLink 从高德 MCP 返回的文本里取出第一个链接，与前端/Node 版本一致。
func ExtractLink(text string) string {
	return linkRe.FindString(text)
}

// mcpPost 发送一次 JSON-RPC 请求。响应可能是纯 JSON，也可能是 SSE（data: 行），两种都兼容。
func mcpPost(ctx context.Context, endpoint string, body any) (map[string]any, error) {
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json, text/event-stream")
	res, err := HTTPClient.Do(req)
	if err != nil {
		return nil, newErr("AMAP_ERROR", "高德 MCP 请求失败："+err.Error())
	}
	defer res.Body.Close()
	data, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	text := strings.TrimSpace(string(data))
	if text == "" {
		return nil, nil
	}
	var out map[string]any
	if err := json.Unmarshal([]byte(text), &out); err == nil {
		return out, nil
	}
	// SSE：取最后一条 data: 行
	var last string
	for _, line := range strings.Split(text, "\n") {
		if strings.HasPrefix(line, "data:") {
			last = strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		}
	}
	if last != "" {
		if err := json.Unmarshal([]byte(last), &out); err == nil {
			return out, nil
		}
	}
	return nil, newErr("AMAP_ERROR", "高德 MCP 返回格式无法解析")
}

// MCPToolText 调用高德 MCP 工具并返回第一段文本内容。
func MCPToolText(ctx context.Context, key, name string, args map[string]any) (string, error) {
	endpoint := Endpoints.MCP + "?key=" + url.QueryEscape(key)
	if _, err := mcpPost(ctx, endpoint, map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "initialize",
		"params": map[string]any{
			"protocolVersion": "2025-03-26",
			"capabilities":    map[string]any{},
			"clientInfo":      map[string]any{"name": "lenspin", "version": "0.2.0"},
		},
	}); err != nil {
		return "", err
	}
	if _, err := mcpPost(ctx, endpoint, map[string]any{"jsonrpc": "2.0", "method": "notifications/initialized"}); err != nil {
		return "", err
	}
	called, err := mcpPost(ctx, endpoint, map[string]any{
		"jsonrpc": "2.0",
		"id":      2,
		"method":  "tools/call",
		"params":  map[string]any{"name": name, "arguments": args},
	})
	if err != nil {
		return "", err
	}
	text := contentText(called)
	if text == "" {
		msg := "高德 MCP 没有返回内容"
		if e, ok := called["error"].(map[string]any); ok {
			if m := asStr(e["message"]); m != "" {
				msg = m
			}
		}
		if c := classifyText(msg); c == CodeQPSLimit || c == CodeQuotaExceeded {
			return "", failureErr(c, "", msg, msg)
		}
		return "", newErr("AMAP_ERROR", msg)
	}
	switch classifyText(text) {
	case CodePlatNoMatch:
		return "", newErr("PLAT_NOMATCH", "这个 Key 不能调用高德专属地图，需要 Web 服务类型的 Key")
	case CodeQPSLimit:
		return "", failureErr(CodeQPSLimit, "", "", text)
	case CodeQuotaExceeded:
		return "", failureErr(CodeQuotaExceeded, "", "", text)
	}
	if strings.Contains(text, "调用失败") {
		return "", newErr("AMAP_ERROR", text)
	}
	return strings.TrimSpace(text), nil
}

func contentText(body map[string]any) string {
	result, _ := body["result"].(map[string]any)
	content, _ := result["content"].([]any)
	if len(content) == 0 {
		return ""
	}
	first, _ := content[0].(map[string]any)
	return asStr(first["text"])
}

// PersonalMap 生成高德专属地图链接。
func PersonalMap(ctx context.Context, key, orgName string, lineList []any) (string, string, error) {
	text, err := MCPToolText(ctx, key, "maps_schema_personal_map", map[string]any{
		"orgName":  orgName,
		"lineList": lineList,
	})
	if err != nil {
		return "", "", err
	}
	link := ExtractLink(text)
	if link == "" {
		return "", text, ErrNoLink
	}
	return link, text, nil
}
