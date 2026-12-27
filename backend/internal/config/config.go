// Package config 读取服务端配置。优先级：系统环境变量 > backend/.env。
// 服务端不持有任何高德或大模型 Key：Key 只随请求头传入，没带 Key 的请求走模拟数据或本地规则。
package config

import (
	"bufio"
	"os"
	"strings"
)

type Config struct {
	Port            string
	Host            string
	FrontendDir     string
	DeepSeekBaseURL string
	// DeepSeekModel 是全局兜底模型；拆场与导演扩写可分别指定，未指定时回退到它（再回退到内置默认）。
	DeepSeekModel         string
	DeepSeekScriptModel   string
	DeepSeekDirectorModel string
	MCPUpstream           string
	AllowLocalHook        bool
}

// Load 读取配置。envFiles 按顺序加载 KEY=VALUE 文件，已存在的环境变量不会被覆盖。
func Load(envFiles ...string) Config {
	for _, f := range envFiles {
		loadEnvFile(f)
	}
	cfg := Config{
		Port:            getOr("PORT", "8787"),
		Host:            getOr("HOST", "127.0.0.1"),
		FrontendDir:     getOr("FRONTEND_DIR", "../frontend"),
		DeepSeekBaseURL: strings.TrimRight(getOr("DEEPSEEK_BASE_URL", "https://api.deepseek.com/v1"), "/"),
		DeepSeekModel:   strings.TrimSpace(os.Getenv("DEEPSEEK_MODEL")),
		MCPUpstream:     strings.TrimRight(getOr("MCP_UPSTREAM", "http://127.0.0.1:8788"), "/"),
		AllowLocalHook:  os.Getenv("ALLOW_LOCAL_WEBHOOK") == "1",
	}
	// 拆场是结构化抽取，求快用 flash；导演扩写要守住 6 条硬约束，求质量用 v4-pro
	cfg.DeepSeekScriptModel = firstNonEmpty(os.Getenv("DEEPSEEK_SCRIPT_MODEL"), cfg.DeepSeekModel, "deepseek-flash")
	cfg.DeepSeekDirectorModel = firstNonEmpty(os.Getenv("DEEPSEEK_DIRECTOR_MODEL"), cfg.DeepSeekModel, "deepseek-v4-pro")
	return cfg
}

func getOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if s := strings.TrimSpace(v); s != "" {
			return s
		}
	}
	return ""
}

func loadEnvFile(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.TrimSpace(key)
		value = strings.Trim(strings.TrimSpace(value), `"'`)
		if _, exists := os.LookupEnv(key); !exists {
			os.Setenv(key, value)
		}
	}
}
