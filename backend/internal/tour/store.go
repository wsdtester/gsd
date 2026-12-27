// Package tour 提供文旅剧后轻量巡礼卡片页的短链存储与移动端 H5 渲染。
package tour

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"html/template"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"lenspin-backend/internal/respond"
)

const (
	maxBodyBytes = 2 << 20 // 2MB
	maxEntries   = 128
)

// Shop 是取景地顺路的高分餐饮或住宿推荐。
type Shop struct {
	Name     string `json:"name"`
	Category string `json:"category"`
	Rating   string `json:"rating"`
	Meters   int    `json:"meters"`
	NavURL   string `json:"navUrl"`
}

// Stop 是单场取景地的巡礼卡片数据。
type Stop struct {
	SceneNo        int      `json:"sceneNo"`
	Name           string   `json:"name"`
	Beat           string   `json:"beat"`
	LightLine      string   `json:"lightLine"`
	StandLine      string   `json:"standLine"`
	CapacityGrade  string   `json:"capacityGrade"`
	CapacityScore  int      `json:"capacityScore"`
	CapacityAdvice []string `json:"capacityAdvice"`
	ImageURL       string   `json:"imageUrl"`
	NavURL         string   `json:"navUrl"`
	NavLabel       string   `json:"navLabel"`
	Shops          []Shop   `json:"shops"`
}

// Payload 是整部剧的文旅巡礼页数据。
type Payload struct {
	ID              string    `json:"id,omitempty"`
	Title           string    `json:"title"`
	City            string    `json:"city"`
	TotalKm         float64   `json:"totalKm"`
	TotalWalkMins   int       `json:"totalWalkMins"`
	RoutedLegs      int       `json:"routedLegs"`
	TotalLegs       int       `json:"totalLegs"`
	OverallGrade    string    `json:"overallGrade"`
	OverallScore    int       `json:"overallScore"`
	FoodCount       int       `json:"foodCount"`
	StayCount       int       `json:"stayCount"`
	PersonalMapLink string    `json:"personalMapLink"`
	Stops           []Stop    `json:"stops"`
	TopShops        []Shop    `json:"topShops"`
	CreatedAt       time.Time `json:"createdAt"`
}

// Store 线程安全地保存最近发布的巡礼页。
type Store struct {
	mu    sync.RWMutex
	items map[string]Payload
	order []string
}

func NewStore() *Store {
	return &Store{items: make(map[string]Payload)}
}

func newID() (string, error) {
	var b [4]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	return hex.EncodeToString(b[:]), nil
}

func safeURL(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(s, "https://") || strings.HasPrefix(s, "http://") || strings.HasPrefix(s, "amapuri://") {
		return s
	}
	return ""
}

func safeImg(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasPrefix(s, "https://") || strings.HasPrefix(s, "data:image/") {
		return s
	}
	return ""
}

// Save 校验并存入巡礼页，返回短码。
func (s *Store) Save(p Payload) (Payload, error) {
	p.Title = strings.TrimSpace(p.Title)
	p.City = strings.TrimSpace(p.City)
	if p.Title == "" {
		return Payload{}, errors.New("需要剧名 title")
	}
	if len(p.Stops) == 0 {
		return Payload{}, errors.New("至少需要 1 个公开取景地")
	}
	if len(p.Stops) > 20 {
		p.Stops = p.Stops[:20]
	}
	p.PersonalMapLink = safeURL(p.PersonalMapLink)
	for i := range p.Stops {
		p.Stops[i].NavURL = safeURL(p.Stops[i].NavURL)
		p.Stops[i].ImageURL = safeImg(p.Stops[i].ImageURL)
		for j := range p.Stops[i].Shops {
			p.Stops[i].Shops[j].NavURL = safeURL(p.Stops[i].Shops[j].NavURL)
		}
	}
	for i := range p.TopShops {
		p.TopShops[i].NavURL = safeURL(p.TopShops[i].NavURL)
	}
	id, err := newID()
	if err != nil {
		return Payload{}, err
	}
	p.ID = id
	p.CreatedAt = time.Now().UTC()

	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.order) >= maxEntries {
		evict := s.order[0]
		s.order = s.order[1:]
		delete(s.items, evict)
	}
	s.items[id] = p
	s.order = append(s.order, id)
	return p, nil
}

