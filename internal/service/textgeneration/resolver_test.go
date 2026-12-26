package textgeneration

import (
	"testing"
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

func TestRetiredGPT55IsUnavailableWithHistoricalPricing(t *testing.T) {
	prices, err := pricingcatalog.NewStaticCatalog()
	if err != nil {
		t.Fatal(err)
	}
	id := providermodels.PublicTextGPT55
	if _, ok := providermodels.PaidTextModel(id); !ok || !providermodels.IsPaidTextRoute(domain.ProviderKIE, providermodels.ModelGPT55) {
		t.Fatal("historical text routing metadata is missing")
	}
	if _, err := prices.Snapshot(Key(id)); err != nil {
		t.Fatalf("historical price unavailable: %v", err)
	}
	if _, ok := providermodels.StaticRegistry().TextAlias(id); ok {
		t.Error("retired model is in the selectable registry")
	}
	if got := Models([]string{id}, prices); len(got) != 1 || got[0].ID != "chatgpt" {
		t.Errorf("retired model offered: %+v", got)
	}
	if _, _, err := Resolve(id, "Synthetic", []PublicModel{{ID: id}}, prices); err != ErrUnavailable {
		t.Errorf("stale enabled list accepted a retired model: %v", err)
	}
}

func TestNamedTextMustBeReadyAndPriced(t *testing.T) {
	prices, _ := pricingcatalog.NewStaticCatalog()
	allowed := Models([]string{"gpt_5_6_terra", "claude_opus_4_7", "gemini_3_1_pro"}, prices)
	for _, tc := range []struct {
		id      string
		credits int64
	}{{"gpt_5_6_terra", 10}, {"claude_opus_4_7", 20}, {"gemini_3_1_pro", 10}} {
		m, s, err := Resolve(tc.id, "Synthetic", allowed, prices)
		if err != nil || m.Provider != domain.ProviderKIE || s.InternalCredits != tc.credits {
			t.Fatalf("%s: %v %d", tc.id, err, s.InternalCredits)
		}
		if _, _, err := Resolve(tc.id, "Synthetic", nil, prices); err == nil {
			t.Fatal("disabled accepted")
		}
		if _, _, err := Resolve(tc.id, "Synthetic", allowed, nil); err == nil {
			t.Fatal("unpriced accepted")
		}
	}
	for _, id := range []string{"gpt-5-5", "GPT-5.5", "unknown"} {
		if _, _, err := Resolve(id, "Synthetic", allowed, prices); err == nil {
			t.Fatal("private alias accepted")
		}
	}
	m, s, err := Resolve("", "Synthetic", nil, nil)
	if err != nil || m.ModelID != "chatgpt" || s.Valid() {
		t.Fatal("default changed")
	}
}
