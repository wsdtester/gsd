package amap

import (
	"math"
	"time"
)

func haversineMeters(a, b Point) float64 {
	const earth = 6371000.0
	rad := func(d float64) float64 { return d * math.Pi / 180 }
	dLat := rad(b.Lat - a.Lat)
	dLng := rad(b.Lng - a.Lng)
	h := math.Sin(dLat/2)*math.Sin(dLat/2) +
		math.Cos(rad(a.Lat))*math.Cos(rad(b.Lat))*math.Sin(dLng/2)*math.Sin(dLng/2)
	return 2 * earth * math.Asin(math.Min(1, math.Sqrt(h)))
}

// MockRoutes 按直线距离估算路线，不发任何网络请求。换算系数与前端 amap-mock.js 一致。
func MockRoutes(pairs []Pair, mode string) []RoutesResult {
	detour, speed := 1.35, 430.0 // 米 / 分钟
	if mode == "walking" {
		detour, speed = 1.25, 75.0
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	out := make([]RoutesResult, 0, len(pairs))
	for i, pair := range pairs {
		meters := math.Max(40, haversineMeters(pair.From, pair.To)*detour)
		polyline := make([][2]float64, 0, 5)
		for step := 0; step <= 4; step++ {
			t := float64(step) / 4
			polyline = append(polyline, [2]float64{
				round6(pair.From.Lng + (pair.To.Lng-pair.From.Lng)*t),
				round6(pair.From.Lat + (pair.To.Lat-pair.From.Lat)*t),
			})
		}
		out = append(out, RoutesResult{
			"id":        idString(pair.ID, i),
			"minutes":   maxInt(1, int(math.Round(meters/speed))),
			"km":        math.Round(meters/100) / 10,
			"polyline":  polyline,
			"queriedAt": now,
		})
	}
	return out
}
