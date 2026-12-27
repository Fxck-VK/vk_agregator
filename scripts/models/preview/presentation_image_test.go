package main

import (
	"testing"
	"vk-ai-aggregator/internal/service/productcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
)

func TestPresentationPreviewUsesOnlyTheBoundedDEVModel(t *testing.T) {
	list, err := productcatalog.WorkspacePreviewCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if err = includePresentationPreview(&list); err != nil {
		t.Fatal(err)
	}
	if providermodels.RuntimeRegistry().IsDEVSmokeModel("nano_banana_3") {
		t.Fatal("preview leaked into runtime")
	}
	n := 0
	for _, item := range list.Items {
		if item.Verification != "dev-smoke" {
			continue
		}
		n++
		if item.ID != "nano_banana_3" || len(item.Operations) != 1 || !item.Operations[0].Enabled {
			t.Fatal("unexpected preview operation")
		}
		image := item.Operations[0].Image
		if image == nil || image.MaxOutputCount != 1 || image.SupportsReferenceImage || len(image.QualityOptions) != 1 || image.DefaultQuality != "1K" || image.PriceByVariant["1K:16:9"] != 20 {
			t.Fatal("unexpected DEV image quote")
		}
	}
	if n != 1 {
		t.Fatalf("got %d preview candidates", n)
	}
}
