package apimart

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/google/uuid"
	"vk-ai-aggregator/internal/domain"
)

func expansionImageRequest(model, resolution string) domain.ProviderRequest {
	return domain.ProviderRequest{Provider: domain.ProviderAPIMart, ModelCode: model, Operation: domain.OperationImageGenerate, Modality: domain.ModalityImage, Prompt: "Synthetic landscape", Resolution: resolution, AspectRatio: "16:9", OutputCount: 1, IdempotencyKey: "image-expansion:" + model + resolution}
}

func TestImageExpansionWireAndRetry(t *testing.T) {
	for _, tc := range []struct{ model, resolution string }{
		{ModelNanoBanana2, "1K"}, {ModelNanoBanana2, "2K"}, {ModelNanoBanana2, "4K"},
		{ModelNanoBanana3, "1K"},
		{"seedream-5-0-flash", "1K"}, {"seedream-5-0-flash", "1.5K"}, {"seedream-5-0-flash", "2K"},
		{"z-image-turbo", "1K"}, {"z-image-turbo", "2K"},
		{"flux-2-max", "1MP"}, {"flux-2-max", "4MP"}, {"flux-2-flex", "2MP"}, {"flux-2-flex", "3MP"},
		{"qwen-image-3.0-pro", "1K"}, {"qwen-image-3.0-pro", "2K"},
	} {
		t.Run(tc.model+tc.resolution, func(t *testing.T) {
			r := expansionImageRequest(tc.model, tc.resolution)
			calls := 0
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
				calls++
				if q.Method != "POST" || q.URL.Path != "/v1/images/generations" || q.Header.Get("Idempotency-Key") != r.IdempotencyKey {
					t.Error("incorrect endpoint or idempotency")
				}
				var body map[string]any
				if err := json.NewDecoder(q.Body).Decode(&body); err != nil {
					t.Fatal(err)
				}
				if body["model"] != tc.model || body["resolution"] != tc.resolution || body["size"] != "16:9" || body["nsfw_check"] != true {
					t.Error("incorrect wire dimensions")
				}
				if tc.model == ModelNanoBanana3 && (body["prompt"] != r.Prompt || body["thinking_level"] != "minimal" || body["output_format"] != "jpeg" || body["background"] != "opaque") {
					t.Error("wrong single-frame generation settings")
				}
				if tc.model == "z-image-turbo" {
					if _, exists := body["n"]; exists {
						t.Error("Z-Image rejects n")
					}
				} else if body["n"] != float64(1) {
					t.Error("missing single-output bound")
				}
				for _, key := range []string{"image_urls", "width", "height", "layer_decomposition", "tools", "stream"} {
					if _, exists := body[key]; exists {
						t.Errorf("unexpected %s", key)
					}
				}
				_, _ = w.Write([]byte(`{"code":200,"data":[{"task_id":"fixture-image","status":"submitted"}]}`))
			}))
			defer srv.Close()
			p := New(Config{BaseURL: srv.URL + "/v1", HTTPClient: srv.Client()})
			estimate, err := p.Estimate(context.Background(), r)
			if err != nil {
				t.Fatal(err)
			}
			if tc.model == ModelNanoBanana3 && (!estimate.Estimated || estimate.Unknown || estimate.AmountCredits != 1) {
				t.Fatal("expected a token-based estimate for one Nano Banana 3 frame")
			}
			for i := 0; i < 2; i++ {
				if _, err := p.Submit(context.Background(), r); err != nil {
					t.Fatal(err)
				}
			}
			if calls != 1 {
				t.Fatalf("duplicate submit: %d", calls)
			}
		})
	}
}

func TestNanoBananaRoutesSendOwnedPNGAndJPEGReferences(t *testing.T) {
	for _, spec := range []struct{ model, resolution, precision, outputFormat string }{
		{ModelNanoBanana2, "4K", "", ""},
		{ModelNanoBanana3, "1K", "high", "jpeg"},
	} {
		t.Run(spec.model, func(t *testing.T) {
			testNanoBananaReferences(t, spec.model, spec.resolution, spec.precision, spec.outputFormat)
		})
	}
}

