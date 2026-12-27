package pricingcatalog

import "testing"

func TestImageExpansionResolutionPrices(t *testing.T) {
	for _, tc := range []struct {
		id, quality    string
		floor, credits int64
	}{
		{"nano_banana_3", "1K", 28_678, 20},
		{"seedream_5_0_flash", "1K", 45000, 30}, {"seedream_5_0_flash", "1.5K", 45000, 30}, {"seedream_5_0_flash", "2K", 90000, 55},
		{"z_image_turbo", "1K", 10000, 10}, {"z_image_turbo", "2K", 10000, 10},
		{"flux_2_max", "1MP", 56000, 35}, {"flux_2_max", "2MP", 80000, 50}, {"flux_2_max", "3MP", 104000, 65}, {"flux_2_max", "4MP", 128000, 80},
		{"flux_2_flex", "1MP", 40000, 25}, {"flux_2_flex", "2MP", 80000, 50}, {"flux_2_flex", "3MP", 120000, 75}, {"flux_2_flex", "4MP", 160000, 100},
		{"qwen_image_3_pro", "1K", 28572, 30}, {"qwen_image_3_pro", "2K", 57144, 30},
	} {
		q, err := ImageCandidateQualityQuote(tc.id, tc.quality)
		if err != nil {
			t.Fatal(err)
		}
		if q.Floor.Amount != tc.floor || q.InternalCredits != tc.credits || q.ImageOutputCount != 1 {
			t.Errorf("%s %s floor=%d credits=%d", tc.id, tc.quality, q.Floor.Amount, q.InternalCredits)
		}
		if _, err := QuoteAPIMartImage(q, "16:9", 0); err != nil {
			t.Fatal(err)
		}
		if _, err := QuoteAPIMartImage(q, "16:9", 1); (err == nil) != (tc.id == "nano_banana_3") {
			t.Errorf("%s %s unexpected reference quote error: %v", tc.id, tc.quality, err)
		}
		q.Floor.Amount++
		if _, err := QuoteAPIMartImage(q, "16:9", 0); err == nil {
			t.Fatal("mutated floor accepted")
		}
		if _, err := ImageCandidateQualityQuote(tc.id, "4K"); err == nil {
			t.Fatal("unsupported quality priced")
		}
	}
}

func TestNanoBanana3ReferencePricing(t *testing.T) {
	base, err := ImageCandidateQualityQuote("nano_banana_3", "1K")
	if err != nil || base.Floor.Amount != 28_678 || base.InternalCredits != 20 {
		t.Fatalf("base quote: %+v, %v", base, err)
	}
	for _, count := range []int{1, 14} {
		q, err := QuoteAPIMartImage(base, "9:16", count)
		if err != nil || !q.Valid() || q.ImageReferenceCount != count || q.Floor.Amount != 28_678+1680*int64(count) {
			t.Fatalf("quote for %d references: %+v, %v", count, q, err)
		}
	}
	if _, err := QuoteAPIMartImage(base, "9:16", 15); err == nil {
		t.Fatal("quote accepted more than 14 references")
	}
}