// Get 按短码读取巡礼页。
func (s *Store) Get(id string) (Payload, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	p, ok := s.items[id]
	return p, ok
}

// CreateHandler 处理 POST /api/tour。
func (s *Store) CreateHandler(w http.ResponseWriter, r *http.Request) {
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxBodyBytes+1))
	if err != nil {
		respond.Error(w, http.StatusBadRequest, "READ_FAILED", "读取请求体失败")
		return
	}
	if len(raw) > maxBodyBytes {
		respond.Error(w, http.StatusRequestEntityTooLarge, "TOO_LARGE", "巡礼页数据超过 2MB")
		return
	}
	var p Payload
	if err := json.Unmarshal(raw, &p); err != nil {
		respond.Error(w, http.StatusBadRequest, "BAD_JSON", "请求体不是合法 JSON")
		return
	}
	saved, err := s.Save(p)
	if err != nil {
		respond.Error(w, http.StatusBadRequest, "INVALID_TOUR", err.Error())
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{
		"ok":   true,
		"id":   saved.ID,
		"path": "/t/" + saved.ID,
	})
}

// JSONHandler 处理 GET /api/tour/{id}。
func (s *Store) JSONHandler(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	p, ok := s.Get(id)
	if !ok {
		respond.Error(w, http.StatusNotFound, "NOT_FOUND", "巡礼页不存在或已过期")
		return
	}
	respond.JSON(w, http.StatusOK, map[string]any{"ok": true, "tour": p})
}

