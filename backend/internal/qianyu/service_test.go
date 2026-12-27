package qianyu

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeQianyu 模仿千舆 MCP：握手、提交任务、查询结果。
type fakeQianyu struct {
	mu       sync.Mutex
	calls    []string
	pending  int  // 前几次查询返回“执行中”
	noCredit bool // 提交时返回积分不足
	asFile   bool // 结果以文件链接返回
	drop     bool // 提交时断开连接
	url      string
}

func (f *fakeQianyu) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/result.json" {
		if r.Header.Get("key") != "" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		fmt.Fprint(w, hourlyResult)
		return
	}
	var msg struct {
		ID     *int   `json:"id"`
		Method string `json:"method"`
		Params struct {
			Name      string         `json:"name"`
			Arguments map[string]any `json:"arguments"`
		} `json:"params"`
	}
	_ = json.NewDecoder(r.Body).Decode(&msg)
	if r.Header.Get("key") != "user-key-123" {
		fmt.Fprint(w, `{"status":"0","info":"INVALID_USER_KEY","infocode":"10001"}`)
		return
	}
	if msg.ID == nil {
		w.WriteHeader(http.StatusAccepted)
		return
	}
	reply := func(result string) {
		w.Header().Set("Content-Type", "text/event-stream")
		fmt.Fprintf(w, "event: message\ndata: {\"jsonrpc\":\"2.0\",\"id\":%d,\"result\":%s}\n\n", *msg.ID, result)
	}
	tool := func(payload string, isError bool) {
		text, _ := json.Marshal(payload)
		reply(fmt.Sprintf(`{"isError":%v,"content":[{"type":"text","text":%s}]}`, isError, text))
	}
	if msg.Method == "initialize" {
		w.Header().Set("Mcp-Session-Id", "s1")
		reply(`{"protocolVersion":"2025-06-18","capabilities":{"tools":{}}}`)
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.calls = append(f.calls, msg.Params.Name)
	if r.Header.Get("Mcp-Session-Id") != "s1" {
		tool(`{"code":"400","message":"缺少会话"}`, true)
		return
	}
	switch msg.Params.Name {
	case "stay_statistics":
		req, _ := msg.Params.Arguments["request"].(map[string]any)
		if req["hourly"] != true || req["startTime"] != req["endTime"] || req["poiId"] == "" {
			tool(`{"code":"400","message":"参数错误"}`, true)
			return
		}
		if f.noCredit {
			tool(`{"code":2001,"message":"Credits 余额不足 user-key-123"}`, true)
			return
		}
		if f.drop {
			panic(http.ErrAbortHandler)
		}
		tool(fmt.Sprintf(`{"taskId":"t-%s","taskType":"STAY_STATISTICS_TASK"}`, req["poiId"]), false)
	case "get_task_result":
		id, _ := msg.Params.Arguments["taskId"].(string)
		if f.pending > 0 {
			f.pending--
			tool(fmt.Sprintf(`{"taskId":%q,"status":1}`, id), false)
			return
		}
		result := hourlyResult
		if f.asFile {
			result = fmt.Sprintf(`{"fileUrl":"%s/result.json?sig=1"}`, f.url)
		}
		tool(fmt.Sprintf(`{"taskId":%q,"status":2,"result":%s}`, id, result), false)
	}
}

const hourlyResult = `{"startTime":"20261219","hours":[{"hour":"2026121909","personCount":400},{"hour":"2026121917","personCount":"900"},{"hour":"2026121918","personCount":null}]}`

func (f *fakeQianyu) count(name string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, c := range f.calls {
		if c == name {
			n++
		}
	}
	return n
}

func setup(t *testing.T, f *fakeQianyu) *Service {
	t.Helper()
	server := httptest.NewServer(f)
	f.url = server.URL
	prevEp, prevPoll, prevWait := Endpoint, PollInterval, WaitBudget
	Endpoint, PollInterval, WaitBudget = server.URL, time.Millisecond, 200*time.Millisecond
	t.Cleanup(func() {
		server.Close()
		Endpoint, PollInterval, WaitBudget = prevEp, prevPoll, prevWait
	})
	return NewService()
}

var day = time.Date(2026, 12, 19, 0, 0, 0, 0, time.UTC)

func points(ids ...string) []Point {
	out := []Point{}
	for _, id := range ids {
		out = append(out, Point{ID: "c-" + id, PoiID: id})
	}
	return out
}

func TestSubmitPollAndCache(t *testing.T) {
	f := &fakeQianyu{pending: 1}
	s := setup(t, f)
	got := s.Query(context.Background(), "user-key-123", day, points("B1", "B2"))
	for _, r := range got {
		if r.Status != StatusReady || len(r.Hours) != 24 || r.Hours[17] == nil || *r.Hours[17] != 900 || r.Hours[18] != nil || r.Hours[0] != nil {
			t.Fatalf("结果不对：%+v", r)
		}
	}
	again := s.Query(context.Background(), "user-key-123", day, points("B1", "B2"))
	if again[0].Status != StatusReady || f.count("stay_statistics") != 2 {
		t.Fatalf("缓存命中不应重新提交：%v", f.calls)
	}
}

