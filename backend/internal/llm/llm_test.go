package llm

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestParseScriptJSONExtractsFencedArrayAndNormalizes(t *testing.T) {
	content := "好的，结果如下：\n```json\n[" +
		`{"title":"平江路晨光","location":"平江路","slot":"dawn","storyTime":"6:30","indoor":false,"note":"阿禾沿河走","searchKeywords":["古巷","老街"],"moodTags":["潮湿"]},` +
		`{"location":"茶馆","slot":"weird","storyTime":"","indoor":true,"transition":"cut","searchKeywords":[1,"",2,3,4,5]},` +
		`{"title":"","location":"","place":"","slot":"night"}` +
		"]\n```"
	scenes, err := ParseScriptJSON(content)
	if err != nil {
		t.Fatalf("解析失败：%v", err)
	}
	if len(scenes) != 2 {
		t.Fatalf("空地点的场次应被过滤，得到 %d 场", len(scenes))
	}
	first := scenes[0]
	if first.Location != "平江路" || first.Slot != "dawn" || first.StoryTime != "06:30" {
		t.Fatalf("第一场字段不对：%+v", first)
	}
	if len(first.SearchKeywords) != 2 || first.MoodTags[0] != "潮湿" {
		t.Fatalf("关键词/氛围词不对：%+v", first)
	}
	second := scenes[1]
	if second.Slot != "wide" {
		t.Fatalf("非法 slot 应按关键词回落（默认 wide），得到 %q", second.Slot)
	}
	if second.Transition != "cut" || !second.IndoorHint {
		t.Fatalf("transition/indoor 解析不对：%+v", second)
	}
	if len(second.SearchKeywords) != 4 {
		t.Fatalf("searchKeywords 应最多 4 个非空项，得到 %v", second.SearchKeywords)
	}
}

func TestParseScriptJSONRejectsNonArray(t *testing.T) {
	if _, err := ParseScriptJSON(`{"not":"array"}`); err == nil {
		t.Fatal("对象不是场次数组，应报错")
	}
}

func TestParseScriptJSONCapsAtEight(t *testing.T) {
	items := []string{}
	for i := 0; i < 12; i++ {
		items = append(items, `{"location":"地点`+string(rune('A'+i))+`"}`)
	}
	scenes, err := ParseScriptJSON("[" + strings.Join(items, ",") + "]")
	if err != nil {
		t.Fatal(err)
	}
	if len(scenes) != 8 {
		t.Fatalf("最多 8 场，得到 %d", len(scenes))
	}
}

func TestParseDirectorKeepsFactsAndDropsBrokenShot(t *testing.T) {
	compiled := Compiled{
		Place: "平江路",
		Parts: map[string]Part{
			"establishing": {MarkNames: []string{"平江桥"}, Light: "低角度逆光"},
			"facing":       {MarkNames: []string{"河埠头"}, Light: "低角度右侧光"},
			"reverse":      {MarkNames: []string{"白墙"}, Light: "低角度来光"},
		},
	}
	// establishing 保留了地名、地标、逆光；facing 丢了河埠头；reverse 丢了平江路；同时校验英文扩写过滤汉字
	content := `{"establishing":"平江路远景，平江桥横跨河面，逆光勾勒轮廓","facing":"阿禾站在岸边，背景是白墙","reverse":"对面的人回应，白墙前的光线","establishingEn":"wide shot at Pingjiang Road, backlit bridge","facingEn":"contains 中文 should be dropped"}`
	out, err := ParseDirectorJSON(content, compiled)
	if err != nil {
		t.Fatalf("应当保留可用镜头：%v", err)
	}
	if _, ok := out["establishing"]; !ok {
		t.Fatal("establishing 事实齐全，应保留")
	}
	if out["establishingEn"] != "wide shot at Pingjiang Road, backlit bridge" {
		t.Fatalf("纯英文 establishingEn 应保留，得到 %v", out["establishingEn"])
	}
	if _, ok := out["facingEn"]; ok {
		t.Fatal("含汉字的 facingEn 应被过滤")
	}
	if _, ok := out["facing"]; ok {
		t.Fatal("facing 丢了河埠头，应被丢弃")
	}
	dropped, _ := out["dropped"].([]string)
	if len(dropped) != 2 {
		t.Fatalf("应丢弃 facing 与 reverse，得到 %v", out["dropped"])
	}
}

func TestParseDirectorAllDroppedIsError(t *testing.T) {
	compiled := Compiled{Place: "平江路", Parts: map[string]Part{"facing": {MarkNames: []string{"河埠头"}}}}
	_, err := ParseDirectorJSON(`{"facing":"阿禾走过来，没有任何地名"}`, compiled)
	if err == nil || !strings.Contains(err.Error(), "全部丢弃") {
		t.Fatalf("全部丢弃应返回错误，实际：%v", err)
	}
}

func TestMustKeepIncludesLightKeyword(t *testing.T) {
	compiled := Compiled{Place: "平江路", Parts: map[string]Part{"facing": {MarkNames: []string{"河埠头", "河埠头"}, Light: "黄昏逆光"}}}
	keep := MustKeep(compiled, "facing")
	want := map[string]bool{"平江路": true, "河埠头": true, "逆光": true}
	if len(keep) != len(want) {
		t.Fatalf("保留项应去重后为 %v", want)
	}
	for _, k := range keep {
		if !want[k] {
			t.Fatalf("多出保留项 %q", k)
		}
	}
}

func TestClientChatUsesBearerAndReturnsContent(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test-key" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body["model"] != "deepseek-chat" {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"choices":[{"message":{"content":"[{\"location\":\"外滩\"}]"}}]}`))
	}))
	defer srv.Close()

	c := NewClient(srv.URL, "test-key", "deepseek-chat")
	content, err := c.Chat(context.Background(), []Message{{Role: "user", Content: "hi"}}, 0.1)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(content, "外滩") {
		t.Fatalf("没有取到 choices[0].message.content：%s", content)
	}
}

func TestClientWithoutKeyIsNotConfigured(t *testing.T) {
	c := NewClient("https://api.deepseek.com/v1", "", "deepseek-chat")
	if _, err := c.Chat(context.Background(), nil, 0); err != ErrNotConfigured {
		t.Fatalf("没有 Key 应返回 ErrNotConfigured，得到 %v", err)
	}
}
