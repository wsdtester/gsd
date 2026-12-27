package config

import "testing"

func clearModelEnv(t *testing.T) {
	t.Helper()
	for _, k := range []string{"DEEPSEEK_MODEL", "DEEPSEEK_SCRIPT_MODEL", "DEEPSEEK_DIRECTOR_MODEL"} {
		t.Setenv(k, "")
	}
}

func TestModelDefaultsSplitScriptAndDirector(t *testing.T) {
	clearModelEnv(t)
	cfg := Load()
	if cfg.DeepSeekScriptModel != "deepseek-flash" || cfg.DeepSeekDirectorModel != "deepseek-v4-pro" {
		t.Fatalf("默认应拆场 flash、导演 v4-pro，得到 %q / %q", cfg.DeepSeekScriptModel, cfg.DeepSeekDirectorModel)
	}
}

func TestGlobalModelIsFallbackForBoth(t *testing.T) {
	clearModelEnv(t)
	t.Setenv("DEEPSEEK_MODEL", "deepseek-v4-pro")
	cfg := Load()
	if cfg.DeepSeekScriptModel != "deepseek-v4-pro" || cfg.DeepSeekDirectorModel != "deepseek-v4-pro" {
		t.Fatalf("DEEPSEEK_MODEL 应兜底两条链路，得到 %q / %q", cfg.DeepSeekScriptModel, cfg.DeepSeekDirectorModel)
	}
}

func TestSpecificModelBeatsGlobal(t *testing.T) {
	clearModelEnv(t)
	t.Setenv("DEEPSEEK_MODEL", "deepseek-v4-pro")
	t.Setenv("DEEPSEEK_SCRIPT_MODEL", "deepseek-flash")
	cfg := Load()
	if cfg.DeepSeekScriptModel != "deepseek-flash" {
		t.Fatalf("专用变量应优先于全局，得到 %q", cfg.DeepSeekScriptModel)
	}
	if cfg.DeepSeekDirectorModel != "deepseek-v4-pro" {
		t.Fatalf("导演未指定时应回退全局，得到 %q", cfg.DeepSeekDirectorModel)
	}
}
