package providermodels

import (
	"net/url"
	"strings"

	"vk-ai-aggregator/internal/domain"
	"vk-ai-aggregator/internal/service/modelcontract"
)

const (
	mediaCandidateCheckedAt = "2026-09-16"
	apimartDocsBase         = "https://docs.apimart.ai/ru/api-reference/"
	apimartVideoEndpoint    = "POST /v1/videos/generations"
)

// MediaCandidateOperationFact is source-backed offline admission evidence for a
// pending media route. It is not a registry binding and does not enable traffic.
type MediaCandidateOperationFact struct {
	ID            string
	Kind          string
	Endpoint      string
	NativeVersion string
	SourceID      string
	InputModes    []string
	KnownLimits   []string
}

// MediaCandidateOperationFacts returns dated provider facts for pending media
// candidates. The facts intentionally keep unknown output attributes out of the
// active registry until live evidence exists.
func MediaCandidateOperationFacts(publicID string) []MediaCandidateOperationFact {
	candidate, ok := MediaCandidateByID(publicID)
	if !ok {
		return nil
	}
	if IsVideoExpansion(publicID) {
		return videoExpansionFacts(candidate)
	}
	switch publicID {
	case "happyhorse_1_0":
		return happyHorseOperationFacts(candidate.ModelCode, "happyhorse_1_0_generation", true)
	case "happyhorse_1_1":
		return happyHorseOperationFacts(candidate.ModelCode, "happyhorse_1_1_generation", false)
	case "skyreels_v4_fast", "skyreels_v4_std":
		return skyReelsOperationFacts(candidate.ModelCode)
	case "suno_v6", "suno_v6_wild", "suno_v6_mini":
		return sunoOperationFacts(sunoCandidateNativeVersion(candidate.ModelCode))
	case "wan_3_0":
		return wan30OperationFacts(candidate.ModelCode)
	case "vidu_q3_pro":
		return viduQ3ProOperationFacts(candidate.ModelCode)
	case "imagen_4_0":
		return imagen40OperationFacts(candidate.ModelCode)
	case "lyria_3_5":
		return lyria35OperationFacts()
	case "gpt_4o_mini_tts":
		return gpt4oMiniTTSOperationFacts(candidate.ModelCode)
	case "whisper_1":
		return whisper1OperationFacts(candidate.ModelCode)
	default:
		return catalogExpansionFacts(candidate)
	}
}

func buildMediaCandidateDraftContract(candidate MediaCandidate) modelcontract.Contract {
	facts := MediaCandidateOperationFacts(candidate.PublicID)
	checks := mediaCandidateDraftChecks(facts, candidate.CheckedAt)
	if candidate.PublicID == domain.NanoBanana2ModelID || candidate.PublicID == domain.NanoBanana3ModelID {
		for _, ext := range []string{".png", ".jpg", ".jpeg"} {
			checks = append(checks, modelcontract.Check{Scenario: "generate/live-input/images/" + ext, Status: "not_run", CheckedAt: candidate.CheckedAt})
		}
	}
	return modelcontract.Contract{
		SchemaVersion:   1,
		PublicID:        candidate.PublicID,
		Provider:        string(candidate.Provider),
		ProviderModelID: candidate.ModelCode,
		Revision:        candidate.CheckedAt,
		Endpoint:        mediaCandidateContractEndpoint(candidate, facts),
		Status:          "draft",
		Categories:      mediaCandidateCategories(candidate),
		Sources:         mediaCandidateSources(candidate, facts),
		Operations:      mediaCandidateOperations(candidate, facts),
		Checks:          checks,
	}
}

func wan30OperationFacts(modelCode string) []MediaCandidateOperationFact {
	return cloneOperationFacts([]MediaCandidateOperationFact{
		{ID: "text_to_video", Kind: "video", Endpoint: apimartVideoEndpoint, NativeVersion: modelCode, SourceID: "wan_3_0_generation", InputModes: []string{"prompt"}, KnownLimits: []string{"duration 2..30 seconds or -1 model-chosen", "resolution 480P/720P/1080P", "size 16:9/4:3/1:1/3:4/9:16/adaptive", "audio true/false does not change price"}},
		{ID: "frame_video", Kind: "video", Endpoint: apimartVideoEndpoint, NativeVersion: modelCode, SourceID: "wan_3_0_generation", InputModes: []string{"prompt optional", "first_frame", "last_frame optional"}, KnownLimits: []string{"frame family must not mix with reference family", "images JPEG/JPG/PNG/BMP/WEBP <=20MB each", "edge 240..8000px, aspect <=8:1"}},
		{ID: "reference_media_video", Kind: "video", Endpoint: apimartVideoEndpoint, NativeVersion: modelCode, SourceID: "wan_3_0_generation", InputModes: []string{"prompt optional", "reference images/video/audio/documents/link"}, KnownLimits: []string{"reference images <=10", "reference videos <=5 clips, 1..15s each, total <=15s, mp4/mov <=100MB", "reference audio <=5 clips, 1..15s each, total <=15s, wav/mp3 <=15MB", "documents <=1, <=100MB, <=50 pages"}},
	})
}

func viduQ3ProOperationFacts(modelCode string) []MediaCandidateOperationFact {
	return cloneOperationFacts([]MediaCandidateOperationFact{
		{ID: "text_to_video", Kind: "video", Endpoint: apimartVideoEndpoint, NativeVersion: modelCode, SourceID: "vidu_q3_pro_generation", InputModes: []string{"prompt"}, KnownLimits: []string{"prompt <=2000 chars", "duration 1..16 seconds", "resolution 540p/720p/1080p", "aspect_ratio 16:9/9:16/4:3/3:4/1:1 for text-to-video", "audio true by default"}},
		{ID: "image_to_video", Kind: "video", Endpoint: apimartVideoEndpoint, NativeVersion: modelCode, SourceID: "vidu_q3_pro_generation", InputModes: []string{"prompt optional", "image_urls exactly 1"}, KnownLimits: []string{"duration 1..16 seconds", "resolution 540p/720p/1080p", "aspect_ratio cannot be used with image_urls"}},
		{ID: "first_last_frame", Kind: "video", Endpoint: apimartVideoEndpoint, NativeVersion: modelCode, SourceID: "vidu_q3_pro_generation", InputModes: []string{"prompt optional", "image_urls exactly 2"}, KnownLimits: []string{"first image is first frame, second image is last frame", "duration 1..16 seconds", "resolution 540p/720p/1080p"}},
	})
}

