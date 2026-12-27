// Package webhook 由服务端转发 Webhook 推送，避免浏览器直连时的 CORS 与 Key 暴露问题。
// 默认拒绝推送到 localhost / 内网 / 链路本地地址（防 SSRF），需要本机联调时设置 ALLOW_LOCAL_WEBHOOK=1。
package webhook

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"lenspin-backend/internal/respond"
)

const maxBody = 1 << 20

// lookupIP 可在测试中替换。
var lookupIP = net.LookupIP

// Client 推送超时与禁止跟随重定向（重定向可能指向内网）。
var Client = &http.Client{
	Timeout: 10 * time.Second,
	CheckRedirect: func(req *http.Request, via []*http.Request) error {
		return http.ErrUseLastResponse
	},
}

// ValidateURL 校验 Webhook 地址：只允许 http/https，并解析域名检查是否落在内网。
func ValidateURL(raw string, allowLocal bool) (*url.URL, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, errors.New("缺少 Webhook 地址")
	}
	u, err := url.Parse(raw)
	if err != nil {
		return nil, errors.New("Webhook 地址格式不对")
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return nil, errors.New("Webhook 只支持 http 或 https 地址")
	}
	if u.User != nil {
		return nil, errors.New("Webhook 地址不能带用户信息")
	}
	host := u.Hostname()
	if host == "" {
		return nil, errors.New("Webhook 地址缺少主机名")
	}
	if allowLocal {
		return u, nil
	}
	if strings.EqualFold(host, "localhost") || strings.HasSuffix(strings.ToLower(host), ".localhost") {
		return nil, errors.New("目标地址是本机地址，已拒绝（本机联调请设置 ALLOW_LOCAL_WEBHOOK=1）")
	}
	ips := []net.IP{}
	if ip := net.ParseIP(host); ip != nil {
		ips = append(ips, ip)
	} else {
		resolved, err := lookupIP(host)
		if err != nil || len(resolved) == 0 {
			return nil, errors.New("Webhook 域名无法解析")
		}
		ips = resolved
	}
	for _, ip := range ips {
		if isPrivate(ip) {
			return nil, errors.New("目标地址是内网或本机地址，已拒绝")
		}
	}
	return u, nil
}

func isPrivate(ip net.IP) bool {
	return ip.IsLoopback() || ip.IsPrivate() || ip.IsUnspecified() ||
		ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast()
}

// Handler 处理 POST /api/webhook/push，body: {url, payload}。
func Handler(allowLocal bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			respond.Error(w, http.StatusMethodNotAllowed, "METHOD", "只支持 POST")
			return
		}
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxBody))
		if err != nil {
			respond.Error(w, http.StatusRequestEntityTooLarge, "TOO_LARGE", "请求体超过 1MB")
			return
		}
		var body struct {
			URL     string          `json:"url"`
			Payload json.RawMessage `json:"payload"`
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			respond.Error(w, http.StatusBadRequest, "BAD_JSON", "请求体不是合法 JSON")
			return
		}
		target, err := ValidateURL(body.URL, allowLocal)
		if err != nil {
			respond.Error(w, http.StatusBadRequest, "BAD_URL", err.Error())
			return
		}
		payload := body.Payload
		if len(payload) == 0 {
			payload = json.RawMessage("{}")
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, target.String(), bytes.NewReader(payload))
		if err != nil {
			respond.Error(w, http.StatusBadRequest, "BAD_URL", "Webhook 请求无法创建")
			return
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("User-Agent", "lenspin-backend/0.1")
		res, err := Client.Do(req)
		if err != nil {
			respond.Error(w, http.StatusBadGateway, "PUSH_FAILED", fmt.Sprintf("推送失败：%v", err))
			return
		}
		defer res.Body.Close()
		preview, _ := io.ReadAll(io.LimitReader(res.Body, 300))
		ok := res.StatusCode >= 200 && res.StatusCode < 300
		respond.JSON(w, http.StatusOK, map[string]any{
			"ok":          ok,
			"status":      res.StatusCode,
			"bodyPreview": string(preview),
		})
	}
}
