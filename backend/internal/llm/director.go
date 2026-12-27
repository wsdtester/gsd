package llm

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
)

// Compiled 是前端 compileSpacePrompts 的输出子集，服务端只需要这些字段做扩写与事实校验。
type Compiled struct {
	Place        string          `json:"place"`
	Establishing string          `json:"establishing"`
	Facing       string          `json:"facing"`
	Reverse      string          `json:"reverse"`
	Anchors      []string        `json:"anchors"`
	Meta         CompiledMeta    `json:"meta"`
	Parts        map[string]Part `json:"parts"`
}

type CompiledMeta struct {
	Style *struct {
		Zh string `json:"zh"`
	} `json:"style"`
	Character         string `json:"character"`
	OppositeCharacter string `json:"oppositeCharacter"`
	ShotMode          string `json:"shotMode"`
}

type Part struct {
	MarkNames []string `json:"markNames"`
	Light     string   `json:"light"`
}

// DirectorExtra 对应前端传入的剧情动作、氛围词与目标平台。
type DirectorExtra struct {
	Beat     string   `json:"beat"`
	Mood     []string `json:"mood"`
	Platform string   `json:"platform"`
	Lang     string   `json:"lang"`
}

var shotKeys = []string{"establishing", "facing", "reverse"}
var cjkRe = regexp.MustCompile(`[\p{Han}]`)

const directorSystemPrompt = "你是漫剧分镜导演，替 AI 绘图/视频工具改写画面描述。只输出 JSON 对象，字段 establishing、facing、reverse（必要时含 establishingEn、facingEn、reverseEn），值为整段正向 Prompt。" +
	"硬性规则：1) 骨架里出现的地名、地标名、光线类型（逆光/侧光/来光/蓝调/夜景）、天气必须逐字保留，不得改动或删除；" +
	"2) 不得新增骨架里没有的真实地名、店名或地标，但要结合地域风貌与业态把冷门地名翻译成可见的建筑材质、街巷尺度与环境细节；" +
	"3) 在镜头运动、景深、前中远景层次、人物与环境的关系、氛围上做扩写，动作对应的运镜要自然贴合剧情；" +
	"4) 当第三镜模式为 solo 时，reverse 必须是主角的近景特写或细节反应镜头，严禁凭空编造对面人物；当模式为 dialogue 时，正打拍主角、反打拍对手角色，保持同一条视线轴且反打光比与正打相反；" +
	"5) 画风和人物外观按“画风”“主角外观”“对手外观”原样沿用，不要换风格或换造型；" +
	"6) 每段不超过 220 字；只写画面里看得见的内容，不写“避免”类负面词，不写“光影：”“镜头：”类表单标签，也不写“未现场确认”“地图方位”之类核验用语。"

// DirectorMessages 与前端 directorMessages 保持同样的字段名和顺序。
func DirectorMessages(c Compiled, extra DirectorExtra) []Message {
	shotMode := c.Meta.ShotMode
	if shotMode == "" {
		shotMode = "dialogue"
	}
	sys := directorSystemPrompt
	if strings.Contains(strings.ToLower(extra.Platform), "comfyui") || extra.Lang == "en" {
		sys += "7) 因为目标平台是 ComfyUI，除 establishing、facing、reverse 外，再额外输出 establishingEn、facingEn、reverseEn（纯英文正向 Prompt，不得出现汉字，保留可见的建筑材质、光线方向和镜头语言）。"
	}
	payload := map[string]any{
		"高德事实":  strings.Join(c.Anchors, "；"),
		"剧情动作":  extra.Beat,
		"氛围词":   nonNilStrings(extra.Mood),
		"画风":    styleZh(c),
		"主角外观":  c.Meta.Character,
		"对手外观":  c.Meta.OppositeCharacter,
		"第三镜模式": shotMode,
		"目标平台":  extra.Platform,
		"骨架": map[string]string{
			"establishing": c.Establishing,
			"facing":       c.Facing,
			"reverse":      c.Reverse,
		},
	}
	body, _ := json.Marshal(payload)
	return []Message{
		{Role: "system", Content: sys},
		{Role: "user", Content: string(body)},
	}
}

func styleZh(c Compiled) string {
	if c.Meta.Style == nil {
		return ""
	}
	return c.Meta.Style.Zh
}

func nonNilStrings(v []string) []string {
	if v == nil {
		return []string{}
	}
	return v
}

var lightKeys = regexp.MustCompile(`逆光|侧光|来光|蓝调|夜景`)

// MustKeep 每一镜必须保留：地名、朝向里的地标名、光线类型。与前端 mustKeep 一致。
func MustKeep(c Compiled, shot string) []string {
	part, ok := c.Parts[shot]
	if !ok {
		return nil
	}
	keep := []string{c.Place}
	keep = append(keep, part.MarkNames...)
	if m := lightKeys.FindString(part.Light); m != "" {
		keep = append(keep, m)
	}
	seen := map[string]bool{}
	out := []string{}
	for _, k := range keep {
		if k == "" || seen[k] {
			continue
		}
		seen[k] = true
		out = append(out, k)
	}
	return out
}

// ParseDirectorJSON 解析并做事实校验：丢掉地名或地标的那一镜退回骨架（不返回该键）。
// 返回值形如 {"establishing": "...", "facing": "...", "dropped": ["reverse"]}。
func ParseDirectorJSON(content string, c Compiled) (map[string]any, error) {
	start := strings.Index(content, "{")
	end := strings.LastIndex(content, "}")
	if start < 0 || end <= start {
		return nil, errors.New("大模型没有返回 JSON")
	}
	var data map[string]any
	if err := json.Unmarshal([]byte(content[start:end+1]), &data); err != nil {
		return nil, errors.New("大模型没有返回 JSON")
	}
	out := map[string]any{}
	dropped := []string{}
	for _, shot := range shotKeys {
		value := strings.TrimSpace(asString(data[shot]))
		if value == "" {
			continue
		}
		missing := false
		for _, fact := range MustKeep(c, shot) {
			if !strings.Contains(value, fact) {
				missing = true
				break
			}
		}
		if missing {
			dropped = append(dropped, shot)
			continue
		}
		out[shot] = value
	}
	for _, shot := range shotKeys {
		enKey := shot + "En"
		enVal := strings.TrimSpace(asString(data[enKey]))
		if enVal != "" && !cjkRe.MatchString(enVal) {
			out[enKey] = enVal
		}
	}
	if len(out) == 0 {
		return nil, errors.New("扩写丢掉了高德事实，已全部丢弃")
	}
	out["dropped"] = dropped
	return out, nil
}

// Direct 完整链路：构造消息 -> 调用模型 -> 事实校验。
func Direct(ctx context.Context, c *Client, compiled Compiled, extra DirectorExtra) (map[string]any, error) {
	content, err := c.Chat(ctx, DirectorMessages(compiled, extra), 0.6)
	if err != nil {
		return nil, err
	}
	return ParseDirectorJSON(content, compiled)
}