func imagen40OperationFacts(modelCode string) []MediaCandidateOperationFact {
	return cloneOperationFacts([]MediaCandidateOperationFact{{
		ID:            "generate",
		Kind:          "image",
		Endpoint:      "POST /v1/images/generations",
		NativeVersion: modelCode,
		SourceID:      "imagen_4_0_generation",
		InputModes:    []string{"prompt"},
		KnownLimits:   []string{"text-to-image only", "n exactly 1", "size 1:1/4:3/3:4/16:9/9:16", "image/image_urls/mask/quality unsupported"},
	}})
}

func lyria35OperationFacts() []MediaCandidateOperationFact {
	return cloneOperationFacts([]MediaCandidateOperationFact{{
		ID:            "generate",
		Kind:          "audio",
		Endpoint:      "POST /v1/music/generations",
		NativeVersion: "lyria-3.5",
		SourceID:      "lyria_3_5_generation",
		InputModes:    []string{"sound_prompt and/or lyrics"},
		KnownLimits:   []string{"wire model flowmusic", "wire version lyria-3.5", "length 1..240 seconds", "sound_prompt and lyrics cannot both be empty", "one track per request"},
	}})
}

func gpt4oMiniTTSOperationFacts(modelCode string) []MediaCandidateOperationFact {
	return cloneOperationFacts([]MediaCandidateOperationFact{{
		ID:            "speak",
		Kind:          "audio",
		Endpoint:      "POST /v1/audio/speech",
		NativeVersion: modelCode,
		SourceID:      "gpt_4o_mini_tts_speak",
		InputModes:    []string{"input text"},
		KnownLimits:   []string{"input <=4096 chars", "voices alloy/echo/fable/onyx/nova/shimmer", "response_format wav/opus/aac/flac/pcm", "speed 0.25..4.0"},
	}})
}

func whisper1OperationFacts(modelCode string) []MediaCandidateOperationFact {
	return cloneOperationFacts([]MediaCandidateOperationFact{{
		ID:            "transcribe",
		Kind:          "text",
		Endpoint:      "POST /v1/audio/transcriptions",
		NativeVersion: modelCode,
		SourceID:      "whisper_1_transcription",
		InputModes:    []string{"multipart audio file"},
		KnownLimits:   []string{"file <=25MB", "formats mp3/mp4/mpeg/mpga/m4a/wav/webm", "response_format json/text/srt/vtt/verbose_json", "prompt <=224 tokens", "temperature 0..1"},
	}})
}

func happyHorseOperationFacts(modelCode, sourceID string, includeEdit bool) []MediaCandidateOperationFact {
	facts := []MediaCandidateOperationFact{
		{
			ID:            "text_to_video",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      sourceID,
			InputModes:    []string{"prompt"},
			KnownLimits: []string{
				"model " + modelCode,
				"duration integer 3..15 seconds",
				"resolution 720P or 1080P",
				"size 16:9, 9:16, 1:1, 4:3, 3:4",
				"seed 0..2147483647 when present",
			},
		},
		{
			ID:            "image_to_video",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      sourceID,
			InputModes:    []string{"prompt optional", "first_frame_image"},
			KnownLimits: []string{
				"first_frame_image excludes image_urls and video_url",
				"image formats JPEG/JPG/PNG/BMP/WEBP",
				"image short side >=300px, aspect 1:2.5..2.5:1, <=10MB",
				"duration integer 3..15 seconds",
				"size ignored; output aspect inherited from first frame",
			},
		},
		{
			ID:            "reference_image_to_video",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      sourceID,
			InputModes:    []string{"prompt", "image_urls 1..9"},
			KnownLimits: []string{
				"image_urls excludes first_frame_image and standalone video_url",
				"image formats JPEG/JPG/PNG/BMP/WEBP",
				"reference image short side recommended >=720p, short/long >=0.4, <=10MB each",
				"duration integer 3..15 seconds",
				"resolution 720P or 1080P",
			},
		},
	}
	if includeEdit {
		facts = append(facts, MediaCandidateOperationFact{
			ID:            "video_edit",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      sourceID,
			InputModes:    []string{"prompt", "video_url", "image_urls 0..5 optional", "audio_setting auto|origin"},
			KnownLimits: []string{
				"video_url excludes first_frame_image and may combine only with image_urls",
				"video URL only, MP4/MOV recommended H.264, 3..60 seconds, cropped to first 15 seconds upstream",
				"output duration inherits source video; duration field ignored",
				"image_urls 0..5 style references in edit mode",
				"audio_setting only for edit; auto or origin",
			},
		})
	}
	return cloneOperationFacts(facts)
}

