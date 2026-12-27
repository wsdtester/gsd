package webhook

import (
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestValidateURLRejectsLocalAndPrivateByDefault(t *testing.T) {
	bad := []string{
		"ftp://example.com/hook",
		"file:///etc/passwd",
		"http://localhost:8080/hook",
		"http://127.0.0.1:9000/hook",
		"http://10.0.0.5/hook",
		"http://192.168.1.10/hook",
		"http://169.254.169.254/latest",
		"https://user:pass@example.com/hook",
		"",
	}
	for _, raw := range bad {
		if _, err := ValidateURL(raw, false); err == nil {
			t.Fatalf("%q 应被拒绝", raw)
		}
	}
}

func TestValidateURLAllowsPublicHostWhenNotLocal(t *testing.T) {
	// 公网 IP 字面量不需要 DNS，可直接验证放行
	if _, err := ValidateURL("https://8.8.8.8/hook", false); err != nil {
		t.Fatalf("公网地址应放行：%v", err)
	}
}

func TestValidateURLAllowLocalSwitch(t *testing.T) {
	if _, err := ValidateURL("http://127.0.0.1:9000/hook", true); err != nil {
		t.Fatalf("ALLOW_LOCAL_WEBHOOK=1 时应放行本机：%v", err)
	}
}

func TestValidateURLDomainResolvingToPrivateIsRejected(t *testing.T) {
	prev := lookupIP
	lookupIP = func(host string) ([]net.IP, error) { return []net.IP{net.ParseIP("10.1.2.3")}, nil }
	defer func() { lookupIP = prev }()
	if _, err := ValidateURL("https://internal.example.com/hook", false); err == nil {
		t.Fatal("解析到内网地址的域名应被拒绝")
	}
}

func TestHandlerForwardsPayloadWhenLocalAllowed(t *testing.T) {
	var got map[string]any
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewDecoder(r.Body).Decode(&got)
		w.WriteHeader(http.StatusAccepted)
		w.Write([]byte("received"))
	}))
	defer target.Close()

	h := Handler(true)
	body := `{"url":"` + target.URL + `/hook","payload":{"scenes":3}}`
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodPost, "/api/webhook/push", strings.NewReader(body)))

	if rec.Code != http.StatusOK {
		t.Fatalf("代理响应应 200，实际 %d：%s", rec.Code, rec.Body.String())
	}
	var res struct {
		OK          bool   `json:"ok"`
		Status      int    `json:"status"`
		BodyPreview string `json:"bodyPreview"`
	}
	_ = json.Unmarshal(rec.Body.Bytes(), &res)
	if !res.OK || res.Status != 202 || res.BodyPreview != "received" {
		t.Fatalf("返回不对：%+v", res)
	}
	if got["scenes"] != float64(3) {
		t.Fatalf("payload 没有原样转发：%v", got)
	}
}

func TestHandlerBlocksLocalByDefault(t *testing.T) {
	h := Handler(false)
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodPost, "/api/webhook/push", strings.NewReader(`{"url":"http://127.0.0.1:1/x","payload":{}}`)))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("默认应拒绝本机，实际 %d", rec.Code)
	}
}

func TestHandlerRejectsBadJSONAndGET(t *testing.T) {
	h := Handler(false)
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodPost, "/api/webhook/push", strings.NewReader("not json")))
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("非法 JSON 应 400，实际 %d", rec.Code)
	}
	rec = httptest.NewRecorder()
	h(rec, httptest.NewRequest(http.MethodGet, "/api/webhook/push", nil))
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("GET 应 405，实际 %d", rec.Code)
	}
}
