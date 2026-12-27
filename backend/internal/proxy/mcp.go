// Package proxy 把 /mcp 与 /session 反向代理到现有 Node MCP 服务（mcp/server.mjs）。
// Go 后端不重写 MCP 协议，只负责同源暴露，保证前端只面对一个端口。
package proxy

import (
	"fmt"
	"net/http"
	"net/http/httputil"
	"net/url"

	"lenspin-backend/internal/respond"
)

func NewMCPProxy(upstream string) (http.Handler, error) {
	target, err := url.Parse(upstream)
	if err != nil || target.Scheme == "" || target.Host == "" {
		return nil, fmt.Errorf("MCP_UPSTREAM 格式不对：%s", upstream)
	}
	rp := httputil.NewSingleHostReverseProxy(target)
	origDirector := rp.Director
	rp.Director = func(req *http.Request) {
		origDirector(req)
		req.Host = target.Host
	}
	rp.ErrorHandler = func(w http.ResponseWriter, r *http.Request, err error) {
		respond.Error(w, http.StatusServiceUnavailable, "MCP_UPSTREAM_DOWN",
			"Node MCP 服务没有启动。请运行 PORT=8788 node mcp/server.mjs（当前上游："+upstream+"）")
	}
	return rp, nil
}