func skyReelsOperationFacts(modelCode string) []MediaCandidateOperationFact {
	facts := []MediaCandidateOperationFact{
		{
			ID:            "text_to_video",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      "skyreels_v4_generation",
			InputModes:    []string{"prompt"},
			KnownLimits: []string{
				"model skyreels-v4-fast or skyreels-v4-std",
				"prompt <=1280 tokens",
				"duration 3..15 seconds",
				"resolution 480p, 720p, 1080p",
				"aspect_ratio 16:9, 4:3, 1:1, 9:16, 3:4",
			},
		},
		{
			ID:            "image_to_video",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      "skyreels_v4_generation",
			InputModes:    []string{"prompt", "first_frame_image optional", "end_frame_image optional", "mid_frame_images 0..6"},
			KnownLimits: []string{
				"I2V fields cannot combine with Omni ref_images/ref_videos",
				"mid_frame_images tag must start with @ and appear in prompt",
				"mid_frame_images time_stamp is -1 or 0 < time_stamp < duration",
				"image URL formats documented as jpg/jpeg/png/gif/bmp",
				"aspect_ratio ignored; output aspect inherited from image input",
			},
		},
		{
			ID:            "omni_reference_images",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      "skyreels_v4_generation",
			InputModes:    []string{"prompt", "ref_images type=image or grid"},
			KnownLimits: []string{
				"ref_images entries must share the same type",
				"type=image supports 1..3 groups with 1..5 image_urls each",
				"type=grid supports exactly one group with exactly one image_url",
				"tag must start with @ and appear in prompt",
				"Omni ref_images cannot combine with I2V fields",
			},
		},
		{
			ID:            "omni_reference_video",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      "skyreels_v4_generation",
			InputModes:    []string{"prompt", "ref_videos type=reference", "ref_images type=image optional"},
			KnownLimits: []string{
				"ref_videos max count 1",
				"video_url MP4/MOV <=15 seconds",
				"type=reference output duration follows reference video, maximum 10 seconds",
				"type=reference may combine with ref_images.type=image",
				"aspect_ratio ignored when Omni uses ref_videos",
			},
		},
		{
			ID:            "omni_extend_video",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      "skyreels_v4_generation",
			InputModes:    []string{"prompt", "ref_videos type=extend"},
			KnownLimits: []string{
				"ref_videos max count 1",
				"video_url MP4/MOV <=15 seconds",
				"type=extend cannot combine with ref_images",
				"type=extend billed by requested duration 3..15 seconds",
				"tag must start with @ and appear in prompt",
			},
		},
		{
			ID:            "omni_audio_sync",
			Kind:          "video",
			Endpoint:      apimartVideoEndpoint,
			NativeVersion: modelCode,
			SourceID:      "skyreels_v4_generation",
			InputModes:    []string{"prompt", "ref_images type=image", "audio_url"},
			KnownLimits: []string{
				"audio_url is supported only on ref_images.type=image",
				"audio_url duration <=15 seconds",
				"tag must start with @ and appear in prompt",
				"output audio/FPS are not live-verified and remain draft-only",
			},
		},
	}
	return cloneOperationFacts(facts)
}

