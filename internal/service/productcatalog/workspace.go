package productcatalog

import (
	"slices"
	"strconv"
	"strings"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/imagegeneration"
	"vk-ai-aggregator/internal/service/modelcontract"
	"vk-ai-aggregator/internal/service/pricingcatalog"
	"vk-ai-aggregator/internal/service/providermodels"
	"vk-ai-aggregator/internal/service/videoreference"
)

func WorkspaceCatalog(cfg WorkspaceConfig) WorkspaceModelList {
	out := WorkspaceModelList{SchemaVersion: 1, Items: []WorkspaceModel{}}
	seen := map[string]bool{}
	registry := providermodels.RuntimeRegistry()
	add := func(id, name, description string, op WorkspaceOperation, free bool) {
		if seen[id] || id == "" || name == "" {
			return
		}
		seen[id] = true
		categories := []string{"popular"}
		switch op.Kind {
		case "text":
			categories = append(categories, "text", "study-work")
		case "image":
			categories = append(categories, "images")
		case "video", "audio":
			categories = append(categories, "video-audio")
		}
		if free {
			categories = append(categories, "free")
		}
		model := WorkspaceModel{ID: id, Name: name, Description: description, Kind: op.Kind, Categories: categories, Verification: "legacy-unverified", Operations: []WorkspaceOperation{op}}
		if contract, ok := registry.Contracts[id]; ok && contract.ValidateReady() == nil {
			model.Verification, model.Version = "verified-contract", contract.Revision
			model.Categories = append([]string(nil), contract.Categories...)
			for _, sourceOp := range contract.Operations {
				if sourceOp.Kind != op.Kind || sourceOp.ID != op.ID {
					continue
				}
				model.Operations[0].Inputs = sourceOp.Inputs
				// Owned web uploads are not wired yet. Documented provider support
				// does not by itself enable an input in this product surface.
				inputs := &model.Operations[0].Inputs
				inputs.Images.Enabled, inputs.Video.Enabled, inputs.Audio.Enabled, inputs.Documents.Enabled = false, false, false, false
				if sourceOp.Text != nil && op.Text != nil {
					op.Text.ContextTokens = sourceOp.Text.ContextTokens
				}
				break
			}
		}
		model.Categories = workspacePriceCategories(model.Categories, free)
		if cfg.ImageReferenceUploads && op.Image != nil && op.Image.SupportsReferenceImage && op.Image.MaxReferenceImages > 0 {
			// Reuse the admitted runtime reference path. This adds a web transport,
			// without enabling new provider formats, models, or reference-only routes.
			input := modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Processing: "native", MaxCount: op.Image.MaxReferenceImages, MaxBytes: WebImageReferenceMaxBytes(id), MaxWidth: WebReferenceMaxDimension, MaxHeight: WebReferenceMaxDimension, Formats: []modelcontract.FileFormat{{Extension: ".png", MIME: "image/png"}, {Extension: ".jpg", MIME: "image/jpeg"}, {Extension: ".jpeg", MIME: "image/jpeg"}}}
			model.Operations[0].Inputs.Images = input
			model.Operations[0].Inputs.MaxTotalBytes = workspaceReferenceTotalBytes(id, input.MaxCount, input.MaxBytes)
		}
		if id == string(domain.VideoRouteKling26Motion) && cfg.MotionReferenceUploads && op.Video != nil {
			model.Operations[0].Inputs = op.Inputs
		}
		model.Capabilities = workspaceCapabilities(id, model.Operations[0])
		if registry.IsDEVSmokeModel(id) {
			model.Verification = "dev-smoke"
			model.Description = "Доступна для ручного тестирования на DEV. Проверка модели не завершена."
			if id == string(domain.VideoRouteSeedance20Fast) {
				model.Description = videoDescription(domain.VideoRouteSeedance20Fast)
			}
			if id == domain.NanoBanana2ModelID || id == domain.NanoBanana3ModelID {
				model.Description = "Генерация изображений по тексту и до 14 фото."
				if !model.Operations[0].Inputs.Images.Enabled {
					model.Description = "Генерация изображений только по тексту. Загрузка фото недоступна."
				}
			}
		}
		out.Items = append(out.Items, model)
	}
	resolver := imagegeneration.NewResolver(cfg.ImageModels, cfg.Pricing)
	for _, image := range cfg.ImageModels {
		image.MaxOutputCount, image.MaxReferenceImages = providermodels.ImageOperationalLimits(image.ID, image.MaxOutputCount, image.MaxReferenceImages)
		controls, ok := WorkspaceImageControls(image, resolver)
		if !ok {
			continue
		}
		inputs := unknownWorkspaceInputs()
		if cfg.ImageReferenceUploads {
			controls.SupportsReferenceImage = image.SupportsReferenceImage
			controls.MaxReferenceImages = image.MaxReferenceImages
		}
		inputs.Images.MaxCount = image.MaxReferenceImages
		add(image.ID, image.Name, "Создание изображений по текстовому описанию.", WorkspaceOperation{ID: "generate", Kind: "image", Enabled: true, Inputs: inputs, Image: &controls}, false)
	}
	for _, model := range cfg.TextModels {
		if model.ID == pricingcatalog.PresentationScriptModelID {
			continue
		}
		if model.ID != providermodels.PublicTextChatGPT && (cfg.Pricing == nil || model.EstimateCredits <= 0) {
			continue
		}
		text := WorkspaceText{EstimateCredits: model.EstimateCredits, MaxPromptBytes: model.MaxPromptBytes, MaxOutputTokens: model.MaxOutputTokens}
		add(model.ID, model.Name, "Ответы на вопросы и работа с текстом в текущем диалоге", WorkspaceOperation{ID: "reply", Kind: "text", Enabled: true, Inputs: unknownWorkspaceInputs(), Text: &text}, model.EstimateCredits == 0)
	}
	for _, route := range cfg.VideoRoutes {
		if route.Alias == string(domain.VideoRouteKling26Motion) && !cfg.MotionReferenceUploads {
			continue
		}
		if providermodels.VideoCandidateRequiresImages(route.Alias) && !cfg.ImageReferenceUploads {
			continue
		}
		controls, ok := WorkspaceVideoControls(route, cfg.Pricing)
		if !ok {
			continue
		}
		inputs := unknownWorkspaceInputs()
		if providermodels.VideoCandidateRequiresImages(route.Alias) {
			inputs.Images = modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Required: true, Processing: "native", MaxCount: 7, AllowedCounts: []int{1, 2, 3, 4, 5, 6, 7}, MaxBytes: WebReferenceMaxBytes, MaxWidth: WebReferenceMaxDimension, MaxHeight: WebReferenceMaxDimension, Formats: []modelcontract.FileFormat{{Extension: ".png", MIME: "image/png"}, {Extension: ".jpg", MIME: "image/jpeg"}, {Extension: ".jpeg", MIME: "image/jpeg"}}}
			inputs.MaxTotalBytes = 7 * WebReferenceMaxBytes
		}
		if controls.MotionControl {
			inputs.Images = modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Required: true, Processing: "native", MaxCount: 1, AllowedCounts: []int{1}, MaxBytes: WebReferenceMaxBytes, MaxWidth: WebReferenceMaxDimension, MaxHeight: WebReferenceMaxDimension, Formats: []modelcontract.FileFormat{{Extension: ".png", MIME: "image/png"}, {Extension: ".jpg", MIME: "image/jpeg"}, {Extension: ".jpeg", MIME: "image/jpeg"}}}
			inputs.Video = modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Required: true, Processing: "native", MaxCount: 1, MaxBytes: WebMotionVideoMaxBytes, MaxDurationSec: videoreference.MaxDurationSec, MaxWidth: videoreference.MaxDimension, MaxHeight: videoreference.MaxDimension, Formats: []modelcontract.FileFormat{{Extension: ".mp4", MIME: "video/mp4"}, {Extension: ".mov", MIME: "video/quicktime"}}}
			inputs.MaxTotalBytes = WebReferenceMaxBytes + WebMotionVideoMaxBytes
		}
		description := "Создание видео по текстовому описанию. Разрешения: " + strings.Join(controls.AllowedResolutions, ", ") + "."
		if controls.MotionControl {
			description = "Перенос движения из видео на персонажа с фотографии. Режимы Std и Pro."
		}
		if controls.AutomaticResolution {
			description = "Создание видео по текстовому описанию. Разрешение выбирает провайдер."
		}
		if providermodels.VideoCandidateRequiresImages(route.Alias) {
			description = "Доступна для ручного тестирования на DEV. Проверка модели не завершена."
		}
		add(route.Alias, route.Name, description, WorkspaceOperation{ID: "generate", Kind: "video", Enabled: true, Inputs: inputs, Video: &controls}, false)
	}
	if seen[providermodels.PublicTextChatGPT] {
		out.DefaultModelID = providermodels.PublicTextChatGPT
	} else if len(out.Items) > 0 {
		out.DefaultModelID = out.Items[0].ID
	}
	if cfg.IncludePendingMedia {
		for _, m := range pendingMediaWorkspaceModels() {
			if !seen[m.ID] {
				out.Items = append(out.Items, m)
			}
		}
	}
	if cfg.IncludePendingText {
		for _, m := range pendingTextWorkspaceModels() {
			if !seen[m.ID] {
				out.Items = append(out.Items, m)
			}
		}
	}
	return out
}

