package qianyu

import (
	"hash/fnv"
	"math"
	"strconv"
	"strings"
	"time"
)

type bump struct{ at, width, height float64 }

// profile 按地点类型给出一天里的高峰形状，只用于模拟数据。
func profile(p Point) []bump {
	name, code := p.Name, p.Typecode
	switch {
	case strings.Contains(name, "夜市") || strings.Contains(name, "夜话"):
		return []bump{{20, 2, 1}, {12, 2, 0.3}}
	case strings.HasPrefix(code, "05"): // 餐饮、茶馆
		return []bump{{12.5, 1.3, 0.8}, {18.5, 1.8, 1}}
	case strings.HasPrefix(code, "06"): // 购物、书店
		return []bump{{15.5, 2.8, 1}}
	case strings.HasPrefix(code, "1101"): // 公园
		return []bump{{8, 1.5, 0.7}, {16, 2.5, 1}}
	case strings.HasPrefix(code, "19"): // 桥梁、交通设施
		return []bump{{8.5, 1.2, 0.8}, {18, 1.6, 1}}
	case strings.HasPrefix(code, "11"): // 风景名胜
		return []bump{{11.5, 1.8, 0.8}, {17, 2, 1}}
	}
	return []bump{{13, 3.5, 1}}
}

// MockHours 生成确定性的 24 小时曲线：同一个点永远是同一条。
func MockHours(p Point) []*int {
	seed := p.PoiID
	if seed == "" {
		seed = p.Name
	}
	base := 300 + float64(hashOf(seed)%1700)
	out := make([]*int, 24)
	for h := range out {
		level := 0.04
		for _, b := range profile(p) {
			level = math.Max(level, b.height*math.Exp(-math.Pow((float64(h)-b.at)/b.width, 2)/2))
		}
		if h < 6 {
			level *= 0.3
		}
		noise := 0.92 + float64(hashOf(seed+"@"+strconv.Itoa(h))%17)/100
		n := int(math.Round(base * level * noise))
		out[h] = &n
	}
	return out
}

func hashOf(s string) uint32 {
	h := fnv.New32a()
	_, _ = h.Write([]byte(s))
	return h.Sum32()
}

// Mock 返回全部就绪的模拟结果。
func Mock(points []Point) []PointResult {
	out := make([]PointResult, len(points))
	for i, p := range points {
		out[i] = PointResult{ID: p.ID, PoiID: p.PoiID, Status: StatusReady, Hours: MockHours(p)}
	}
	return out
}

// ReferenceDate 取一个与拍摄日同星期几的历史日期：早于拍摄日，且不晚于两天前
// （千舆数据截止 T-2）。这是历史参考，不是拍摄日当天的预测。
func ReferenceDate(shoot, now time.Time) time.Time {
	china := time.FixedZone("CST", 8*3600)
	y, m, d := now.In(china).Date()
	latest := time.Date(y, m, d, 0, 0, 0, 0, time.UTC).AddDate(0, 0, -2)
	day := shoot.AddDate(0, 0, -7)
	for day.After(latest) {
		day = day.AddDate(0, 0, -7)
	}
	return day
}
