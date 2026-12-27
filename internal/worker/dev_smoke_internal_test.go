package worker

import (
	"bytes"
	"context"
	"encoding/json"
	"image"
	"image/png"
	"testing"

	"github.com/google/uuid"
	"vk-ai-aggregator/internal/adapter/provider/apimart"
	"vk-ai-aggregator/internal/adapter/storage/memory"
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/platform/config"
	"vk-ai-aggregator/internal/service/imagegeneration"
	"vk-ai-aggregator/internal/service/musicgeneration"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/productcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
	"vk-ai-aggregator/internal/service/videorouter"
)

func TestDEVSmokePublicControlsReachAdapterWithoutNetwork(t *testing.T) {
	if err := providermodels.ConfigureDEVSmoke("development", true); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = providermodels.ConfigureDEVSmoke("development", false) })
	registry := providermodels.RuntimeRegistry()
	prices, err := pricingcatalog.NewStaticCatalog()
	if err != nil {
		t.Fatal(err)
	}
	if err := prices.AddSupplemental(registry.DEVSmokePrices()); err != nil {
		t.Fatal(err)
	}
	runtime, err := productcatalog.FromConfig(config.Config{Env: "development", FeatureDEVModelSmokeEnabled: true, FeatureVideoRouterEnabled: true, APIMartProviderEnabled: true, APIMartAPIKey: "test-key", APIMartBaseURL: "https://api.example.com"}, prices)
	if err != nil {
		t.Fatal(err)
	}
	var images []imagegeneration.PublicModel
	for _, m := range runtime.ImageModels() {
		images = append(images, imagegeneration.PublicModel{ID: m.ID, Name: m.Name, Enabled: true, Ready: true, QualityOptions: m.QualityOptions, DefaultQuality: m.DefaultQuality, MaxOutputCount: m.MaxOutputCount, AllowedAspectRatios: m.AllowedAspectRatios, SupportsReferenceImage: m.SupportsReferenceImage, MaxReferenceImages: m.MaxReferenceImages})
	}
	catalog := productcatalog.WorkspaceCatalog(productcatalog.WorkspaceConfig{ImageModels: images, VideoRoutes: runtime.VideoRoutes(), Pricing: prices, IncludePendingMedia: true, ImageReferenceUploads: true})
	owner, inputID := uuid.New(), uuid.New()
	artifacts, objects := memory.NewArtifactRepo(), memory.NewObjectStore()
	var input bytes.Buffer
	if err := png.Encode(&input, image.NewRGBA(image.Rect(0, 0, 128, 128))); err != nil {
		t.Fatal(err)
	}
	if err := artifacts.Create(context.Background(), &domain.Artifact{ID: inputID, OwnerAccountID: owner, Kind: domain.ArtifactKindInput, MediaType: domain.MediaTypeImage, Status: domain.ArtifactStatusReady, StorageBucket: "inputs", StorageKey: "reference.png", MimeType: "image/png", SizeBytes: int64(input.Len())}); err != nil {
		t.Fatal(err)
	}
	if err := objects.Put(context.Background(), "inputs", "reference.png", input.Bytes(), "image/png"); err != nil {
		t.Fatal(err)
	}
	imageResolver := imagegeneration.NewResolver(images, prices)
	adapter := apimart.New(apimart.Config{})
	providers := NewRegistry(adapter)
	providers.ConfigureProviderMediaContracts(registry.ProviderMediaContracts(providermodels.MediaContractRuntime{}), false, false)
	checkRequest := func(id string, request domain.ProviderRequest) {
		t.Helper()
		provider, err := providers.ForRequest(context.Background(), request)
		if err != nil {
			t.Fatalf("%s route: %v", id, err)
		}
		if _, err := provider.Estimate(context.Background(), request); err != nil {
			t.Fatalf("%s estimate: %v", id, err)
		}
	}
	count := 0
	seen := map[string]bool{}
	for _, m := range catalog.Items {
		if seen[m.ID] {
			t.Fatalf("duplicate model %s", m.ID)
		}
		seen[m.ID] = true
		if !registry.IsDEVSmokeModel(m.ID) {
			continue
		}
		count++
		if m.Verification != "dev-smoke" {
			t.Fatalf("incorrect verification status for %s", m.ID)
		}
		if m.Kind == "audio" {
			if m.ID == "whisper_1" {
				if len(m.Operations) != 1 || !m.Operations[0].Enabled || !m.Operations[0].Inputs.Audio.Enabled {
					t.Fatal("Whisper controls unavailable")
				}
				p, job, _ := whisperWorkerFixture(t)
				request, err := p.buildSpeechRequest(context.Background(), job, 1)
				if err != nil {
					t.Fatal(err)
				}
				checkRequest(m.ID, request)
				continue
			}
			enabled := 0
			for _, op := range m.Operations {
				if op.Enabled {
					enabled++
					if !registry.MediaCandidateRunnable(m.ID, op.ID) {
						t.Fatal("unprepared music operation enabled")
					}
				}
			}
			wantEnabled := 14
			if m.ID == "lyria_3_5" {
				wantEnabled = 1
			}
			if enabled != wantEnabled {
				t.Fatal("missing music generation")
			}
			params, quote, err := musicgeneration.Resolve(musicgeneration.Request{ModelID: m.ID, Music: domain.MusicRequest{Action: domain.MusicActionGenerate, Prompt: "Instrumental landscape"}}, registry)
			if err != nil {
				t.Fatalf("%s resolve: %v", m.ID, err)
			}
			raw, _ := json.Marshal(params)
			price, _ := json.Marshal(quote)
			p := processor{}
			request, err := p.buildMusicRequest(context.Background(), &domain.Job{ID: uuid.New(), AccountID: uuid.New(), OperationType: domain.OperationAudioMusic, Modality: domain.ModalityAudio, Params: raw, PricingSnapshot: price, CostEstimate: quote.InternalCredits}, 1)
			if err != nil {
				t.Fatalf("%s hydration: %v", m.ID, err)
			}
			checkRequest(m.ID, request)
			if m.ID != "lyria_3_5" {
				ctx := context.Background()
				jobs, tasks := memory.NewJobRepo(), memory.NewProviderTaskRepo()
				source := createMusicJobForTest(t, ctx, jobs, owner, domain.MusicActionGenerate, nil, nil)
				addSucceededMusicResult(t, ctx, jobs, source, domain.MusicResult{Tracks: []domain.MusicTrackResult{{OriginalAudioIndex: 2, DurationSec: 120}}})
				createProviderTaskForTest(t, ctx, tasks, source.ID, "music:owned-source")
				at, custom := 45.0, false
				params, quote, err := musicgeneration.Resolve(musicgeneration.Request{ModelID: m.ID,
					Music:   domain.MusicRequest{Action: domain.MusicActionExtend, Custom: &custom, GPTDescription: "Gentle ending", ContinueAtSec: &at},
					Sources: []musicgeneration.Source{{JobID: source.ID, AudioIndex: 2}}}, registry)
				if err != nil {
					t.Fatalf("%s extend resolve: %v", m.ID, err)
				}
				raw, _ := json.Marshal(params)
				price, _ := json.Marshal(quote)
				p := processor{jobs: jobs, tasks: tasks}
				request, err := p.buildMusicRequest(ctx, &domain.Job{ID: uuid.New(), AccountID: owner, OperationType: domain.OperationAudioMusic, Modality: domain.ModalityAudio, Params: raw, PricingSnapshot: price, CostEstimate: quote.InternalCredits}, 1)
				if err != nil {
					t.Fatalf("%s extend hydrate: %v", m.ID, err)
				}
				if request.Music.SourceTaskID != "music:owned-source" || request.Music.SourceAudioIndex != 2 {
					t.Fatal("continuation lost source binding")
				}
				checkRequest(m.ID, request)
			}
			continue
		}
		for _, op := range m.Operations {
			if !op.Enabled {
				t.Fatal("smoke operation disabled")
			}
			if op.Video != nil {
				for _, v := range op.Video.Variants {
					var references []uuid.UUID
					if providermodels.VideoCandidateRequiresImages(m.ID) {
						references = []uuid.UUID{inputID}
					}
					params, _ := json.Marshal(map[string]any{"prompt": "A tree in the wind", "video_route_alias": m.ID, "resolution": v.Resolution, "duration_sec": v.DurationSec, "aspect_ratio": v.AspectRatio, "reference_artifact_ids": references})
					resolved, err := runtime.VideoRouteCatalog.Resolve(context.Background(), videorouter.Request{Source: "web", Operation: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, Params: params, InputArtifactIDs: references})
					if err != nil {
						t.Fatalf("%s resolve: %v", m.ID, err)
					}
					quote, err := pricingcatalog.MediaVideoCandidateQuote(m.ID, "", v.Resolution, v.DurationSec)
					if err != nil || resolved.InternalCostCredits != quote.InternalCredits {
						t.Fatalf("%s route price mismatch", m.ID)
					}
					job := &domain.Job{ID: uuid.New(), AccountID: owner, OperationType: domain.OperationVideoGenerate, Modality: domain.ModalityVideo, Params: resolved.Params, InputArtifactIDs: references}
					p := processor{artifactRepo: artifacts, objects: objects}
					request, err := p.buildRequest(context.Background(), job, 1)
					if err != nil {
						t.Fatal(err)
					}
					if _, err := adapter.Estimate(context.Background(), request); err != nil {
						t.Fatalf("%s/%s/%ds hydration: %v", m.ID, v.Resolution, v.DurationSec, err)
					}
					checkRequest(m.ID, request)
				}
			} else if op.Image != nil {
				var references []uuid.UUID
				if m.ID == domain.NanoBanana2ModelID || m.ID == domain.NanoBanana3ModelID {
					references = []uuid.UUID{inputID}
				}
				result, err := imageResolver.Resolve(imagegeneration.Request{ModelID: m.ID, Quality: op.Image.DefaultQuality, AspectRatio: "16:9", Prompt: "A tree", ReferenceCount: len(references)})
				if err != nil {
					t.Fatal(err)
				}
				w := result.Worker
				inputs := map[string]any{"prompt": "A tree", "provider": w.Provider, "model_code": w.ModelCode, "model_id": m.ID, "size": w.Size, "aspect_ratio": w.AspectRatio, "output_count": w.OutputCount, "resolution": w.Resolution, "image_quality": w.ImageQuality}
				if len(references) > 0 {
					inputs["reference_artifact_ids"] = references
				}
				params, _ := json.Marshal(inputs)
				price, _ := json.Marshal(result.PricingSnapshot)
				p := processor{artifactRepo: artifacts, objects: objects}
				r, err := p.buildRequest(context.Background(), &domain.Job{ID: uuid.New(), AccountID: owner, OperationType: domain.OperationImageGenerate, Modality: domain.ModalityImage, Params: params, PricingSnapshot: price, CostReserved: result.PricingSnapshot.InternalCredits, InputArtifactIDs: references}, 1)
				if err != nil {
					t.Fatal(err)
				}
				if len(r.InputURLs) != len(references) || len(r.ReferenceArtifactIDs) != len(references) {
					t.Fatal("references lost during job hydration")
				}
				if _, err := adapter.Estimate(context.Background(), r); err != nil {
					t.Fatalf("%s hydration: %v", m.ID, err)
				}
				checkRequest(m.ID, r)
			}
		}
	}
	if count != 36 {
		t.Fatalf("enabled candidates %d, want 36", count)
	}
}
