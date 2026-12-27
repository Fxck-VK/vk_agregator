package productcatalog

import (
	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/providermodels"
)

// Public capability descriptions follow the same priced controls as submission.
// Native support never enables uploads or controls on the web surface.
func workspaceCapabilities(id string, op WorkspaceOperation) *providermodels.ModelCapabilities {
	useCandidate := true
	if id == domain.NanoBanana2ModelID || id == string(domain.VideoRouteSeedance20Fast) && op.Enabled {
		useCandidate = providermodels.RuntimeRegistry().IsDEVSmokeModel(id)
	}
	if c, ok := providermodels.MediaCandidateByID(id); ok && useCandidate {
		if (id == domain.NanoBanana2ModelID || id == domain.NanoBanana3ModelID) && !op.Inputs.Images.Enabled {
			zero := 0
			c.Capabilities.Application.Image.Images = providermodels.InputCapability{Support: providermodels.Unsupported, Extensions: []string{}, MaxCount: &zero}
			c.Capabilities.Application.Notes = []string{"В этом режиме загрузка фото недоступна."}
		}
		if id == "whisper_1" && op.Enabled && op.Inputs.Audio.Enabled && c.Capabilities.Application.Audio != nil {
			maximum := 1
			c.Capabilities.Application.Audio.Audio = providermodels.InputCapability{Support: providermodels.Supported, MaxCount: &maximum, Extensions: []string{"mp3", "wav"}}
			c.Capabilities.Application.Notes = []string{"Собственные MP3/WAV до 25 МБ и 8 минут; ручное тестирование на DEV."}
		}
		if providermodels.IsVideoExpansion(id) && op.Kind == "video" && op.Enabled && c.Capabilities.Application.Video != nil {
			app := c.Capabilities.Application.Video
			c.Capabilities.Application.Notes = []string{"Доступна для ручного тестирования на DEV; проверка результатов ещё не завершена."}
			if op.Inputs.Images.Enabled {
				maximum := op.Inputs.Images.MaxCount
				app.Images = providermodels.InputCapability{Support: providermodels.Supported, MaxCount: &maximum, Extensions: []string{"png", "jpg", "jpeg"}}
				app.AllowedImageCounts = append([]int(nil), op.Inputs.Images.AllowedCounts...)
				c.Capabilities.Application.Notes = append(c.Capabilities.Application.Notes, "Нужны 1–7 фото PNG/JPEG до 20 МиБ, от 128 до 4096 пикселей по стороне, пропорции 1:4–4:1.")
			}
		}
		return &c.Capabilities
	}
	switch op.Kind {
	case "text":
		return providermodels.Capabilities(id)
	case "image":
		if op.Image == nil {
			return nil
		}
		surface := "web"
		if op.Inputs.Images.Enabled {
			surface = "web-references"
		}
		c := providermodels.ImageCapabilitiesForSurface(id, surface, op.Image.QualityOptions)
		if c != nil {
			maximum := op.Image.MaxOutputCount
			c.Application.Image.MaxOutputCount = &maximum
			c.Application.Image.AspectRatios = append([]string(nil), op.Image.AllowedAspectRatios...)
		}
		return c
	case "video":
		if op.Video == nil {
			return nil
		}
		c := providermodels.VideoCapabilitiesForOptions(id, op.Video.AllowedDurationsSec, op.Video.AllowedResolutions)
		if c != nil {
			if id == string(domain.VideoRouteKling26Motion) && op.Video.MotionControl && op.Inputs.Images.Enabled && op.Inputs.Video.Enabled {
				c.Application.Notes = []string{"На DEV нужны одно фото PNG/JPEG до 20 МиБ и одно видео MP4/MOV до 48 МиБ. По фото: 3–10 секунд; по видео: 3–30. Длительность и стоимость проверяет сервер."}
				return c
			}
			v := c.Application.Video
			zero := 0
			v.Images = providermodels.InputCapability{Support: providermodels.Unsupported, Extensions: []string{}, MaxCount: &zero}
			v.Videos = providermodels.InputCapability{Support: providermodels.Unsupported, Extensions: []string{}, MaxCount: &zero}
			v.AllowedImageCounts = []int{0}
			v.StartFrame, v.EndFrame = "unsupported", "unsupported"
			v.AspectRatios = append([]string(nil), op.Video.AllowedAspectRatios...)
			v.Audio.Selectable = false
			if v.Audio.Mode == "optional" {
				v.Audio.Mode = "unknown"
			}
			c.Application.Notes = append(c.Application.Notes, "На сайте видеозапрос принимает только текст. Загрузка референсов и переключатель звука ещё не подключены.")
		}
		return c
	default:
		return nil
	}
}
