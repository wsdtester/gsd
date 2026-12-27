package qianyu

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Point 是一个要查客流的候选地点。
type Point struct {
	ID       string `json:"id"`
	PoiID    string `json:"poiId"`
	Name     string `json:"name"`
	Typecode string `json:"typecode"`
	Indoor   bool   `json:"indoor"`
}

// 单点状态。
const (
	StatusReady   = "ready"
	StatusPending = "pending"
	StatusError   = "error"
)

// PointResult 的 Hours 固定 24 项（0–23 时的驻留人数），上游没返回的小时为 null。
type PointResult struct {
	ID     string `json:"id"`
	PoiID  string `json:"poiId"`
	Status string `json:"status"`
	Hours  []*int `json:"hours,omitempty"`
	Code   string `json:"code,omitempty"`
	Error  string `json:"error,omitempty"`
}

var (
	// PollInterval 与 WaitBudget 控制单次请求里轮询多久；没跑完的任务保留 taskId，下次只查不重提。
	PollInterval = 2 * time.Second
	WaitBudget   = 20 * time.Second
	// SubmitBudget 超过后剩下的点不再提交（留到下次查询），避免超过服务器的写超时。
	SubmitBudget = 40 * time.Second

	failedTTL    = 10 * time.Minute
	uncertainTTL = 30 * time.Minute
)

const maxEntries = 2000

type entry struct {
	mu       sync.Mutex // 同一个点同时只能有一个提交或查询
	taskID   string
	taskType string
	hours    []*int
	failure  *Error
	until    time.Time // failure 的有效期
	used     time.Time
}

// Service 按 Key 的哈希缓存任务与结果，不保存 Key 本身。缓存只在内存里。
type Service struct {
	mu      sync.Mutex
	entries map[string]*entry
}

func NewService() *Service { return &Service{entries: map[string]*entry{}} }

func (s *Service) entryFor(key, poiID, date string) *entry {
	sum := sha256.Sum256([]byte(key))
	id := hex.EncodeToString(sum[:]) + "|" + poiID + "|" + date
	s.mu.Lock()
	defer s.mu.Unlock()
	e := s.entries[id]
	if e == nil {
		if len(s.entries) >= maxEntries {
			oldest, at := "", time.Now()
			for k, v := range s.entries {
				if v.used.Before(at) {
					oldest, at = k, v.used
				}
			}
			delete(s.entries, oldest)
		}
		e = &entry{}
		s.entries[id] = e
	}
	e.used = time.Now()
	return e
}

// IsRealPoi 判断能否送到真实接口：示例与模拟数据的假 ID 不行。
func IsRealPoi(id string) bool {
	return id != "" && id != "—" && !strings.HasPrefix(id, "DEMO") && !strings.HasPrefix(id, "MOCK")
}

// Query 查询各点在 date 这一天的逐小时驻留人数。已经有 taskId 的点只查询原任务，不重复提交。
func (s *Service) Query(ctx context.Context, key string, date time.Time, points []Point) []PointResult {
	day := date.Format("20060102")
	out := make([]PointResult, len(points))
	var (
		sess    *session
		blocked *Error // 积分不足、Key 无效、连不上这类错误对所有点都成立，不再逐个提交
		open    []int
		started = time.Now()
	)
	connect := func() *Error {
		if sess != nil || blocked != nil {
			return blocked
		}
		var err error
		if sess, err = newSession(ctx, key); err != nil {
			blocked = toError(err)
		}
		return blocked
	}

	for i, p := range points {
		out[i] = PointResult{ID: p.ID, PoiID: p.PoiID}
		if !IsRealPoi(p.PoiID) {
			out[i].fail(&Error{Code: CodeNoPoi, Message: "这个地点没有真实的高德 POI ID，查不了客流"})
			continue
		}
		e := s.entryFor(key, p.PoiID, day)
		e.mu.Lock()
		switch {
		case e.hours != nil:
			out[i].ready(e.hours)
		case e.failure != nil && time.Now().Before(e.until):
			out[i].fail(e.failure)
		case e.taskID != "":
			open = append(open, i)
		default:
			e.failure = nil
			if time.Since(started) > SubmitBudget {
				out[i].pending("这次来不及提交，请再点一次查询")
				break
			}
			if err := connect(); err != nil {
				out[i].fail(err)
				break
			}
			// 浏览器中途断开也要拿到 taskId，否则下次会重复提交、重复扣积分。
			if err := submit(context.WithoutCancel(ctx), sess, e, p.PoiID, day); err != nil {
				out[i].fail(err)
				if err.Code == CodeCredits || err.Code == CodeKey {
					blocked = err
				}
			} else if e.hours != nil {
				out[i].ready(e.hours)
			} else {
				open = append(open, i)
			}
		}
		e.mu.Unlock()
	}

	deadline := time.Now().Add(WaitBudget)
	for len(open) > 0 {
		if sess == nil {
			if err := connect(); err != nil {
				for _, i := range open {
					out[i].pending(err.Message)
				}
				return out
			}
		}
		next := open[:0]
		for _, i := range open {
			e := s.entryFor(key, points[i].PoiID, day)
			e.mu.Lock()
			if e.hours == nil && e.failure == nil {
				if err := poll(ctx, sess, e, day); err != nil {
					out[i].Error = err.Message
				} else {
					out[i].Error = ""
				}
			}
			switch {
			case e.hours != nil:
				out[i].ready(e.hours)
			case e.failure != nil:
				out[i].fail(e.failure)
			default:
				out[i].Status = StatusPending
				next = append(next, i)
			}
			e.mu.Unlock()
		}
		open = next
		if len(open) == 0 || !time.Now().Add(PollInterval).Before(deadline) {
			break
		}
		select {
		case <-ctx.Done():
			return out
		case <-time.After(PollInterval):
		}
	}
	return out
}

