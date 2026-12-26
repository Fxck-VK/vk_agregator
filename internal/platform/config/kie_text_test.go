package config

import (
	"slices"
	"testing"
	"vk-ai-aggregator/internal/service/providermodels"
)

func TestKIETextRequiresExplicitVerificationAndCredentials(t *testing.T) {
	cfg := Config{KIEBaseURL: "https://api.kie.ai", FeatureTextGPT56TerraEnabled: true}
	if cfg.validateKIEText() == nil || len(cfg.KIETextModels()) != 0 {
		t.Fatal("unconfigured model enabled")
	}
	cfg.KIEProviderEnabled = true
	cfg.KIEAPIKey = "test-key"
	if cfg.validateKIEText() == nil || len(cfg.KIETextModels()) != 0 {
		t.Fatal("unverified limits enabled")
	}
	cfg.KIETextLimitsVerified = true
	if err := cfg.validateKIEText(); err != nil || len(cfg.KIETextModels()) != 1 {
		t.Fatal(err)
	}
	cfg.KIEBaseURL = "https://api.kie.ai@other.invalid"
	if cfg.validateKIEText() == nil {
		t.Fatal("unsafe base URL accepted")
	}
}

func TestAPIMartCandidateDEVReadinessDoesNotForgeFableVerification(t *testing.T) {
	cfg := Config{Env: "development", FeatureDEVModelSmokeEnabled: true, APIMartProviderEnabled: true, APIMartAPIKey: "fixture", APIMartBaseURL: "https://api.apimart.ai/v1"}
	if err := cfg.validateAPIMartText(); err != nil || len(cfg.APIMartTextModels()) != 30 {
		t.Fatalf("DEV text unavailable: %v", err)
	}
	if !cfg.TextModelEnabled("gpt_5") || cfg.TextModelEnabled("unknown") {
		t.Fatal("wrong text model gate")
	}
	cfg.FeatureTextClaudeFable51Enabled = true
	if cfg.validateAPIMartText() == nil || len(cfg.APIMartTextModels()) != 30 {
		t.Fatal("manual smoke bypassed Fable verification")
	}
	cfg.FeatureTextClaudeFable51Enabled = false
	for _, base := range []string{"http://api.apimart.ai/v1", "https://api.apimart.ai@other.invalid/v1", "https://api.apimart.ai/v1?key=fixture", "https://api.apimart.ai"} {
		cfg.APIMartBaseURL = base
		if cfg.validateAPIMartText() == nil {
			t.Fatal("unsafe text base accepted")
		}
	}
}

func TestAPIMartDEVTextExcludesUnavailableExactVersions(t *testing.T) {
	cfg := Config{Env: "development", FeatureDEVModelSmokeEnabled: true, APIMartProviderEnabled: true, APIMartAPIKey: "fixture", APIMartBaseURL: "https://api.apimart.ai/v1"}
	unavailable := map[string]bool{
		"gpt_5_chat_latest":  true,
		"deepseek_v3_2":      true,
		"deepseek_v3_2_exp":  true,
		"deepseek_r1_250528": true,
		"deepseek_v3_0324":   true,
	}
	models := cfg.APIMartTextModels()
	if len(models) != 30 {
		t.Errorf("worker DEV text routes=%d, want 30", len(models))
	}
	for _, candidate := range providermodels.TextCandidates() {
		want := !unavailable[candidate.PublicID]
		if cfg.TextModelEnabled(candidate.PublicID) != want || slices.Contains(models, candidate.ModelCode) != want {
			t.Errorf("%s API/worker availability mismatch, want %t", candidate.PublicID, want)
		}
	}
}

func TestTextModelEnvFlagsDefaultOffAndResolveProvider(t *testing.T) {
	for _, model := range providermodels.PaidTextModels() {
		t.Setenv(model.FeatureFlag, "false")
	}
	t.Setenv("KIE_TEXT_LIMITS_VERIFIED", "false")
	t.Setenv("APIMART_TEXT_LIMITS_VERIFIED", "false")
	cfg := Load()
	for _, model := range providermodels.PaidTextModels() {
		if cfg.TextModelEnabled(model.PublicID) {
			t.Fatal("disabled model enabled")
		}
		t.Setenv(model.FeatureFlag, "true")
	}
	t.Setenv("KIE_PROVIDER_ENABLED", "true")
	t.Setenv("KIE_API_KEY", "synthetic")
	t.Setenv("KIE_BASE_URL", "https://api.kie.ai")
	t.Setenv("APIMART_PROVIDER_ENABLED", "true")
	t.Setenv("APIMART_API_KEY", "synthetic")
	t.Setenv("APIMART_BASE_URL", "https://api.apimart.ai/v1")
	cfg = Load()
	if len(cfg.KIETextModels()) != 0 || len(cfg.APIMartTextModels()) != 0 {
		t.Fatal("unverified models registered")
	}
	t.Setenv("KIE_TEXT_LIMITS_VERIFIED", "true")
	t.Setenv("APIMART_TEXT_LIMITS_VERIFIED", "true")
	t.Setenv(providermodels.FeatureTextGPT55, "true")
	cfg = Load()
	for _, model := range providermodels.PaidTextModels() {
		if !cfg.TextModelEnabled(model.PublicID) {
			t.Fatalf("env flag missing: %s", model.PublicID)
		}
	}
	if len(cfg.KIETextModels()) != 9 || len(cfg.APIMartTextModels()) != 1 || cfg.APIMartTextModels()[0] != "claude-fable-5.1" {
		t.Fatal("incorrect provider split")
	}
	if cfg.TextModelEnabled(providermodels.PublicTextGPT55) || slices.Contains(cfg.KIETextModels(), providermodels.ModelGPT55) {
		t.Fatal("legacy flag enabled the retired model")
	}
	if err := cfg.validateKIEText(); err != nil {
		t.Fatal(err)
	}
	if err := cfg.validateAPIMartText(); err != nil {
		t.Fatal(err)
	}
	for _, base := range []string{"http://api.apimart.ai/v1", "https://api.apimart.ai@other.invalid/v1", "https://api.apimart.ai/v1?key=synthetic", "https://api.apimart.ai"} {
		cfg.APIMartBaseURL = base
		if cfg.validateAPIMartText() == nil {
			t.Fatal("unsafe/incompatible text base accepted")
		}
	}
}