func sunoOperationFacts(nativeVersion string) []MediaCandidateOperationFact {
	versioned := func(id, path, sourceID string, inputModes, limits []string) MediaCandidateOperationFact {
		return sunoFact(id, path, nativeVersion, sourceID, inputModes, limits)
	}
	unversioned := func(id, path, sourceID string, inputModes, limits []string) MediaCandidateOperationFact {
		return sunoFact(id, path, "", sourceID, inputModes, limits)
	}
	facts := []MediaCandidateOperationFact{
		versioned("generate", "/music/generations", "suno_generation", []string{"prompt or instrumental", "version or custom_model_id"}, []string{"version v6/v6-wild/v6-mini; custom_model_id excludes version and persona_id", "prompt <=3000 chars, lyrics <=5000 chars, style/tags <=1000 chars, title <=80 chars", "duration 10..360 seconds when present", "audio_format mp3/m4a/wav"}),
		unversioned("lyrics", "/music/generations/lyrics", "suno_lyrics", []string{"prompt"}, []string{"model suno", "nonempty prompt required", "lyrics_model classic/remi optional", "result.lyrics array; text/string lyrics fallback"}),
		versioned("inspo", "/music/generations/inspo", "suno_inspo", []string{"audio_urls 1..4", "version or custom_model_id"}, []string{"audio_urls must be public audio URLs", "version v6/v6-wild/v6-mini by candidate", "audio_format mp3/m4a/wav"}),
		versioned("sounds", "/music/generations/sounds", "suno_sounds", []string{"prompt", "version"}, []string{"prompt required", "type one-shot/loop; bpm 1..300; key sharp major/minor", "audio_format mp3/m4a/wav", "no custom_model_id, Max, variety or target duration"}),
		unversioned("upsample_tags", "/music/generations/upsampleTags", "suno_upsample_tags", []string{"tags"}, []string{"tags required", "model suno"}),
		unversioned("upload", "/music/generations/uploadTask", "suno_upload", []string{"audioFilePath"}, []string{"public HTTP(S) audio URL only", "JSON endpoint does not upload binary files", "no version or audio_format"}),
		versioned("upload_cover", "/music/generations/uploadCover", "suno_upload_cover", []string{"audio_url", "version or custom_model_id"}, []string{"single public audio_url; source shorter than 480 seconds", "explicit custom; gpt_description for false; lyrics required for custom vocals", "duration_s supported", "audio_format mp3/m4a/wav"}),
		versioned("upload_extend", "/music/generations/uploadExtend", "suno_upload_extend", []string{"audio_url", "continue_at", "version or custom_model_id"}, []string{"single public audio_url; source shorter than 480 seconds", "1 <= continue_at < inspected source duration", "duration_s supported", "audio_format mp3/m4a/wav"}),
		unversioned("create_model", "/music/generations/createModel", "suno_create_model", []string{"name", "audio_urls 6..24"}, []string{"6..24 direct public HTTP(S) audio URLs", "recommended MP3/WAV/M4A", "returns model_id for custom_model_id use"}),
		versioned("extend", "/music/generations/extend", "suno_extend", []string{"task_id", "audio_index optional", "continue_at", "version or custom_model_id"}, []string{"source task required", "continue_at required", "duration_s supported", "audio_format mp3/m4a/wav"}),
		versioned("cover", "/music/generations/coverSong", "suno_cover_song", []string{"task_id", "audio_index optional", "version or custom_model_id"}, []string{"source task required", "duration_s supported", "custom_model_id excludes version/persona_id", "audio_format mp3/m4a/wav"}),
		unversioned("remaster", "/music/generations/remaster", "suno_remaster", []string{"task_id", "audio_index optional"}, []string{"source task required", "variation_category optional", "audio_format mp3/m4a/wav"}),
		unversioned("stems", "/music/generations/stems", "suno_stems", []string{"task_id", "audio_index optional"}, []string{"source task required", "stem_type optional", "audio_format mp3/m4a/wav"}),
		unversioned("stems_all", "/music/generations/stemsAll", "suno_stems_all", []string{"task_id", "audio_index optional"}, []string{"source task required", "audio_format mp3/m4a/wav"}),
		versioned("add_vocals", "/music/generations/addVocals", "suno_add_vocals", []string{"task_id", "audio_index optional", "version or custom_model_id"}, []string{"source must be uploadTask", "vocal_gender optional", "audio_format mp3/m4a/wav", "no auto_lyrics, persona_id, instrumental or target duration"}),
		versioned("add_instrumental", "/music/generations/addInstrumental", "suno_add_instrumental", []string{"task_id", "audio_index optional", "version or custom_model_id"}, []string{"source must be uploadTask", "vocal_gender optional", "audio_format mp3/m4a/wav", "no auto_lyrics, persona_id, instrumental or target duration"}),
		versioned("add_stem", "/music/generations/addStem", "suno_add_stem", []string{"task_id", "audio_index optional", "version or custom_model_id"}, []string{"source task required", "audio_format mp3/m4a/wav"}),
		unversioned("voice", "/music/generations/createVoice", "suno_create_voice", []string{"audio_url"}, []string{"single public MP3/WAV audio_url", "returns voice_id"}),
		unversioned("persona", "/music/generations/persona", "suno_persona", []string{"task_id", "audio_index optional"}, []string{"source task required", "name/describe/styles optional", "vocal_start_s/vocal_end_s optional range"}),
		versioned("replace_section", "/music/generations/replaceMusic", "suno_replace_music", []string{"task_id", "audio_index optional", "start_s", "end_s", "version or custom_model_id"}, []string{"source task required", "start_s and end_s required", "end_s must be after start_s", "audio_format mp3/m4a/wav"}),
		unversioned("remove_section", "/music/generations/removeSection", "suno_remove_section", []string{"task_id", "audio_index optional", "start_s", "end_s"}, []string{"source task required", "start_s and end_s required", "end_s must be after start_s"}),
		unversioned("crop", "/music/generations/crop", "suno_crop", []string{"task_id", "audio_index optional", "start_s", "end_s"}, []string{"source task required", "start_s and end_s required", "end_s must be after start_s"}),
		unversioned("fade_in", "/music/generations/fadeIn", "suno_fade_in", []string{"task_id", "audio_index optional", "duration_s"}, []string{"source task required", "duration_s required"}),
		unversioned("fade_out", "/music/generations/fadeOut", "suno_fade_out", []string{"task_id", "audio_index optional", "duration_s"}, []string{"source task required", "duration_s required"}),
		unversioned("adjust_speed", "/music/generations/adjustSpeed", "suno_adjust_speed", []string{"task_id", "audio_index optional", "speed"}, []string{"source task required", "speed required and bounded 0.25..4", "keep_pitch optional"}),
		unversioned("concat", "/music/generations/concat", "suno_concat", []string{"task_id", "audio_index optional"}, []string{"source task required", "audio_format mp3/m4a/wav"}),
		versioned("mashup", "/music/generations/mashup", "suno_mashup", []string{"task_ids exactly 2", "audio_indexes optional", "version or custom_model_id"}, []string{"exactly two source tasks", "audio_indexes count must match task_ids when present", "audio_format mp3/m4a/wav"}),
		versioned("sample", "/music/generations/sample", "suno_sample", []string{"task_id", "audio_index optional", "start_s", "end_s", "version or custom_model_id"}, []string{"source must be uploadTask", "start_s and end_s required", "end_s must be after start_s", "audio_format mp3/m4a/wav"}),
		unversioned("midi", "/music/generations/midi", "suno_midi", []string{"task_id", "audio_index optional"}, []string{"source task required", "returns MIDI metadata"}),
		unversioned("aligned_lyrics", "/music/generations/alignedLyrics", "suno_aligned_lyrics", []string{"task_id", "audio_index optional"}, []string{"source task required", "returns aligned lyrics metadata"}),
		unversioned("bpm", "/music/generations/bpm", "suno_bpm", []string{"task_id", "audio_index optional"}, []string{"source task required", "returns BPM analysis"}),
		unversioned("generate_video", "/music/generations/generateMp4", "suno_generate_mp4", []string{"task_id", "audio_index optional"}, []string{"source task required", "creates music video artifact"}),
		unversioned("export", "/music/generations/download", "suno_wav", []string{"task_id", "audio_index optional", "formats or format"}, []string{"source task required", "format/formats required", "download page documents audio file export"}),
	}
	return cloneOperationFacts(facts)
}

func sunoFact(id, path, nativeVersion, sourceID string, inputModes, limits []string) MediaCandidateOperationFact {
	kind := "audio"
	switch id {
	case "lyrics", "upsample_tags", "upload", "create_model", "voice", "persona", "midi", "aligned_lyrics", "bpm":
		kind = "text"
	case "generate_video":
		kind = "video"
	}
	return MediaCandidateOperationFact{
		ID:            id,
		Kind:          kind,
		Endpoint:      "POST /v1" + path,
		NativeVersion: nativeVersion,
		SourceID:      sourceID,
		InputModes:    append([]string(nil), inputModes...),
		KnownLimits:   append([]string(nil), limits...),
	}
}

func sunoCandidateNativeVersion(modelCode string) string {
	switch strings.ToLower(strings.TrimSpace(modelCode)) {
	case "suno-v6-wild":
		return "v6-wild"
	case "suno-v6-mini":
		return "v6-mini"
	case "suno-v6":
		return "v6"
	default:
		return ""
	}
}

func mediaCandidateContractEndpoint(candidate MediaCandidate, facts []MediaCandidateOperationFact) string {
	if len(facts) == 0 {
		return ""
	}
	first := facts[0].Endpoint
	allSame := true
	for _, fact := range facts[1:] {
		if fact.Endpoint != first {
			allSame = false
			break
		}
	}
	if allSame {
		return first
	}
	if strings.HasPrefix(candidate.PublicID, "suno_") {
		return "POST /v1/music/generations/*"
	}
	return first
}

