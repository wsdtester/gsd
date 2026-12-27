// Package llm 是 OpenAI 兼容接口客户端（DeepSeek 默认），以及两条业务链路：剧本拆场、导演扩写。
package llm

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// ErrNotConfigured 表示服务端没有配置大模型 Key，前端应退回本地规则。
var ErrNotConfigured = errors.New("服务端没有配置大模型 Key")

type Message struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type Client struct {
	BaseURL string
	Key     string
	Model   string
	HTTP    *http.Client
}

func NewClient(baseURL, key, model string) *Client {
	return &Client{
		BaseURL: strings.TrimRight(baseURL, "/"),
		Key:     key,
		Model:   model,
		HTTP:    &http.Client{Timeout: 60 * time.Second},
	}
}

func (c *Client) Configured() bool {
	return c != nil && c.Key != "" && c.BaseURL != "" && c.Model != ""
}

// Chat 调用 /chat/completions，返回第一条回复的文本内容。
func (c *Client) Chat(ctx context.Context, messages []Message, temperature float64) (string, error) {
	if !c.Configured() {
		return "", ErrNotConfigured
	}
	body, err := json.Marshal(map[string]any{
		"model":       c.Model,
		"temperature": temperature,
		"messages":    messages,
	})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/chat/completions", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+c.Key)

	res, err := c.HTTP.Do(req)
	if err != nil {
		return "", fmt.Errorf("大模型请求失败：%w", err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 2<<20))
	if err != nil {
		return "", err
	}
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return "", fmt.Errorf("大模型接口 %d", res.StatusCode)
	}
	var data struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(raw, &data); err != nil {
		return "", fmt.Errorf("大模型返回不是 JSON：%w", err)
	}
	if len(data.Choices) == 0 {
		return "", errors.New("大模型没有返回内容")
	}
	return data.Choices[0].Message.Content, nil
}