func TestPendingTaskIsNotResubmitted(t *testing.T) {
	f := &fakeQianyu{pending: 1000}
	s := setup(t, f)
	WaitBudget = 5 * time.Millisecond
	if got := s.Query(context.Background(), "user-key-123", day, points("B1")); got[0].Status != StatusPending {
		t.Fatalf("应为 pending：%+v", got[0])
	}
	f.mu.Lock()
	f.pending = 0
	f.mu.Unlock()
	got := s.Query(context.Background(), "user-key-123", day, points("B1"))
	if got[0].Status != StatusReady || f.count("stay_statistics") != 1 {
		t.Fatalf("续查应沿用原 taskId：%+v %v", got[0], f.calls)
	}
}

func TestResultAsFileIsDownloadedWithoutKey(t *testing.T) {
	f := &fakeQianyu{asFile: true}
	s := setup(t, f)
	got := s.Query(context.Background(), "user-key-123", day, points("B1"))
	if got[0].Status != StatusReady || *got[0].Hours[9] != 400 {
		t.Fatalf("应读取结果文件：%+v", got[0])
	}
}

func TestNoCreditsStopsSubmittingAndRedactsKey(t *testing.T) {
	f := &fakeQianyu{noCredit: true}
	s := setup(t, f)
	got := s.Query(context.Background(), "user-key-123", day, points("B1", "B2", "B3"))
	for _, r := range got {
		if r.Status != StatusError || r.Code != CodeCredits || r.Hours != nil || strings.Contains(r.Error, "user-key-123") {
			t.Fatalf("积分不足应逐点报错且不含 Key：%+v", r)
		}
	}
	if f.count("stay_statistics") != 1 {
		t.Fatalf("积分不足后不应继续提交：%v", f.calls)
	}
}

func TestBadKeyAndFakePoiIDs(t *testing.T) {
	f := &fakeQianyu{}
	s := setup(t, f)
	got := s.Query(context.Background(), "wrong-key", day, points("B1", "MOCKSZ01", "DEMO1"))
	if got[0].Code != CodeKey || got[1].Code != CodeNoPoi || got[2].Code != CodeNoPoi {
		t.Fatalf("错误码不对：%+v", got)
	}
	if len(f.calls) != 0 {
		t.Fatalf("不应发出任何工具调用：%v", f.calls)
	}
}

func TestUncertainSubmissionIsNotRetried(t *testing.T) {
	f := &fakeQianyu{drop: true}
	s := setup(t, f)
	for i := 0; i < 2; i++ {
		if got := s.Query(context.Background(), "user-key-123", day, points("B1")); got[0].Code != CodeUncertain {
			t.Fatalf("应标记为受理不确定：%+v", got[0])
		}
	}
	if f.count("stay_statistics") != 1 {
		t.Fatalf("受理不确定时不能重提：%v", f.calls)
	}
}

func TestCacheSeparatesKeys(t *testing.T) {
	s := NewService()
	if s.entryFor("a", "B1", "20261219") == s.entryFor("b", "B1", "20261219") {
		t.Fatal("不同 Key 不能共用缓存")
	}
	for id := range s.entries {
		if strings.HasPrefix(id, "a|") || strings.HasPrefix(id, "b|") {
			t.Fatalf("缓存键不能含明文 Key：%s", id)
		}
	}
}

func TestMockIsDeterministic(t *testing.T) {
	p := Point{ID: "a", PoiID: "MOCKSZ06", Name: "山塘街夜市", Typecode: "110200"}
	a, b := MockHours(p), MockHours(p)
	best := 0
	for h := range a {
		if *a[h] != *b[h] {
			t.Fatal("模拟曲线应当确定")
		}
		if *a[h] > *a[best] {
			best = h
		}
	}
	if best < 19 || best > 21 {
		t.Fatalf("夜市高峰应在晚上，实际 %d 时", best)
	}
}

func TestReferenceDateSameWeekdayAndNotAfterT2(t *testing.T) {
	now := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
	for _, shoot := range []string{"2026-12-26", "2027-01-30", "2026-12-24", "2026-12-23", "2026-06-01"} {
		day, _ := time.Parse("2006-01-02", shoot)
		got := ReferenceDate(day, now)
		if got.Weekday() != day.Weekday() || !got.Before(day) || got.After(time.Date(2026, 12, 22, 0, 0, 0, 0, time.UTC)) {
			t.Fatalf("%s 的参考日不对：%s", shoot, got.Format("2006-01-02"))
		}
	}
	if got := ReferenceDate(time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC), now); got.Format("2006-01-02") != "2026-12-19" {
		t.Fatalf("周六应取上一个周六：%s", got)
	}
}