func (r *PointResult) ready(hours []*int) {
	r.Status, r.Hours, r.Code, r.Error = StatusReady, hours, "", ""
}

func (r *PointResult) pending(msg string) {
	r.Status, r.Error = StatusPending, msg
}

func (r *PointResult) fail(err *Error) {
	r.Status, r.Code, r.Error = StatusError, err.Code, err.Message
}

func toError(err error) *Error {
	var e *Error
	if errors.As(err, &e) {
		return e
	}
	return &Error{Code: CodeUpstream, Message: "千舆请求失败"}
}

// submit 发起一次计费任务。调用方持有 e.mu。
func submit(ctx context.Context, sess *session, e *entry, poiID, day string) *Error {
	data, err := sess.call(ctx, "stay_statistics", map[string]any{
		"request": map[string]any{
			"poiId": poiID, "startTime": day, "endTime": day,
			"hourly": true, "includeProfile": false,
		},
		"requestId": requestID(),
	})
	if err == nil {
		if id, _ := data["taskId"].(string); id != "" {
			e.taskID = id
			e.taskType, _ = data["taskType"].(string)
			if e.taskType == "" {
				e.taskType = "STAY_STATISTICS_TASK"
			}
			return nil
		}
		if hours, ok := parseHours(data, day); ok {
			e.hours = hours
			return nil
		}
		err = &Error{Code: CodeUpstream, Message: "提交响应里没有 taskId", Uncertain: true}
	}
	failure := toError(err)
	if failure.Uncertain {
		// 可能已经受理并计费，一段时间内不再自动提交。
		failure = &Error{Code: CodeUncertain, Message: "提交结果不确定（" + failure.Message + "），为避免重复扣积分暂不重提"}
		e.failure, e.until = failure, time.Now().Add(uncertainTTL)
	}
	return failure
}

// poll 查询一次原任务。查询本身失败时保留 taskId，下次继续查。调用方持有 e.mu。
func poll(ctx context.Context, sess *session, e *entry, day string) *Error {
	data, err := sess.call(ctx, "get_task_result", map[string]any{"taskId": e.taskID, "taskType": e.taskType})
	if err != nil {
		return toError(err)
	}
	status, ok := data["status"].(float64)
	if !ok {
		return &Error{Code: CodeUpstream, Message: "任务查询响应没有状态"}
	}
	fail := func(msg string) {
		e.failure, e.until = &Error{Code: CodeUpstream, Message: sess.redact(msg)}, time.Now().Add(failedTTL)
		e.taskID, e.taskType = "", ""
	}
	switch int(status) {
	case 3, 4:
		msg := scalar(data["errorMessage"])
		if msg == "" {
			msg = "千舆任务执行失败或已取消"
		}
		fail(msg)
	case 2:
		result := unwrap(data["result"])
		if _, ok := result["hours"]; !ok {
			if link := findURL(data["result"], ""); link != "" {
				file, err := downloadJSON(ctx, link)
				if err != nil {
					return toError(err)
				}
				result = unwrap(file)
			}
		}
		hours, ok := parseHours(result, day)
		if !ok {
			// 任务已完成但没有可用的小时数据（多为样本不足被隐私规则屏蔽），不再重提。
			e.failure = &Error{Code: CodeUpstream, Message: "千舆没有返回这个点的逐小时人数"}
			e.until = time.Now().Add(24 * time.Hour)
			return nil
		}
		e.hours = hours
	}
	return nil
}

func unwrap(v any) map[string]any {
	m, _ := v.(map[string]any)
	if inner, ok := m["result"].(map[string]any); ok {
		return inner
	}
	return m
}

func findURL(v any, key string) string {
	switch t := v.(type) {
	case map[string]any:
		for k, item := range t {
			if u := findURL(item, strings.ToLower(k)); u != "" {
				return u
			}
		}
	case []any:
		for _, item := range t {
			if u := findURL(item, key); u != "" {
				return u
			}
		}
	case string:
		if !strings.HasPrefix(t, "https://") && !strings.HasPrefix(t, "http://") {
			return ""
		}
		path, _, _ := strings.Cut(t, "?")
		if strings.HasSuffix(strings.ToLower(path), ".json") || strings.Contains(key, "fileurl") ||
			strings.Contains(key, "downloadurl") || strings.Contains(key, "ossurl") {
			return t
		}
	}
	return ""
}

// parseHours 把 [{hour:"yyyyMMddHH", personCount}] 转成 24 项数组。没有任何一个可用小时时返回 false。
func parseHours(result map[string]any, day string) ([]*int, bool) {
	rows, _ := result["hours"].([]any)
	hours := make([]*int, 24)
	found := false
	for _, row := range rows {
		m, _ := row.(map[string]any)
		stamp := scalar(m["hour"])
		if len(stamp) != 10 || !strings.HasPrefix(stamp, day) {
			continue
		}
		h, err := strconv.Atoi(stamp[8:])
		if err != nil || h < 0 || h > 23 {
			continue
		}
		n, err := strconv.Atoi(scalar(m["personCount"]))
		if err != nil || n < 0 {
			continue
		}
		hours[h], found = &n, true
	}
	return hours, found
}