func mediaCandidateCategories(candidate MediaCandidate) []string {
	if candidate.Kind == "image" {
		return []string{"images"}
	}
	return []string{"video-audio"}
}

func mediaCandidateSources(candidate MediaCandidate, facts []MediaCandidateOperationFact) []modelcontract.Source {
	seen := map[string]bool{}
	var sources []modelcontract.Source
	addURL := func(id, url string) {
		if id == "" || url == "" || seen[id] {
			return
		}
		seen[id] = true
		sources = append(sources, modelcontract.Source{ID: id, URL: url, CheckedAt: sunoStudioSourceDate(id, candidate.CheckedAt)})
	}
	add := func(id, path string) {
		if id == "" || seen[id] {
			return
		}
		seen[id] = true
		sources = append(sources, modelcontract.Source{ID: id, URL: apimartDocsBase + path, CheckedAt: sunoStudioSourceDate(id, candidate.CheckedAt)})
	}
	if strings.HasPrefix(candidate.PublicID, "suno_") {
		add("suno_overview", "audios/suno/overview")
		addURL("suno_studio_pricing", "https://api.apimart.ai/api/pricing/model?model=suno")
	}
	for _, fact := range facts {
		if url := mediaCandidateSourceURL(fact.SourceID); url != "" {
			addURL(fact.SourceID, url)
			continue
		}
		if path := mediaCandidateSourcePath(fact.SourceID); path != "" {
			add(fact.SourceID, path)
		}
	}
	if len(sources) == 0 && strings.TrimSpace(candidate.Documentation) != "" {
		addURL("candidate_documentation", candidate.Documentation)
	}
	if candidate.PublicID == string(domain.VideoRouteSeedance20Fast) {
		addURL(candidate.PublicID+"_pricing", "https://api.apimart.ai/api/pricing/model?model="+url.QueryEscape(candidate.ModelCode))
	}
	if IsVideoExpansion(candidate.PublicID) {
		checkedAt := "2026-10-02"
		if candidate.PublicID == "happywan" {
			checkedAt = candidate.CheckedAt
		}
		sources = append(sources, modelcontract.Source{ID: candidate.PublicID + "_pricing", URL: "https://api.apimart.ai/api/pricing/model?model=" + url.QueryEscape(candidate.ModelCode), CheckedAt: checkedAt})
	}
	if candidate.PublicID == domain.NanoBanana2ModelID || candidate.PublicID == domain.NanoBanana3ModelID {
		addURL(candidate.PublicID+"_pricing", "https://api.apimart.ai/api/pricing/model?model="+url.QueryEscape(candidate.ModelCode))
	}
	if candidate.PublicID == domain.NanoBanana2ModelID {
		addURL("apimart_moderation_pricing", "https://api.apimart.ai/api/pricing/model?model=omni-moderation-latest")
	}
	return sources
}

func sunoStudioSourceDate(id, fallback string) string {
	switch id {
	case "suno_overview", "suno_lyrics", "suno_sounds", "suno_upload", "suno_upload_cover", "suno_upload_extend", "suno_cover_song", "suno_mashup", "suno_stems", "suno_stems_all", "suno_add_vocals", "suno_add_instrumental", "suno_upsample_tags", "suno_studio_pricing":
		return "2026-10-19"
	default:
		return fallback
	}
}

func mediaCandidateSourceURL(sourceID string) string {
	for _, c := range videoExpansionCandidates() {
		if sourceID == c.PublicID+"_generation" {
			return c.Documentation
		}
	}
	for _, c := range imageExpansionCandidates() {
		if sourceID == c.PublicID+"_generation" {
			return c.Documentation
		}
	}
	switch sourceID {
	case "nano_banana_generation":
		return apimartDocsBase + "images/gemini-2.5-flash/generation"
	case "grok_imagine_1_5_video_generation":
		return apimartDocsBase + "videos/grok-imagine/generation"
	case "kling_2_6_generation":
		return apimartDocsBase + "videos/kling-v2-6/generation"
	case "seedance_2_0_generation", "seedance_2_0_mini_generation":
		return apimartDocsBase + "videos/seedance-2-0/generation"
	case "video_seedance_2_0_fast_generation":
		return "https://docs.apimart.ai/en/api-reference/videos/seedance-2-0/generation"
	case "wan_3_0_generation":
		return "https://docs.apimart.ai/ru/api-reference/videos/wan3.0-video/generation"
	case "vidu_q3_pro_generation":
		return "https://docs.apimart.ai/ru/api-reference/videos/vidu-q3-pro/generation"
	case "imagen_4_0_generation":
		return "https://docs.apimart.ai/en/api-reference/images/imagen-4.0-apimart/generation"
	case "lyria_3_5_generation":
		return "https://docs.apimart.ai/en/api-reference/audios/flow-music/music-lyria-3-5"
	case "gpt_4o_mini_tts_speak":
		return "https://docs.apimart.ai/en/api-reference/audios/tts"
	case "whisper_1_transcription":
		return "https://docs.apimart.ai/ru/api-reference/audios/whisper-1"
	default:
		return ""
	}
}

