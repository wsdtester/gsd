package amap

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"lenspin-backend/internal/respond"
)

// 图片代理只允许这些高德/阿里图床域名（含子域名），防止被当成任意 URL 的 SSRF 中转。
var imageHostSuffixes = []string{"amap.com", "autonavi.com", "alicdn.com"}

const maxImageBytes = 10 << 20

// CheckImageURL 校验图片地址：仅 https、默认端口、域名在白名单内。
func CheckImageURL(u *url.URL) error {
	if u == nil || u.Scheme != "https" {
		return errors.New("只允许 https 图片地址")
	}
	if u.User != nil {
		return errors.New("图片地址不能带用户信息")
	}
	if p := u.Port(); p != "" && p != "443" {
		return errors.New("图片地址端口不被允许")
	}
	host := strings.ToLower(u.Hostname())
	for _, suffix := range imageHostSuffixes {
		if host == suffix || strings.HasSuffix(host, "."+suffix) {
			return nil
		}
	}
	return fmt.Errorf("图片域名不在白名单内：%s", host)
}

// ImageProxy 代理 POI 照片。只回 image/* 且不超过 10MB 的内容。
func ImageProxy(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	raw := r.URL.Query().Get("url")
	u, err := url.Parse(raw)
	if raw == "" || err != nil {
		respond.Error(w, http.StatusBadRequest, "", "缺少有效的 url 参数")
		return
	}
	if err := CheckImageURL(u); err != nil {
		respond.Error(w, http.StatusBadRequest, "", err.Error())
		return
	}
	client := &http.Client{
		Timeout: 12 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return errors.New("重定向次数过多")
			}
			return CheckImageURL(req.URL)
		},
	}
	req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, u.String(), nil)
	if err != nil {
		respond.Error(w, http.StatusBadRequest, "", "图片地址无效")
		return
	}
	req.Header.Set("Accept", "image/*")
	res, err := client.Do(req)
	if err != nil {
		respond.Error(w, http.StatusBadGateway, "", "图片下载失败："+err.Error())
		return
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode > 299 {
		respond.Error(w, http.StatusBadGateway, "", fmt.Sprintf("图片源返回 %d", res.StatusCode))
		return
	}
	ctype := res.Header.Get("Content-Type")
	if !strings.HasPrefix(strings.ToLower(ctype), "image/") {
		respond.Error(w, http.StatusBadGateway, "", "上游不是图片内容")
		return
	}
	body, err := io.ReadAll(io.LimitReader(res.Body, maxImageBytes+1))
	if err != nil {
		respond.Error(w, http.StatusBadGateway, "", "图片读取失败")
		return
	}
	if len(body) > maxImageBytes {
		respond.Error(w, http.StatusRequestEntityTooLarge, "", "图片超过 10MB")
		return
	}
	w.Header().Set("Content-Type", ctype)
	w.Header().Set("Cache-Control", "public, max-age=86400")
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		w.Write(body)
	}
}

var (
	lngLatRe = regexp.MustCompile(`^-?\d{1,3}(\.\d+)?,-?\d{1,2}(\.\d+)?$`)
	sizeRe   = regexp.MustCompile(`^\d{2,4}\*\d{2,4}$`)
	markerRe = regexp.MustCompile(`^[0-9A-Za-z.,:;|\-_*]{1,500}$`)
)

// StaticMap 代理高德静态图（v3/staticmap）。需要 Web 服务 Key。
func StaticMap(keyOf func(*http.Request) string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		key := keyOf(r)
		if key == "" {
			respond.Error(w, http.StatusConflict, "", "没有配置高德 Web 服务 Key")
			return
		}
		q := r.URL.Query()
		location := q.Get("location")
		if !lngLatRe.MatchString(location) {
			respond.Error(w, http.StatusBadRequest, "", "location 需要是 lng,lat")
			return
		}
		zoom := q.Get("zoom")
		if zoom == "" {
			zoom = "15"
		}
		if z, err := strconv.Atoi(zoom); err != nil || z < 3 || z > 18 {
			respond.Error(w, http.StatusBadRequest, "", "zoom 超出范围")
			return
		}
		size := q.Get("size")
		if size == "" {
			size = "600*400"
		}
		if !sizeRe.MatchString(size) {
			respond.Error(w, http.StatusBadRequest, "", "size 格式应为 宽*高")
			return
		}
		scale := q.Get("scale")
		if scale != "2" {
			scale = "1"
		}
		params := url.Values{}
		params.Set("key", key)
		params.Set("location", location)
		params.Set("zoom", zoom)
		params.Set("size", size)
		params.Set("scale", scale)
		if markers := q.Get("markers"); markers != "" {
			if !markerRe.MatchString(markers) {
				respond.Error(w, http.StatusBadRequest, "", "markers 含有不允许的字符")
				return
			}
			params.Set("markers", markers)
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, Endpoints.StaticMap+"?"+params.Encode(), nil)
		if err != nil {
			respond.Error(w, http.StatusBadRequest, "", "静态图请求无效")
			return
		}
		res, err := HTTPClient.Do(req)
		if err != nil {
			respond.Error(w, http.StatusBadGateway, "", "静态图请求失败")
			return
		}
		defer res.Body.Close()
		ctype := res.Header.Get("Content-Type")
		if res.StatusCode != http.StatusOK || !strings.HasPrefix(strings.ToLower(ctype), "image/") {
			body, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
			respond.Error(w, http.StatusBadGateway, "", staticMapUpstreamError(body))
			return
		}
		body, err := io.ReadAll(io.LimitReader(res.Body, maxImageBytes+1))
		if err != nil || len(body) > maxImageBytes {
			respond.Error(w, http.StatusBadGateway, "", "静态图过大或读取失败")
			return
		}
		w.Header().Set("Content-Type", ctype)
		w.Header().Set("Cache-Control", "public, max-age=3600")
		w.Write(body)
	}
}

// staticMapUpstreamError 只保留高德返回的 info，不回显整段响应：高德错误体里会带回 key 等字段，
// 不能原样发给浏览器。
func staticMapUpstreamError(body []byte) string {
	var m map[string]any
	if json.Unmarshal(body, &m) == nil {
		if info := asStr(m["info"]); info != "" {
			return "静态图没有返回图片：" + info
		}
	}
	return "静态图没有返回图片"
}