func workspaceReferenceTotalBytes(modelID string, count int, maxBytes int64) int64 {
	if count <= 0 || maxBytes <= 0 {
		return 0
	}
	total := int64(count) * maxBytes
	if limit := providermodels.ImageReferenceTotalByteLimit(modelID); limit > 0 && total > limit {
		return limit
	}
	return total
}

func unknownWorkspaceInputs() modelcontract.Inputs {
	u := modelcontract.Input{Support: modelcontract.Unknown}
	return modelcontract.Inputs{Images: u, Video: u, Audio: u, Documents: u}
}

// Editorial categories cannot override the authoritative price/free state.
func workspacePriceCategories(categories []string, free bool) []string {
	out := make([]string, 0, len(categories)+1)
	for _, category := range categories {
		if category != "free" {
			out = append(out, category)
		}
	}
	if free {
		out = append(out, "free")
	}
	return out
}

func WorkspaceImageControls(model imagegeneration.PublicModel, resolver imagegeneration.Resolver) (WorkspaceImage, bool) {
	out := WorkspaceImage{QualityLabel: "Разрешение", ShowOutputCount: true, PriceByQuality: map[string]int64{}, PriceByVariant: map[string]int64{}, MaxOutputCount: max(model.MaxOutputCount, 1)}
	out.MaxOutputCount, _ = providermodels.ImageOperationalLimits(model.ID, out.MaxOutputCount, model.MaxReferenceImages)
	out.ShowOutputCount = out.MaxOutputCount > 1
	out.MinPromptChars, out.MaxPromptChars = providermodels.MediaPromptLimits(model.ID)
	if model.ID == providermodels.PublicImageMidjourneyV7 {
		out.QualityLabel, out.ShowOutputCount = "Режим", false
	}
	if pricingcatalog.IsGPTImage25(model.ID) {
		out.MaxPromptBytes = domain.GPTImage25MaxPromptBytes
		out.PriceByCount = map[string]int64{}
	}
	if !model.Enabled || !model.Ready || strings.TrimSpace(model.ID) == "" || strings.TrimSpace(model.Name) == "" {
		return out, false
	}
	ratios := model.AllowedAspectRatios
	if len(ratios) == 0 {
		ratios = imagegeneration.SupportedAspectRatios()
	}
	for _, quality := range model.QualityOptions {
		for _, ratio := range ratios {
			r, err := resolver.Resolve(imagegeneration.Request{ModelID: model.ID, Quality: quality, AspectRatio: ratio})
			if err != nil || r.PricingSnapshot.InternalCredits <= 0 {
				continue
			}
			q := r.Public.ImageQuality
			if !slices.Contains(out.QualityOptions, q) {
				out.QualityOptions = append(out.QualityOptions, q)
			}
			if !slices.Contains(out.AllowedAspectRatios, ratio) {
				out.AllowedAspectRatios = append(out.AllowedAspectRatios, ratio)
			}
			out.PriceByVariant[q+":"+ratio] = r.PricingSnapshot.InternalCredits
			if out.PriceByCount != nil {
				for count := 1; count <= out.MaxOutputCount; count++ {
					batch, err := pricingcatalog.ScaleGPTImage25Quote(r.PricingSnapshot, count)
					if err != nil {
						return out, false
					}
					out.PriceByCount[q+":"+ratio+":"+strconv.Itoa(count)] = batch.InternalCredits
				}
			}
			if out.PriceByQuality[q] == 0 || r.PricingSnapshot.InternalCredits < out.PriceByQuality[q] {
				out.PriceByQuality[q] = r.PricingSnapshot.InternalCredits
			}
		}
	}
	if len(out.QualityOptions) == 0 {
		return out, false
	}
	out.DefaultQuality = out.QualityOptions[0]
	if slices.Contains(out.QualityOptions, model.DefaultQuality) {
		out.DefaultQuality = model.DefaultQuality
	}
	out.DefaultAspectRatio = workspaceImageDefaultAspect(out)
	return out, true
}

