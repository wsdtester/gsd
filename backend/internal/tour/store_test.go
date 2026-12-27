package tour

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestStoreSaveAndRenderEscapesXSS(t *testing.T) {
	store := NewStore()
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/tour", store.CreateHandler)
	mux.HandleFunc("GET /api/tour/{id}", store.JSONHandler)
	mux.HandleFunc("GET /t/{id}", store.PageHandler)

	body := map[string]any{
		"title":           "平江路的灯笺<script>alert(1)</script>",
		"city":            "苏州",
		"totalKm":         2.4,
		"totalWalkMins":   32,
		"overallGrade":    "A",
		"overallScore":    78,
		"foodCount":       4,
		"stayCount":       2,
		"personalMapLink": "https://surl.amap.com/demo",
		"stops": []map[string]any{
			{
				"sceneNo":       1,
				"name":          "平江路",
				"beat":          "阿禾捡到灯笺",
				"capacityGrade": "A+",
				"capacityScore": 90,
				"navUrl":        "https://uri.amap.com/navigation?to=120.63,31.31",
				"imageUrl":      "javascript:alert(2)",
			},
		},
	}
	raw, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, "/api/tour", bytes.NewReader(raw))
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("POST /api/tour 应 200，实际 %d: %s", rec.Code, rec.Body.String())
	}
	var out map[string]any
	_ = json.Unmarshal(rec.Body.Bytes(), &out)
	path, _ := out["path"].(string)
	if !strings.HasPrefix(path, "/t/") {
		t.Fatalf("应返回 /t/{id} 路径，得到 %v", out)
	}

	pageReq := httptest.NewRequest(http.MethodGet, path, nil)
	pageRec := httptest.NewRecorder()
	mux.ServeHTTP(pageRec, pageReq)
	if pageRec.Code != http.StatusOK {
		t.Fatalf("GET %s 应 200，实际 %d", path, pageRec.Code)
	}
	html := pageRec.Body.String()
	if strings.Contains(html, "<script>alert(1)</script>") {
		t.Fatal("标题中的 script 标签必须被转义")
	}
	if strings.Contains(html, "javascript:alert(2)") {
		t.Fatal("非法 imageUrl 协议必须被过滤")
	}
	if !strings.Contains(html, "https://surl.amap.com/demo") || !strings.Contains(html, "平江路") {
		t.Fatalf("巡礼页缺少核心内容：%s", html)
	}
}

func TestStoreRejectsEmptyStops(t *testing.T) {
	store := NewStore()
	req := httptest.NewRequest(http.MethodPost, "/api/tour", strings.NewReader(`{"title":"空剧","stops":[]}`))
	rec := httptest.NewRecorder()
	store.CreateHandler(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("无取景地应 400，实际 %d", rec.Code)
	}
}