func mediaCandidateSourcePath(sourceID string) string {
	switch sourceID {
	case "happyhorse_1_0_generation":
		return "videos/happyhorse-1.0/generation"
	case "happyhorse_1_1_generation":
		return "videos/happyhorse-1.1/generation"
	case "skyreels_v4_generation":
		return "videos/skyreels-v4/generation"
	case "suno_generation":
		return "audios/suno/generation"
	case "suno_lyrics":
		return "audios/suno/lyrics"
	case "suno_inspo":
		return "audios/suno/inspo"
	case "suno_sounds":
		return "audios/suno/sounds"
	case "suno_upsample_tags":
		return "audios/suno/upsample-tags"
	case "suno_upload":
		return "audios/suno/upload"
	case "suno_upload_cover":
		return "audios/suno/upload-cover"
	case "suno_upload_extend":
		return "audios/suno/upload-extend"
	case "suno_create_model":
		return "audios/suno/create-model"
	case "suno_extend":
		return "audios/suno/extend"
	case "suno_cover_song":
		return "audios/suno/cover-song"
	case "suno_remaster":
		return "audios/suno/remaster"
	case "suno_stems":
		return "audios/suno/stems"
	case "suno_stems_all":
		return "audios/suno/stems-all"
	case "suno_add_vocals":
		return "audios/suno/add-vocals"
	case "suno_add_instrumental":
		return "audios/suno/add-instrumental"
	case "suno_add_stem":
		return "audios/suno/add-stem"
	case "suno_create_voice":
		return "audios/suno/create-voice"
	case "suno_persona":
		return "audios/suno/persona"
	case "suno_replace_music":
		return "audios/suno/replace-music"
	case "suno_remove_section":
		return "audios/suno/remove-section"
	case "suno_crop":
		return "audios/suno/crop"
	case "suno_fade_in":
		return "audios/suno/fade-in"
	case "suno_fade_out":
		return "audios/suno/fade-out"
	case "suno_adjust_speed":
		return "audios/suno/adjust-speed"
	case "suno_concat":
		return "audios/suno/concat"
	case "suno_mashup":
		return "audios/suno/mashup"
	case "suno_sample":
		return "audios/suno/sample"
	case "suno_midi":
		return "audios/suno/midi"
	case "suno_aligned_lyrics":
		return "audios/suno/aligned-lyrics"
	case "suno_bpm":
		return "audios/suno/bpm"
	case "suno_generate_mp4":
		return "audios/suno/generate-mp4"
	case "suno_wav":
		return "audios/suno/wav"
	default:
		return ""
	}
}

func mediaCandidateOperations(candidate MediaCandidate, facts []MediaCandidateOperationFact) []modelcontract.Operation {
	ops := make([]modelcontract.Operation, 0, len(facts))
	for _, fact := range facts {
		switch candidate.Kind {
		case "video":
			ops = append(ops, mediaCandidateVideoOperation(candidate, fact))
		case "image":
			ops = append(ops, mediaCandidateImageOperation(candidate, fact))
		case "audio":
			ops = append(ops, mediaCandidateAudioOperation(candidate, fact))
		}
	}
	return ops
}

func mediaCandidateImageOperation(candidate MediaCandidate, fact MediaCandidateOperationFact) modelcontract.Operation {
	inputs := explicitUnsupportedInputs()
	if candidate.PublicID == domain.NanoBanana2ModelID || candidate.PublicID == domain.NanoBanana3ModelID {
		formats := []modelcontract.FileFormat{{Extension: ".png", MIME: "image/png"}, {Extension: ".jpg", MIME: "image/jpeg"}, {Extension: ".jpeg", MIME: "image/jpeg"}}
		inputs.Images = enabledImageInput(false, domain.NanoBanana3MaxReferenceImages, nil, formats, domain.NanoBanana3MaxReferenceBytes)
		inputs.Images.MaxWidth, inputs.Images.MaxHeight = 4096, 4096
		inputs.MaxTotalBytes = domain.NanoBanana3MaxTotalReferenceBytes
		if candidate.PublicID == domain.NanoBanana2ModelID {
			inputs.Images.MaxCount = domain.NanoBanana2MaxReferenceImages
			inputs.Images.MaxBytes = domain.NanoBanana2APIMartReferenceBytes
			inputs.MaxTotalBytes = int64(inputs.Images.MaxCount) * inputs.Images.MaxBytes
		}
	}
	image := candidate.Capabilities.Application.Image
	variants := make([]modelcontract.ImageVariant, 0, len(image.AspectRatios))
	defaultVariant := 0
	resolutions := image.Resolutions
	if len(resolutions) == 0 {
		resolutions = []string{""}
	}
	for index, resolution := range resolutions {
		for _, ratio := range image.AspectRatios {
			if index == 0 && ratio == "16:9" {
				defaultVariant = len(variants)
			}
			variants = append(variants, modelcontract.ImageVariant{AspectRatio: ratio, Resolution: resolution})
		}
	}
	return modelcontract.Operation{
		ID:     fact.ID,
		Kind:   "image",
		Inputs: inputs,
		Image: &modelcontract.ImageOutput{
			Variants:       variants,
			DefaultVariant: defaultVariant,
			MaxOutputCount: 1,
			Mask:           "unsupported",
		},
	}
}