func workspaceImageDefaultAspect(controls WorkspaceImage) string {
	if controls.PriceByVariant[controls.DefaultQuality+":"+imagegeneration.DefaultAspectRatio] > 0 {
		return imagegeneration.DefaultAspectRatio
	}
	for _, ratio := range controls.AllowedAspectRatios {
		if controls.PriceByVariant[controls.DefaultQuality+":"+ratio] > 0 {
			return ratio
		}
	}
	return ""
}

func WorkspaceVideoControls(route VideoRoute, prices imagegeneration.SnapshotCatalog) (WorkspaceVideo, bool) {
	out := WorkspaceVideo{PriceByOption: map[string]int64{}, StartImage: "unsupported", EndImage: "unsupported"}
	out.MinPromptChars, out.MaxPromptChars = providermodels.MediaPromptLimits(route.Alias)
	out.AutomaticResolution = route.Alias == string(domain.VideoRouteRunwayGen45)
	if prices == nil || !WorkspaceVideoRouteSupported(route) {
		return out, false
	}
	out.MotionControl = route.Alias == string(domain.VideoRouteKling26Motion)
	if out.MotionControl {
		route.AllowedAspectRatios = []string{"auto"}
		route.DefaultAspectRatio = "auto"
		out.StartImage = "required"
	}
	out.AutomaticDuration = route.AutomaticDuration
	registered, known := providermodels.RuntimeRegistry().VideoRoute(domain.VideoRouteAlias(route.Alias))
	for _, resolution := range route.AllowedResolutions {
		// PoYo does not accept an output-resolution option for this route.
		// Retain one existing tariff key without claiming native output pixels.
		if out.AutomaticResolution && resolution != route.DefaultResolution {
			continue
		}
		if known && !slices.Contains(registered.Spec.AllowedResolutions, resolution) {
			continue
		}
		for _, duration := range route.AllowedDurationsSec {
			if known && !workspaceVideoDurationAllowed(registered.Spec, resolution, duration) {
				continue
			}
			snapshot, err := prices.Snapshot(VideoGenerationPriceKey(domain.VideoRouteAlias(route.Alias), resolution, duration))
			if err != nil || !snapshot.Valid() {
				continue
			}
			variantCount := len(out.Variants)
			for _, ratio := range route.AllowedAspectRatios {
				if known && !out.MotionControl && !slices.Contains(registered.Spec.AllowedAspectRatios, ratio) {
					continue
				}
				variant := WorkspaceVideoVariant{Resolution: resolution, DurationSec: duration, AspectRatio: ratio}
				videoExpansionOutputMetadata(route.Alias, &variant)
				out.Variants = append(out.Variants, variant)
				if !slices.Contains(out.AllowedAspectRatios, ratio) {
					out.AllowedAspectRatios = append(out.AllowedAspectRatios, ratio)
				}
			}
			if len(out.Variants) == variantCount {
				continue
			}
			if !slices.Contains(out.AllowedResolutions, resolution) {
				out.AllowedResolutions = append(out.AllowedResolutions, resolution)
			}
			if !slices.Contains(out.AllowedDurationsSec, duration) {
				out.AllowedDurationsSec = append(out.AllowedDurationsSec, duration)
			}
			out.PriceByOption[resolution+":"+strconv.Itoa(duration)] = snapshot.InternalCredits
		}
	}
	if len(out.Variants) == 0 {
		return out, false
	}
	def := out.Variants[0]
	for _, v := range out.Variants {
		if v.Resolution == route.DefaultResolution && v.DurationSec == route.DefaultDurationSec && v.AspectRatio == route.DefaultAspectRatio {
			def = v
			break
		}
	}
	out.DefaultResolution, out.DefaultDurationSec, out.DefaultAspectRatio = def.Resolution, def.DurationSec, def.AspectRatio
	return out, true
}