// PageHandler 处理 GET /t/{id}，渲染移动端 H5 巡礼卡片页。
func (s *Store) PageHandler(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	p, ok := s.Get(id)
	if !ok {
		http.Error(w, "巡礼页不存在或已过期，请回到寻镜工作台重新生成。", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = pageTmpl.Execute(w, p)
}

var pageTmpl = template.Must(template.New("tour").Funcs(template.FuncMap{
	"safeHref": func(s string) template.URL { return template.URL(s) },
}).Parse(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>《{{.Title}}》{{.City}}巡礼打卡地图 · 寻镜</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Helvetica Neue",sans-serif;background:#120f2c;color:#f5f3ff;line-height:1.55}
  .wrap{max-width:540px;margin:0 auto;padding:18px 16px 40px}
  .hero{background:linear-gradient(150deg,#2a1f5d,#1b153c);border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:18px;margin-bottom:14px}
  .kicker{display:inline-block;padding:3px 10px;border-radius:99px;background:rgba(15,157,138,.22);color:#7ef0dc;font-size:12px;font-weight:600}
  h1{margin:10px 0 6px;font-size:24px;line-height:1.25}
  .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px}
  .stat{background:rgba(255,255,255,.07);border-radius:12px;padding:10px 8px;text-align:center}
  .stat strong{display:block;font-size:16px;color:#fff}
  .stat span{font-size:11px;color:#c9c3f0}
  .cta{display:block;text-align:center;margin-top:14px;padding:12px 14px;border-radius:12px;background:#0f9d8a;color:#fff;font-weight:700;text-decoration:none}
  .sec-title{margin:18px 0 8px;font-size:14px;color:#c4b5fd;font-weight:700;letter-spacing:.03em}
  .card{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:14px;margin-bottom:12px}
  .card-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .card-head h2{margin:0;font-size:17px}
  .badge{padding:2px 8px;border-radius:99px;background:rgba(240,138,60,.22);color:#ffd2a6;font-size:12px;font-weight:600;white-space:nowrap}
  .beat{margin:6px 0 8px;font-size:13.5px;color:#e4e0ff}
  .meta{font-size:12px;color:#b8b2df;margin:2px 0}
  .tip{font-size:12px;color:#93f0df;margin:6px 0 0}
  .card img{width:100%;max-height:220px;object-fit:cover;border-radius:10px;margin:8px 0}
  .shops{margin-top:8px;padding-top:8px;border-top:1px dashed rgba(255,255,255,.12);font-size:12.5px}
  .shop-row{display:flex;justify-content:space-between;gap:8px;margin:4px 0;color:#e9e5ff}
  .shop-row a{color:#7ef0dc;text-decoration:none}
  .nav-btn{display:inline-block;margin-top:10px;padding:8px 14px;border-radius:10px;background:#5b4dff;color:#fff;font-size:13px;font-weight:600;text-decoration:none}
  .foot{margin-top:20px;text-align:center;font-size:11.5px;color:#8f88b8}
</style>
</head>
<body>
<main class="wrap">
  <section class="hero">
    <span class="kicker">跟着漫剧去旅行 · {{.City}}</span>
    <h1>《{{.Title}}》真实取景巡礼</h1>
    <div class="stats">
      <div class="stat"><strong>{{len .Stops}} 站</strong><span>{{printf "%.1f" .TotalKm}} km{{if gt .TotalWalkMins 0}} · 步行 {{.TotalWalkMins}} 分{{end}}</span></div>
      <div class="stat"><strong>{{if .OverallGrade}}{{.OverallGrade}}{{else}}—{{end}}</strong><span>剧后承接{{if gt .OverallScore 0}} {{.OverallScore}}/100{{end}}</span></div>
      <div class="stat"><strong>{{.FoodCount}} 吃 · {{.StayCount}} 住</strong><span>沿途顺路配套</span></div>
    </div>
    {{if .PersonalMapLink}}
    <a class="cta" href="{{safeHref .PersonalMapLink}}" target="_blank" rel="noopener">打开高德专属地图 · 一键收藏全路线</a>
    {{end}}
  </section>

  <div class="sec-title">按剧情顺序打卡</div>
  {{range .Stops}}
  <article class="card">
    <div class="card-head">
      <h2>第 {{.SceneNo}} 场 · {{.Name}}</h2>
      {{if .CapacityGrade}}<span class="badge">承接 {{.CapacityGrade}}{{if gt .CapacityScore 0}} · {{.CapacityScore}}{{end}}</span>{{end}}
    </div>
    {{if .ImageURL}}<img src="{{safeHref .ImageURL}}" alt="{{.Name}}" loading="lazy" />{{end}}
    {{if .Beat}}<p class="beat">{{.Beat}}</p>{{end}}
    {{if .LightLine}}<p class="meta">推荐光线：{{.LightLine}}</p>{{end}}
    {{if .StandLine}}<p class="meta">打卡提示：{{.StandLine}}</p>{{end}}
    {{range .CapacityAdvice}}<p class="tip">文旅贴士：{{.}}</p>{{end}}
    {{if .Shops}}
    <div class="shops">
      {{range .Shops}}
      <div class="shop-row">
        <span>{{.Name}} · {{.Category}}{{if .Rating}} ★{{.Rating}}{{end}}{{if gt .Meters 0}} · {{.Meters}}m{{end}}</span>
        {{if .NavURL}}<a href="{{safeHref .NavURL}}" target="_blank" rel="noopener">导航</a>{{end}}
      </div>
      {{end}}
    </div>
    {{end}}
    {{if .NavURL}}<a class="nav-btn" href="{{safeHref .NavURL}}" target="_blank" rel="noopener">{{if .NavLabel}}{{.NavLabel}}{{else}}高德步行导航{{end}}</a>{{end}}
  </article>
  {{end}}

  {{if .TopShops}}
  <div class="sec-title">沿途顺路高分餐饮与住宿</div>
  <section class="card">
    {{range .TopShops}}
    <div class="shop-row">
      <span>{{.Name}} · {{.Category}}{{if .Rating}} ★{{.Rating}}{{end}}{{if gt .Meters 0}} · {{.Meters}}m{{end}}</span>
      {{if .NavURL}}<a href="{{safeHref .NavURL}}" target="_blank" rel="noopener">去这里</a>{{end}}
    </div>
    {{end}}
  </section>
  {{end}}

  <p class="foot">高德 POI 与太阳几何推算 · 寻镜 LensPin · 现场以实际为准</p>
</main>
</body>
</html>`))