func mediaCandidateVideoOperation(candidate MediaCandidate, fact MediaCandidateOperationFact) modelcontract.Operation {
	if IsVideoExpansion(candidate.PublicID) {
		return videoExpansionDraftOperation(candidate, fact)
	}
	inputs := explicitUnsupportedInputs()
	variants := mediaCandidateVideoVariants(candidate.ModelCode, fact.ID)
	startImage := "unsupported"
	endImage := "unsupported"
	switch candidate.PublicID {
	case "happyhorse_1_0", "happyhorse_1_1":
		switch fact.ID {
		case "image_to_video":
			inputs.Images = enabledImageInput(true, 1, []int{1}, happyHorseImageFormats(), 10<<20)
			inputs.MaxTotalBytes = 10 << 20
			startImage = "required"
		case "reference_image_to_video":
			inputs.Images = enabledImageInput(true, 9, integerRange(1, 9), happyHorseImageFormats(), 10<<20)
			inputs.MaxTotalBytes = 90 << 20
		case "video_edit":
			inputs.Video = enabledVideoInput(true, 1, []int{1}, videoMP4MOVFormats(), 100<<20, 60)
			inputs.Images = enabledImageInput(false, 5, integerRange(0, 5), happyHorseImageFormats(), 10<<20)
			inputs.MaxTotalBytes = 150 << 20
		}
	case "skyreels_v4_fast", "skyreels_v4_std":
		switch fact.ID {
		case "image_to_video":
			inputs.Images = enabledImageInput(true, 8, integerRange(1, 8), skyReelsImageFormats(), 0)
			startImage = "optional"
			endImage = "optional"
		case "omni_reference_images":
			inputs.Images = enabledImageInput(true, 15, integerRange(1, 15), skyReelsImageFormats(), 0)
		case "omni_reference_video":
			inputs.Video = enabledVideoInput(true, 1, []int{1}, videoMP4MOVFormats(), 0, 15)
			inputs.Images = enabledImageInput(false, 15, integerRange(0, 15), skyReelsImageFormats(), 0)
		case "omni_extend_video":
			inputs.Video = enabledVideoInput(true, 1, []int{1}, videoMP4MOVFormats(), 0, 15)
		case "omni_audio_sync":
			inputs.Images = enabledImageInput(true, 15, integerRange(1, 15), skyReelsImageFormats(), 0)
			inputs.Audio = modelcontract.Input{Support: modelcontract.Unknown}
		}
	case "wan_3_0":
		switch fact.ID {
		case "frame_video":
			inputs.Images = enabledImageInput(true, 2, []int{1, 2}, wanImageFormats(), 20<<20)
			inputs.MaxTotalBytes = 40 << 20
			startImage = "required"
			endImage = "optional"
		case "reference_media_video":
			inputs.Images = enabledImageInput(false, 10, integerRange(0, 10), wanImageFormats(), 20<<20)
			inputs.Video = enabledVideoInput(false, 5, integerRange(0, 5), videoMP4MOVFormats(), 100<<20, 15)
			inputs.Audio = enabledAudioInput(false, 5, integerRange(0, 5), []modelcontract.FileFormat{{Extension: ".wav", MIME: "audio/wav"}, {Extension: ".mp3", MIME: "audio/mpeg"}}, 15<<20, 15)
			inputs.Documents = modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Processing: "native", MaxCount: 1, AllowedCounts: []int{0, 1}, MaxBytes: 100 << 20, MaxPages: 50}
			inputs.MaxTotalBytes = 100 << 20
		}
	case "vidu_q3_pro":
		switch fact.ID {
		case "image_to_video":
			inputs.Images = enabledImageInput(true, 1, []int{1}, nil, 0)
			startImage = "required"
		case "first_last_frame":
			inputs.Images = enabledImageInput(true, 2, []int{2}, nil, 0)
			startImage = "required"
			endImage = "required"
		}
	}
	return modelcontract.Operation{
		ID:     fact.ID,
		Kind:   "video",
		Inputs: inputs,
		Video: &modelcontract.VideoOutput{
			Variants:       variants,
			DefaultVariant: 0,
			Formats:        []string{"video/mp4"},
			StartImage:     startImage,
			EndImage:       endImage,
		},
	}
}

func mediaCandidateAudioOperation(candidate MediaCandidate, fact MediaCandidateOperationFact) modelcontract.Operation {
	inputs := explicitUnsupportedInputs()
	if candidate.PublicID == "whisper_1" {
		inputs.Audio = enabledAudioInput(true, 1, []int{1}, whisperAudioFormats(), domain.WhisperMaxInputBytes, 0)
		inputs.MaxTotalBytes = domain.WhisperMaxInputBytes
	}
	switch fact.ID {
	case "inspo":
		inputs.Audio = enabledAudioInput(true, 4, integerRange(1, 4), nil, 0, 0)
	case "upload", "upload_cover", "upload_extend":
		inputs.Audio = enabledAudioInput(true, 1, []int{1}, nil, 0, 0)
	case "voice":
		inputs.Audio = enabledAudioInput(true, 1, []int{1}, []modelcontract.FileFormat{{Extension: ".mp3", MIME: "audio/mpeg"}, {Extension: ".wav", MIME: "audio/wav"}}, 0, 0)
	case "create_model":
		inputs.Audio = enabledAudioInput(true, 24, integerRange(6, 24), nil, 0, 0)
	}
	op := modelcontract.Operation{ID: fact.ID, Kind: fact.Kind, Inputs: inputs}
	switch candidate.PublicID {
	case "lyria_3_5":
		op.Audio = &modelcontract.AudioOutput{Tasks: []string{"music"}, MaxDurationSec: 240}
		return op
	case "gpt_4o_mini_tts":
		op.Audio = &modelcontract.AudioOutput{Tasks: []string{"speech"}, Voices: []string{"alloy", "echo", "fable", "onyx", "nova", "shimmer"}, Formats: []string{"wav", "opus", "aac", "flac", "pcm"}}
		return op
	case "whisper_1":
		op.Text = &modelcontract.TextOutput{}
		return op
	}
	switch fact.Kind {
	case "text":
		op.Text = &modelcontract.TextOutput{}
	case "video":
		op.Video = &modelcontract.VideoOutput{Formats: []string{"video/mp4"}, StartImage: "unsupported", EndImage: "unsupported"}
	default:
		op.Audio = &modelcontract.AudioOutput{Tasks: []string{"music", "transform"}}
		// Requested 10..360 seconds is a generation target, not a proven bound
		// on every returned edit/export. Unknown output limits remain zero.
		if strings.Contains(strings.Join(fact.KnownLimits, " "), "audio_format mp3/m4a/wav") {
			op.Audio.Formats = []string{"audio/mpeg", "audio/mp4", "audio/wav"}
		}
	}
	return op
}