func videoExpansionOutputMetadata(id string, variant *WorkspaceVideoVariant) {
	switch id {
	case "gemini_omni_flash_preview", "minimax_h3_max":
		audio := true
		variant.Audio = &audio
	case "flux_3_video", "pixverse_v6", "vidu_q3_turbo", "wan_3_0_prime", "happywan":
		audio := false
		variant.Audio = &audio
	case string(domain.VideoRouteSeedance20Fast):
		if providermodels.RuntimeRegistry().IsDEVSmokeModel(id) {
			audio := false
			variant.Audio = &audio
		}
	}
	if id == "gemini_omni_flash_preview" {
		fps := 24
		variant.FPS = &fps
	}
}

// Only specifically wired reference/automatic routes extend the text-only web
// surface. Provider support alone does not expose other advanced routes.
func WorkspaceVideoRouteSupported(route VideoRoute) bool {
	if !route.Enabled {
		return false
	}
	if route.Alias == string(domain.VideoRouteKling26Motion) {
		return true
	}
	if route.RequiresStartImage || route.RequiresReferenceVideo {
		return false
	}
	if route.AutomaticDuration && route.Alias != "gemini_omni_flash_preview" {
		return false
	}
	return len(route.AllowedReferenceImageCounts) == 0 || slices.Contains(route.AllowedReferenceImageCounts, 0) || providermodels.VideoCandidateRequiresImages(route.Alias)
}

func workspaceVideoDurationAllowed(spec domain.VideoRouteSpec, resolution string, duration int) bool {
	if !slices.Contains(spec.AllowedDurationsSec, duration) {
		return false
	}
	for key, durations := range spec.ResolutionDurationsSec {
		if strings.EqualFold(strings.TrimSpace(key), strings.TrimSpace(resolution)) {
			return slices.Contains(durations, duration)
		}
	}
	return true
}
