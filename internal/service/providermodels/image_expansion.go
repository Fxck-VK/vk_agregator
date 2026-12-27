package providermodels

import "vk-ai-aggregator/internal/domain"

const imageExpansionCheckedAt = "2026-09-30"

func imageExpansionCandidates() []MediaCandidate {
	ratios := []string{"1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"}
	// Native capabilities are broader than the product options exposed here.
	bananaAPI := ImageCapabilities{
		Images:         inputCapability(Supported, integer(domain.NanoBanana3MaxReferenceImages), "png", "jpg", "jpeg", "webp"),
		AspectRatios:   []string{"1:1", "1:4", "1:8", "2:3", "3:2", "3:4", "4:1", "4:3", "4:5", "5:4", "8:1", "9:16", "16:9", "21:9", "auto"},
		Resolutions:    []string{"1K", "2K", "4K", "8K"},
		MaxOutputCount: integer(4),
	}
	bananaApp := ImageCapabilities{
		Images:         inputCapability(Supported, integer(domain.NanoBanana3MaxReferenceImages), "png", "jpg", "jpeg"),
		AspectRatios:   append([]string(nil), ratios...),
		Resolutions:    []string{"1K"},
		MaxOutputCount: integer(1),
	}
	banana2App := ImageCapabilities{
		Images:         inputCapability(Supported, integer(domain.NanoBanana2MaxReferenceImages), "png", "jpg", "jpeg"),
		AspectRatios:   append([]string(nil), defaultImageAspectRatios...),
		Resolutions:    []string{"1K", "2K", "4K"},
		MaxOutputCount: integer(1),
	}
	banana2API := banana2App
	banana2API.Images = inputCapability(Supported, integer(domain.NanoBanana2MaxReferenceImages), "png", "jpg", "jpeg", "webp")
	banana2API.AspectRatios = append(append([]string(nil), banana2App.AspectRatios...), "1:4", "4:1", "1:8", "8:1", "auto")
	banana2API.Resolutions = []string{"0.5K", "1K", "2K", "4K"}
	out := []MediaCandidate{{
		PublicID: domain.NanoBanana2ModelID, Name: "Nano Banana 2", Kind: "image", Provider: domain.ProviderAPIMart,
		ModelCode: domain.NanoBanana2APIMartModelID, Documentation: "https://docs.apimart.ai/en/api-reference/images/gemini-3.1-flash/generation", CheckedAt: "2026-12-27",
		Capabilities: ModelCapabilities{SchemaVersion: 1,
			API:         CapabilityProfile{Image: &banana2API, Notes: []string{"До 14 фото по 10 МБ. На маршруте Ext пропорции 1:4, 4:1, 1:8 и 8:1 доступны только в 1K."}},
			Application: CapabilityProfile{Image: &banana2App, Notes: []string{"Ручная проверка на DEV. До 14 фото PNG/JPEG по 10 МБ, один результат в 1K, 2K или 4K."}},
		},
	}, {
		PublicID: domain.NanoBanana3ModelID, Name: "Nano Banana 3", Kind: "image", Provider: domain.ProviderAPIMart,
		ModelCode: domain.NanoBanana3ProviderModelID, Documentation: "https://apimart.ai/model/nano-banana-3", CheckedAt: "2026-12-27",
		Capabilities: ModelCapabilities{SchemaVersion: 1,
			API:         CapabilityProfile{Image: &bananaAPI, Notes: []string{"Обычная генерация, до 4 изображений в 1K–4K, одно в 8K. До 14 референсов, до 20 МБ каждый и 64 МБ суммарно. Стоимость зависит от токенов."}},
			Application: CapabilityProfile{Image: &bananaApp, Notes: []string{"Ручная проверка на DEV. Один кадр JPEG 1K, до 14 фото PNG/JPEG."}},
		},
	}}
	for _, spec := range []struct {
		id, name, native, path string
		resolutions            []string
		refs, outputs          int
		formats                []string
		note                   string
	}{
		{"seedream_5_0_flash", "Seedream 5.0 Flash", "seedream-5-0-flash", "seedream-5-0-flash", []string{"1K", "1.5K", "2K"}, 10, 1, []string{"jpeg", "png", "webp", "bmp", "tiff", "gif", "heic", "heif"}, "Референс до 30 МБ и 36 МП. API также поддерживает точные пиксели, прозрачность и разложение на слои отдельными режимами. Тариф сайта расходится с документацией: предварительная цена рассчитана по верхнему документированному тарифу."},
		{"z_image_turbo", "Z-Image Turbo", "z-image-turbo", "z-image-turbo", []string{"1K", "2K"}, 0, 1, nil, "Промпт до 800 символов; ровно одно изображение. Параметр n не поддерживается. Перезапись промпта оплачивается отдельно."},
		{"flux_2_max", "FLUX.2 Max", "flux-2-max", "flux-2", []string{"1MP", "2MP", "3MP", "4MP"}, 8, 1, nil, "До 8 референсов; выход до 4 МП, выход вместе с референсами до 9 МП. МП не равны уровням 1K/2K/4K. Форматы входных файлов в документации не перечислены."},
		{"flux_2_flex", "FLUX.2 Flex", "flux-2-flex", "flux-2", []string{"1MP", "2MP", "3MP", "4MP"}, 8, 1, nil, "До 8 референсов; выход до 4 МП, выход вместе с референсами до 9 МП. API допускает steps 1–50 и guidance 1.5–10. Форматы входных файлов в документации не перечислены."},
		{"qwen_image_3_pro", "Qwen Image 3.0 Pro", "qwen-image-3.0-pro", "qwen-image-3.0", []string{"1K", "2K"}, 3, 6, []string{"jpg", "jpeg", "png", "bmp", "tiff", "webp", "gif"}, "До 3 референсов по 10 МБ; промпт до примерно 4500 токенов. API поддерживает 1–6 результатов, негативный промпт и перезапись. Стоимость референсов на сайте расходится с документацией; загрузка выключена."},
	} {
		api := ImageCapabilities{Images: noInput(), AspectRatios: append([]string(nil), ratios...), Resolutions: spec.resolutions, MaxOutputCount: integer(spec.outputs)}
		if spec.refs > 0 {
			api.Images = inputCapability(Supported, integer(spec.refs), spec.formats...)
		}
		if spec.id == "seedream_5_0_flash" {
			api.AspectRatios = append(api.AspectRatios, "2:1", "1:2", "21:9")
		}
		if spec.id == "flux_2_max" || spec.id == "flux_2_flex" {
			api.AspectRatios = append(api.AspectRatios, "21:9", "9:21")
		}
		app := api
		app.Images = noInput()
		app.MaxOutputCount = integer(1)
		app.AspectRatios = append([]string(nil), api.AspectRatios...)
		if spec.id == "seedream_5_0_flash" || spec.id == "flux_2_max" || spec.id == "flux_2_flex" {
			api.AspectRatios = append(api.AspectRatios, "auto")
		}
		out = append(out, MediaCandidate{PublicID: spec.id, Name: spec.name, Kind: "image", Provider: domain.ProviderAPIMart, ModelCode: spec.native, Documentation: apimartDocsBase + "images/" + spec.path + "/generation", CheckedAt: imageExpansionCheckedAt, Capabilities: ModelCapabilities{SchemaVersion: 1, API: CapabilityProfile{Image: &api, Notes: []string{spec.note}}, Application: CapabilityProfile{Image: &app, Notes: []string{"Подготовлена генерация одного изображения по тексту с выбранными пропорциями и разрешением. Референсы, точные пиксели, слои и настройка перезаписи выключены. Реальный результат ещё не проверен."}}}})
	}
	return out
}

func ImageCandidateQualities(c MediaCandidate) []string {
	if c.Capabilities.Application.Image != nil && len(c.Capabilities.Application.Image.Resolutions) > 0 {
		return append([]string(nil), c.Capabilities.Application.Image.Resolutions...)
	}
	return []string{"standard"}
}

func imageExpansionRoute(provider domain.ProviderName, model string) bool {
	if provider != domain.ProviderAPIMart {
		return false
	}
	for _, c := range imageExpansionCandidates() {
		if c.ModelCode == model {
			return true
		}
	}
	return false
}