func mediaCandidateVideoVariants(modelCode, operationID string) []modelcontract.VideoVariant {
	var resolutions []string
	var aspects []string
	var durations []int
	switch strings.ToLower(strings.TrimSpace(modelCode)) {
	case "grok-imagine-1.5-video-ext":
		resolutions = []string{"480p", "720p"}
		aspects = []string{"16:9", "9:16", "1:1", "3:2", "2:3"}
		durations = integerRange(6, 15)
	case "kling-v2-6":
		resolutions = []string{"720p", "1080p"}
		aspects = []string{"16:9", "9:16", "1:1"}
		durations = []int{5, 10}
	case domain.Seedance20FastAPIMartModelID:
		resolutions = []string{"720p"}
		aspects = []string{"16:9", "9:16", "1:1"}
		durations = []int{5, 10}
	case "seedance-2.0", "seedance-2.0-mini":
		resolutions = []string{"480p", "720p"}
		if modelCode == "seedance-2.0" {
			resolutions = append(resolutions, "1080p", "4k")
		}
		aspects = []string{"16:9", "9:16", "1:1", "4:3", "3:4", "21:9"}
		durations = integerRange(4, 15)
	case "wan3.0-video":
		resolutions = []string{"480p", "720p", "1080p"}
		aspects = []string{"16:9", "4:3", "1:1", "3:4", "9:16"}
		durations = integerRange(2, 30)
	case "viduq3-pro":
		resolutions = []string{"540p", "720p", "1080p"}
		aspects = []string{"16:9", "9:16", "4:3", "3:4", "1:1"}
		durations = integerRange(1, 16)
	case "happyhorse-1.0", "happyhorse-1.1":
		resolutions = []string{"720P", "1080P"}
		aspects = []string{"16:9", "9:16", "1:1", "4:3", "3:4"}
		durations = integerRange(3, 15)
	case "skyreels-v4-fast", "skyreels-v4-std":
		resolutions = []string{"480p", "720p", "1080p"}
		aspects = []string{"16:9", "4:3", "1:1", "9:16", "3:4"}
		durations = integerRange(3, 15)
		if operationID == "omni_reference_video" {
			durations = integerRange(3, 10)
		}
	default:
		return nil
	}
	variants := make([]modelcontract.VideoVariant, 0, len(resolutions)*len(aspects)*len(durations))
	for _, resolution := range resolutions {
		for _, duration := range durations {
			for _, aspect := range aspects {
				variants = append(variants, modelcontract.VideoVariant{DurationSec: duration, Resolution: resolution, AspectRatio: aspect})
			}
		}
	}
	return variants
}

func mediaCandidateDraftChecks(facts []MediaCandidateOperationFact, checkedAt string) []modelcontract.Check {
	checks := make([]modelcontract.Check, 0, len(facts))
	for _, fact := range facts {
		checks = append(checks, modelcontract.Check{Scenario: fact.ID + "/live-output", Status: "not_run", CheckedAt: checkedAt})
	}
	return checks
}

func explicitUnsupportedInputs() modelcontract.Inputs {
	unsupported := modelcontract.Input{Support: modelcontract.Unsupported}
	return modelcontract.Inputs{Images: unsupported, Video: unsupported, Audio: unsupported, Documents: unsupported}
}

func enabledImageInput(required bool, maxCount int, counts []int, formats []modelcontract.FileFormat, maxBytes int64) modelcontract.Input {
	return modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Required: required, Processing: "native", Formats: cloneFileFormats(formats), MaxCount: maxCount, AllowedCounts: append([]int(nil), counts...), MaxBytes: maxBytes}
}

func enabledVideoInput(required bool, maxCount int, counts []int, formats []modelcontract.FileFormat, maxBytes int64, maxDuration int) modelcontract.Input {
	return modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Required: required, Processing: "native", Formats: cloneFileFormats(formats), MaxCount: maxCount, AllowedCounts: append([]int(nil), counts...), MaxBytes: maxBytes, MaxDurationSec: maxDuration}
}

func enabledAudioInput(required bool, maxCount int, counts []int, formats []modelcontract.FileFormat, maxBytes int64, maxDuration int) modelcontract.Input {
	return modelcontract.Input{Support: modelcontract.Supported, Enabled: true, Required: required, Processing: "native", Formats: cloneFileFormats(formats), MaxCount: maxCount, AllowedCounts: append([]int(nil), counts...), MaxBytes: maxBytes, MaxDurationSec: maxDuration}
}

func happyHorseImageFormats() []modelcontract.FileFormat {
	return []modelcontract.FileFormat{{Extension: ".jpg", MIME: "image/jpeg"}, {Extension: ".jpeg", MIME: "image/jpeg"}, {Extension: ".png", MIME: "image/png"}, {Extension: ".bmp", MIME: "image/bmp"}, {Extension: ".webp", MIME: "image/webp"}}
}

func skyReelsImageFormats() []modelcontract.FileFormat {
	return []modelcontract.FileFormat{{Extension: ".jpg", MIME: "image/jpeg"}, {Extension: ".jpeg", MIME: "image/jpeg"}, {Extension: ".png", MIME: "image/png"}, {Extension: ".gif", MIME: "image/gif"}, {Extension: ".bmp", MIME: "image/bmp"}}
}

func videoMP4MOVFormats() []modelcontract.FileFormat {
	return []modelcontract.FileFormat{{Extension: ".mp4", MIME: "video/mp4"}, {Extension: ".mov", MIME: "video/quicktime"}}
}

func wanImageFormats() []modelcontract.FileFormat {
	return []modelcontract.FileFormat{{Extension: ".jpg", MIME: "image/jpeg"}, {Extension: ".jpeg", MIME: "image/jpeg"}, {Extension: ".png", MIME: "image/png"}, {Extension: ".bmp", MIME: "image/bmp"}, {Extension: ".webp", MIME: "image/webp"}}
}

func whisperAudioFormats() []modelcontract.FileFormat {
	return []modelcontract.FileFormat{{Extension: ".mp3", MIME: "audio/mpeg"}, {Extension: ".mp4", MIME: "video/mp4"}, {Extension: ".mpeg", MIME: "audio/mpeg"}, {Extension: ".mpga", MIME: "audio/mpeg"}, {Extension: ".m4a", MIME: "audio/mp4"}, {Extension: ".wav", MIME: "audio/wav"}, {Extension: ".webm", MIME: "audio/webm"}}
}

func cloneFileFormats(in []modelcontract.FileFormat) []modelcontract.FileFormat {
	out := make([]modelcontract.FileFormat, len(in))
	copy(out, in)
	return out
}

func cloneOperationFacts(in []MediaCandidateOperationFact) []MediaCandidateOperationFact {
	out := make([]MediaCandidateOperationFact, len(in))
	for i, fact := range in {
		out[i] = fact
		out[i].InputModes = append([]string(nil), fact.InputModes...)
		out[i].KnownLimits = append([]string(nil), fact.KnownLimits...)
	}
	return out
}
