package websession

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/google/uuid"
	"vk-ai-aggregator/internal/service/productcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

func TestDEVProdViewShowsOnlyLiveCheckedModels(t *testing.T) {
	fixture, jobs, sessions := newImageJobTestHandler(t)
	configureReleaseCandidates(t, fixture)
	checked := map[string]string{
		"flux_2_flex": "image", "flux_2_max": "image", "nano_banana": "image", "qwen_image_3_pro": "image", "seedream_5_0_flash": "image", "z_image_turbo": "image",
		"pixverse_v6":               "video",
		"claude_haiku_4_5_20251001": "text", "claude_opus_4_5_20251101": "text", "claude_opus_4_6": "text", "claude_opus_5_5": "text", "claude_sonnet_4_6": "text",
		"deepseek_v4_flash": "text", "deepseek_v4_pro": "text", "gemini_3_1_pro_preview": "text", "gemini_3_5_flash": "text", "gemini_3_flash_preview": "text",
		"gemini_3_pro_preview": "text", "gemini_3_pro_preview_thinking": "text", "gpt_5": "text", "gpt_5_1": "text", "gpt_5_2": "text", "gpt_5_3_codex": "text",
		"gpt_5_4": "text", "gpt_5_mini": "text", "gpt_6_luna": "text", "gpt_6_sol": "text", "grok_4_5": "text", "grok_4_6": "text", "grok_4_7": "text",
		"kimi_k3": "text", "qwen_3_7_flash": "text", "qwen_3_8_max": "text",
	}
	development := fixture.cfg
	development.Environment = "development"
	h := NewHandler(development, fixture.deps)
	account := uuid.New()
	for _, tc := range []struct {
		name, env, requested string
		wantPreview          bool
	}{
		{"preview", "development", "prod", true},
		{"production", "production", "dev", false},
		{"other environment", "", "prod", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			cfg := development
			cfg.Environment = tc.env
			handler := NewHandler(cfg, fixture.deps)
			req := authenticatedConversationRequest(t, http.MethodGet, "/web/v1/models", sessions, account)
			req.Header.Set("X-Epifera-Release-View", tc.requested)
			rec := httptest.NewRecorder()
			handler.Routes().ServeHTTP(rec, req)
			var catalog productcatalog.WorkspaceModelList
			if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &catalog) != nil {
				t.Fatalf("catalog status=%d", rec.Code)
			}
			found := map[string]bool{}
			for _, model := range catalog.Items {
				if kind, ok := checked[model.ID]; ok {
					if !tc.wantPreview || model.Kind != kind || model.Verification != "dev-release-preview" || len(model.Operations) == 0 || !model.Operations[0].Enabled {
						t.Fatalf("unexpected release status for %s: %s", model.ID, model.Verification)
					}
					found[model.ID] = true
				} else if model.Verification == "dev-release-preview" || model.Verification == "dev-smoke" || model.Verification == "pending-verification" {
					t.Fatalf("unreviewed candidate exposed: %s", model.ID)
				}
			}
			want := 0
			if tc.wantPreview {
				want = len(checked)
			}
			if len(found) != want {
				t.Fatalf("found %d checked models, want %d", len(found), want)
			}
			if handler.releaseModelAllowed(req, "gpt_5_1", "text") != tc.wantPreview ||
				handler.releaseModelAllowed(req, "gpt_5_1", "image") ||
				handler.releaseModelAllowed(req, "gemini_2_5_flash", "text") {
				t.Fatal("execution policy disagrees with catalog or grants an unchecked model")
			}
		})
	}

	req := safeImageMutationRequest(t, sessions, account, http.MethodPost, "/web/v1/image-jobs/prepare", map[string]any{
		"prompt": "synthetic fixture", "model_id": "nano_banana", "image_quality": "1K", "aspect_ratio": "16:9", "output_count": 1,
	})
	req.Header.Set("X-Epifera-Release-View", "prod")
	rec := httptest.NewRecorder()
	h.Routes().ServeHTTP(rec, req)
	if jobs.prepareCalls != 1 {
		t.Fatalf("preview model did not reach the existing preparation service: status=%d calls=%d", rec.Code, jobs.prepareCalls)
	}

	if err := providermodels.ConfigureDEVSmoke("development", false); err != nil {
		t.Fatal(err)
	}
	if NewHandler(development, fixture.deps).releaseModelAllowed(req, "nano_banana", "image") {
		t.Fatal("preview granted access while DEV runtime admission was off")
	}
}