func testNanoBananaReferences(t *testing.T, model, resolution, precision, outputFormat string) {
	t.Helper()
	picture := image.NewRGBA(image.Rect(0, 0, 128, 128))
	var pngData, jpegData bytes.Buffer
	if err := png.Encode(&pngData, picture); err != nil {
		t.Fatal(err)
	}
	if err := jpeg.Encode(&jpegData, picture, nil); err != nil {
		t.Fatal(err)
	}
	r := expansionImageRequest(model, resolution)
	r.AspectRatio = "3:4"
	r.ReferenceArtifactIDs = []uuid.UUID{uuid.New(), uuid.New()}
	r.InputURLs = []string{
		"data:image/png;base64," + base64.StdEncoding.EncodeToString(pngData.Bytes()),
		"data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(jpegData.Bytes()),
	}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, q *http.Request) {
		if q.Method != "POST" || q.URL.Path != "/v1/images/generations" {
			t.Error("incorrect provider endpoint")
		}
		var body struct {
			Model           string   `json:"model"`
			Resolution      string   `json:"resolution"`
			Size            string   `json:"size"`
			ImageURLs       []string `json:"image_urls"`
			MediaResolution string   `json:"media_resolution"`
			OutputFormat    string   `json:"output_format"`
		}
		if err := json.NewDecoder(q.Body).Decode(&body); err != nil {
			t.Error(err)
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		if body.Model != model || body.Resolution != resolution || body.Size != "3:4" || !slices.Equal(body.ImageURLs, r.InputURLs) || body.MediaResolution != precision || body.OutputFormat != outputFormat {
			t.Error("incorrect provider request for Nano Banana references")
		}
		_, _ = w.Write([]byte(`{"code":200,"data":[{"task_id":"fixture-image","status":"submitted"}]}`))
	}))
	defer srv.Close()
	p := New(Config{BaseURL: srv.URL + "/v1", HTTPClient: srv.Client()})
	if _, err := p.Submit(context.Background(), r); err != nil {
		t.Fatal(err)
	}
	for _, invalid := range []domain.ProviderRequest{
		{InputURLs: r.InputURLs, ReferenceArtifactIDs: r.ReferenceArtifactIDs[:1]},
		{InputURLs: []string{"https://example.test/image.png"}, ReferenceArtifactIDs: r.ReferenceArtifactIDs[:1]},
		{InputURLs: slices.Repeat(r.InputURLs[:1], 15), ReferenceArtifactIDs: make([]uuid.UUID, 15)},
	} {
		request := r
		request.InputURLs, request.ReferenceArtifactIDs = invalid.InputURLs, invalid.ReferenceArtifactIDs
		if _, err := p.Estimate(context.Background(), request); err == nil {
			t.Fatal("invalid reference input accepted")
		}
	}
}

func TestNanoBanana2ReferenceFileSizeBoundary(t *testing.T) {
	r := expansionImageRequest(ModelNanoBanana2, "1K")
	r.ReferenceArtifactIDs = []uuid.UUID{uuid.New()}
	data := make([]byte, domain.NanoBanana2APIMartReferenceBytes+1)
	copy(data, []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'})
	r.InputURLs = []string{"data:image/png;base64," + base64.StdEncoding.EncodeToString(data[:len(data)-1])}
	if _, err := buildImageExpansionBody(r); err != nil {
		t.Fatal(err)
	}
	r.InputURLs[0] = "data:image/png;base64," + base64.StdEncoding.EncodeToString(data)
	if _, err := buildImageExpansionBody(r); err == nil {
		t.Fatal("reference above 10 MB accepted")
	}
}

func TestImageExpansionRejectsUnpricedInputsBeforeHTTP(t *testing.T) {
	for _, model := range []string{ModelNanoBanana3, "seedream-5-0-flash", "z-image-turbo", "flux-2-max", "flux-2-flex", "qwen-image-3.0-pro"} {
		quality := "1K"
		if strings.HasPrefix(model, "flux-") {
			quality = "1MP"
		}
		for _, change := range []func(*domain.ProviderRequest){
			func(r *domain.ProviderRequest) { r.Resolution = "4K" },
			func(r *domain.ProviderRequest) { r.Params = json.RawMessage(`{"google_search":true}`) },
			func(r *domain.ProviderRequest) { r.Params = json.RawMessage(`{"task":"svg"}`) },
			func(r *domain.ProviderRequest) { r.Size = "2048x2048" },
			func(r *domain.ProviderRequest) { r.OutputCount = 2 },
			func(r *domain.ProviderRequest) { r.InputURLs = []string{"https://example.com/image.png"} },
			func(r *domain.ProviderRequest) { r.Params = json.RawMessage(`{"resolution":"4K"}`) },
			func(r *domain.ProviderRequest) { r.Params = json.RawMessage(`{"layer_decomposition":true}`) },
			func(r *domain.ProviderRequest) { r.Params = json.RawMessage(`{"prompt_extend":true}`) },
			func(r *domain.ProviderRequest) { r.Params = json.RawMessage(`{"width":2048,"height":2048}`) },
			func(r *domain.ProviderRequest) { r.Prompt = "" },
			func(r *domain.ProviderRequest) { r.Operation = domain.OperationTextGenerate },
		} {
			r := expansionImageRequest(model, quality)
			change(&r)
			calls := 0
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { calls++; w.WriteHeader(500) }))
			p := New(Config{BaseURL: srv.URL + "/v1", HTTPClient: srv.Client()})
			if _, err := p.Submit(context.Background(), r); err == nil {
				t.Errorf("%s accepted invalid input", model)
			}
			if _, err := p.Estimate(context.Background(), r); err == nil {
				t.Errorf("%s priced invalid input", model)
			}
			srv.Close()
			if calls != 0 {
				t.Fatal("invalid input reached network")
			}
		}
	}
	r := expansionImageRequest("z-image-turbo", "1K")
	r.Prompt = strings.Repeat("я", 800)
	if _, err := buildNextVisualBody(r); err != nil {
		t.Fatal(err)
	}
	r.Prompt += "я"
	if _, err := buildNextVisualBody(r); err == nil {
		t.Fatal("801-character Z-Image prompt accepted")
	}
}
