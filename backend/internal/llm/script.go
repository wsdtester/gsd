package llm

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"
)

// Scene 与前端 parse-script.js 的场次结构保持一致，前端可直接使用。
type Scene struct {
	Index          int      `json:"index"`
	Title          string   `json:"title"`
	Location       string   `json:"location"`
	Slot           string   `json:"slot"`
	StoryTime      string   `json:"storyTime"`
	IndoorHint     bool     `json:"indoorHint"`
	OpenHint       string   `json:"openHint"`
	Excerpt        string   `json:"excerpt"`
	Transition     string   `json:"transition"`
	SearchKeywords []string `json:"searchKeywords"`
	MoodTags       []string `json:"moodTags"`
}

const scriptSystemPrompt = "你是剧本场次拆解器。只输出 JSON 数组，不要解释。每项字段：title, location, slot, storyTime, indoor, openHours, note, transition, searchKeywords, moodTags。slot 只能是 dawn、wide、dusk、night。location 保留剧本明示的地名；没有地名就保留场景描述，不编造真实地点。searchKeywords 是 1 到 4 个能直接放进高德地图搜索框的短词（如「老街」「古桥」「旧书店」「滨江步道」），把文学化的场景描述翻译成真实存在的地点类型，不要编造具体店名。moodTags 是 2 到 4 个画面氛围词（如「潮湿」「怀旧」「霓虹」）。note 简要保留角色、动作和环境线索。仅明确倒叙、跳时或换场时 transition 写 cut，否则留空。"

var slotWords = []struct {
	slot string
	re   *regexp.Regexp
}{
	{"dawn", regexp.MustCompile(`晨光|清晨|日出|黎明|早晨|凌晨|破晓`)},
	{"dusk", regexp.MustCompile(`黄昏|日落|傍晚|夕阳|落日|余晖|暮色`)},
	{"night", regexp.MustCompile(`夜间|夜景|夜晚|深夜|霓虹|华灯|夜色|晚间|入夜`)},
	{"wide", regexp.MustCompile(`午间|中午|正午|日间|白天|上午|下午|午后`)},
}

var clockRe = regexp.MustCompile(`(\d{1,2})\s*[:：]\s*(\d{2})`)

func slotOf(text string) string {
	for _, w := range slotWords {
		if w.re.MatchString(text) {
			return w.slot
		}
	}
	return "wide"
}

func clockOf(text, slot string) string {
	if m := clockRe.FindStringSubmatch(text); m != nil {
		h := atoi(m[1])
		if h > 23 {
			h = 23
		}
		return pad2(h) + ":" + m[2]
	}
	switch slot {
	case "dawn":
		return "06:10"
	case "dusk":
		return "17:15"
	case "night":
		return "19:30"
	}
	return "12:00"
}

func atoi(s string) int {
	n := 0
	for _, r := range s {
		n = n*10 + int(r-'0')
	}
	return n
}

func pad2(n int) string {
	if n < 10 {
		return "0" + string(rune('0'+n))
	}
	return string(rune('0'+n/10)) + string(rune('0'+n%10))
}

// truncRunes 按字符（而非字节）截断，和前端 slice 的中文语义一致。
func truncRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

func cleanList(values []any, max, length int) []string {
	out := []string{}
	for _, v := range values {
		s := strings.TrimSpace(asString(v))
		if s == "" {
			continue
		}
		out = append(out, truncRunes(s, length))
		if len(out) == max {
			break
		}
	}
	return out
}

func asString(v any) string {
	switch t := v.(type) {
	case string:
		return t
	case nil:
		return ""
	case float64:
		return strconv.FormatFloat(t, 'f', -1, 64)
	case bool:
		if t {
			return "true"
		}
		return "false"
	}
	b, _ := json.Marshal(v)
	return string(b)
}

func firstString(item map[string]any, keys ...string) string {
	for _, k := range keys {
		if s := strings.TrimSpace(asString(item[k])); s != "" {
			return s
		}
	}
	return ""
}

var fencedRe = regexp.MustCompile("(?s)```(?:json)?\\s*(.*?)```")

// ParseScriptJSON 解析模型输出的场次数组，清洗规则与前端 parseModelJson 一致。
func ParseScriptJSON(content string) ([]Scene, error) {
	raw := content
	if m := fencedRe.FindStringSubmatch(content); m != nil {
		raw = m[1]
	}
	start := strings.Index(raw, "[")
	end := strings.LastIndex(raw, "]")
	if start < 0 || end <= start {
		return nil, errors.New("模型没有返回场景数组")
	}
	var items []map[string]any
	if err := json.Unmarshal([]byte(raw[start:end+1]), &items); err != nil {
		return nil, errors.New("模型没有返回场景数组")
	}
	if len(items) > 8 {
		items = items[:8]
	}
	scenes := []Scene{}
	for idx, item := range items {
		slot := firstString(item, "slot")
		if slot != "dawn" && slot != "wide" && slot != "dusk" && slot != "night" {
			itemJSON, _ := json.Marshal(item)
			slot = slotOf(string(itemJSON))
		}
		location := truncRunes(firstString(item, "location", "place", "title"), 24)
		if location == "" {
			continue
		}
		title := firstString(item, "title", "location")
		if title == "" {
			title = "场景"
		}
		scene := Scene{
			Index:      idx,
			Title:      truncRunes(title, 28),
			Location:   location,
			Slot:       slot,
			StoryTime:  clockOf(firstString(item, "storyTime", "time"), slot),
			IndoorHint: truthy(item["indoor"]),
			OpenHint:   firstString(item, "openHours"),
			Excerpt:    firstString(item, "note"),
			Transition: "",
		}
		if firstString(item, "transition") == "cut" {
			scene.Transition = "cut"
		}
		scene.SearchKeywords = cleanList(listOf(item["searchKeywords"]), 4, 12)
		scene.MoodTags = cleanList(listOf(item["moodTags"]), 5, 10)
		scenes = append(scenes, scene)
	}
	return scenes, nil
}

func truthy(v any) bool {
	switch t := v.(type) {
	case bool:
		return t
	case string:
		return t != ""
	case float64:
		return t != 0
	}
	return false
}

func listOf(v any) []any {
	arr, _ := v.([]any)
	return arr
}

// ParseScript 调用大模型拆场。失败时返回错误，由调用方决定是否退回规则解析。
func ParseScript(ctx context.Context, c *Client, script string) ([]Scene, error) {
	text := script
	if utf8.RuneCountInString(text) > 6000 {
		text = truncRunes(text, 6000)
	}
	content, err := c.Chat(ctx, []Message{
		{Role: "system", Content: scriptSystemPrompt},
		{Role: "user", Content: text},
	}, 0.1)
	if err != nil {
		return nil, err
	}
	scenes, err := ParseScriptJSON(content)
	if err != nil {
		return nil, err
	}
	if len(scenes) == 0 {
		return nil, errors.New("大模型没有拆出场次")
	}
	return scenes, nil
}
