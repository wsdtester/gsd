// Package respond 统一 JSON 响应格式：成功 {ok:true,...}，失败 {ok:false,error,code?}。
package respond

import (
	"encoding/json"
	"net/http"
)

func JSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// Error 输出 {ok:false, error, code}。code 可为空。
func Error(w http.ResponseWriter, status int, code, msg string) {
	body := map[string]any{"ok": false, "error": msg}
	if code != "" {
		body["code"] = code
	}
	JSON(w, status, body)
}
