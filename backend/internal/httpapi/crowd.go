package httpapi

import (
	"encoding/json"
	"io"
	"net/http"
	"time"

	"lenspin-backend/internal/qianyu"
	"lenspin-backend/internal/respond"
)

const maxCrowdPoints = 20

// crowd 返回各候选点的逐小时驻留人数。请求头带 Web 服务 Key 时查千舆（消耗积分），否则返回模拟曲线。
func (s *server) crowd(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Date   string         `json:"date"` // 拍摄日期 yyyy-mm-dd
		Points []qianyu.Point `json:"points"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(&body); err != nil {
		respond.Error(w, http.StatusBadRequest, "", "请求体不是合法 JSON")
		return
	}
	shoot, err := time.Parse("2006-01-02", body.Date)
	if err != nil {
		respond.Error(w, http.StatusBadRequest, "", "需要 yyyy-mm-dd 格式的 date")
		return
	}
	if len(body.Points) == 0 || len(body.Points) > maxCrowdPoints {
		respond.Error(w, http.StatusBadRequest, "", "points 需要 1–20 个")
		return
	}
	date := qianyu.ReferenceDate(shoot, time.Now())
	out := map[string]any{"ok": true, "dataDate": date.Format("2006-01-02")}
	if key := s.webKeyFrom(r); key != "" {
		out["simulated"], out["source"] = false, "qianyu"
		out["note"] = "千舆历史驻留人数（与拍摄日同星期几），不是拍摄当天的预测"
		out["points"] = s.qianyu.Query(r.Context(), key, date, body.Points)
	} else {
		out["simulated"], out["source"] = true, "mock"
		out["note"] = "模拟数据：按地点类型生成，未调用千舆"
		out["points"] = qianyu.Mock(body.Points)
	}
	respond.JSON(w, http.StatusOK, out)
}
