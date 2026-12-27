// 寻镜 LensPin Go 后端入口。
//
//	cd gaode/planA/backend && go run ./cmd/server
//
// 同时需要 Node MCP（保留原有 MCP 与会话能力）：PORT=8788 node ../mcp/server.mjs
package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"lenspin-backend/internal/config"
	"lenspin-backend/internal/httpapi"
)

func main() {
	cfg := config.Load(".env", "backend/.env")
	cfg.FrontendDir = resolveDir(cfg.FrontendDir, "frontend")

	handler, err := httpapi.NewServer(cfg)
	if err != nil {
		log.Fatalf("启动失败：%v", err)
	}

	addr := net.JoinHostPort(cfg.Host, cfg.Port)
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      90 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	log.Printf("寻镜后端已启动：http://%s", addr)
	log.Printf("前端目录：%s", cfg.FrontendDir)
	log.Printf("大模型默认模型：拆场 %s / 导演扩写 %s", cfg.DeepSeekScriptModel, cfg.DeepSeekDirectorModel)
	log.Printf("Key 只认请求头：页面没填 Key 时高德与千舆走模拟数据，服务端 .env 里的 Key 不会被使用")
	log.Printf("MCP 上游：%s", cfg.MCPUpstream)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("服务异常退出：%v", err)
		}
	}()

	<-ctx.Done()
	log.Println("收到退出信号，正在关闭…")
	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Printf("关闭失败：%v", err)
	}
}

// resolveDir 允许从 backend/ 或仓库根目录启动：先用配置值，不存在则尝试常见相对路径。
func resolveDir(configured, fallbackName string) string {
	candidates := []string{configured, fallbackName, filepath.Join("..", fallbackName)}
	for _, c := range candidates {
		if info, err := os.Stat(c); err == nil && info.IsDir() {
			return c
		}
	}
	return configured
}
