"use client";

import { useMessages } from "@/i18n/LocaleProvider";


import { useState } from "react";
import { DurationPicker } from "@/components/ui/DurationPicker/DurationPicker";
import type { GenerationOptions } from "./generation-options-contract";
export type { GenerationOptions } from "./generation-options-contract";
import { ImageGenerationControls } from "@/features/image-generation/ImageGenerationComposer/ImageGenerationControls";
import { ImageAspectRatioSelector } from "@/features/image-generation/ImageAspectRatioSelector/ImageAspectRatioSelector";
import { ImageQualitySelector } from "@/features/image-generation/ImageQualitySelector/ImageQualitySelector";
import { resolveImageResolution } from "@/features/image-generation/image-resolution-options";
import type { GenerationModel } from "./generation-model-catalog";
import { imagePrice } from "./image-price";

function videoDurations(model: Extract<GenerationModel, { category: "video" }>, resolution: string | undefined) {
 return model.allowed_durations_sec.filter(duration => model.price_by_option[`${resolution}:${duration}`] > 0 && (!model.variants || model.variants.some(variant => variant.resolution === resolution && variant.duration_sec === duration)));
}

function videoAspectRatios(model: Extract<GenerationModel, { category: "video" }>, options: GenerationOptions) {
 return model.allowed_aspect_ratios.filter(ratio => !model.variants || model.variants.some(variant =>
  variant.resolution === options.resolution && variant.duration_sec === options.duration_sec && variant.aspect_ratio === ratio));
}

export function resolveGenerationOptions(model: GenerationModel | undefined, saved: GenerationOptions = {}) {
 if (model?.category === "images") {
  const image_quality = resolveImageResolution(model.quality_options, saved.image_quality, model.default_quality);
  const ratios = (model.allowed_aspect_ratios ?? []).filter(ratio => !model.price_by_variant || model.price_by_variant[`${image_quality}:${ratio}`] > 0);
  const aspect_ratio = ratios.includes(saved.aspect_ratio ?? "") ? saved.aspect_ratio! : ratios.includes(model.default_aspect_ratio ?? "") ? model.default_aspect_ratio! : ratios[0];
  const output_count = Math.min(Math.max(saved.output_count ?? 1,1),model.max_output_count ?? 1);
  return {options:{image_quality,aspect_ratio,output_count},cost:imagePrice(model,image_quality,aspect_ratio ?? "",output_count)};
 }
 if (model?.category === "video") {
  const resolution = model.allowed_resolutions.includes(saved.resolution ?? "") ? saved.resolution! : model.default_resolution;
  if (model.motion_control) return {options:{resolution,character_orientation:saved.character_orientation === "video" ? "video" as const : "image" as const,keep_original_sound:saved.keep_original_sound ?? true},cost:undefined};
  const durations = videoDurations(model, resolution);
  const duration_sec = durations.includes(saved.duration_sec ?? 0) ? saved.duration_sec! : durations.includes(model.default_duration_sec) ? model.default_duration_sec : durations[0];
  const ratios = videoAspectRatios(model, { resolution, duration_sec });
  const aspect_ratio = ratios.includes(saved.aspect_ratio ?? "") ? saved.aspect_ratio! : ratios.includes(model.default_aspect_ratio) ? model.default_aspect_ratio : ratios[0];
  return {options:{resolution,duration_sec,aspect_ratio},cost:model.price_by_option[`${resolution}:${duration_sec}`]};
 }
 return {options:{},cost: model?.category === "text" ? model.estimate_credits : undefined};
}

export function useGenerationControls(model: GenerationModel | undefined, disabled: boolean, onPromptChange: (prompt:string)=>void) {
  const msg = useMessages();
 const [byModel,setByModel] = useState<Record<string,GenerationOptions>>({});
 const [preferredImageAspectRatio, setPreferredImageAspectRatio] = useState<string>();
 const saved = model ? byModel[model.id] : undefined;
 const {options,cost} = resolveGenerationOptions(model, model?.category === "images"
  ? { ...saved, aspect_ratio: preferredImageAspectRatio }
  : saved);
 const change = (patch:GenerationOptions) => {
  if (model) setByModel(current=>({...current,[model.id]:{...options,...patch}}));
 };
 let controls = null;
 if (model?.category === "images") controls = <ImageGenerationControls
  modelID={model.id} qualityLabel={model.quality_label} showOutputCount={model.show_output_count} allowedAspectRatios={model.allowed_aspect_ratios?.filter(ratio=>!model.price_by_variant || model.price_by_variant[`${options.image_quality}:${ratio}`]>0)} aspectRatio={options.aspect_ratio!}
  imageQuality={options.image_quality!} qualityOptions={model.quality_options} outputCount={options.output_count!}
  maxOutputCount={model.max_output_count ?? 1} isSubmitting={disabled}
  onAspectRatioChange={setPreferredImageAspectRatio} onImageQualityChange={image_quality=>change({image_quality})}
  onOutputCountChange={output_count=>change({output_count})} onPromptChange={onPromptChange}
 />;
 if (model?.category === "video" && model.motion_control) controls = <>
  <ImageQualitySelector disabled={disabled} label={msg("motion.mode")} value={options.resolution === "pro" ? "Pro" : "Std"} options={model.allowed_resolutions.map(value=>value === "pro" ? "Pro" : "Std")} onChange={value=>change({resolution:value === "Pro" ? "pro" : "std"})}/>
  <ImageQualitySelector disabled={disabled} label={msg("motion.orientation")} value={options.character_orientation === "video" ? msg("motion.byVideo") : msg("motion.byImage")} options={[msg("motion.byImage"),msg("motion.byVideo")]} onChange={value=>change({character_orientation:value === msg("motion.byVideo") ? "video" : "image"})}/>
  <ImageQualitySelector disabled={disabled} label={msg("motion.sourceSound")} value={options.keep_original_sound ? msg("motion.keepSound") : msg("motion.removeSound")} options={[msg("motion.keepSound"),msg("motion.removeSound")]} onChange={value=>change({keep_original_sound:value === msg("motion.keepSound")})}/>
 </>;
 if (model?.category === "video" && !model.motion_control) controls = <>
  <ImageAspectRatioSelector disabled={disabled} value={options.aspect_ratio!} options={videoAspectRatios(model, options)} onChange={aspect_ratio=>change({aspect_ratio})}/>
  {model.automatic_resolution ? null : <ImageQualitySelector disabled={disabled} label={msg("generationOptions.resolution")} value={options.resolution!} options={model.allowed_resolutions} onChange={resolution=>change({resolution})}/>}
  {model.automatic_duration
    ? <ImageQualitySelector disabled label={msg("generationOptions.duration")} value={msg("generationOptions.automaticDuration")} options={[msg("generationOptions.automaticDuration")]} onChange={()=>{}}/>
    : <DurationPicker disabled={disabled} label={msg("generationOptions.duration")} value={options.duration_sec}
        options={videoDurations(model, options.resolution)} onChange={duration_sec => change({duration_sec})}/>}
 </>;
 return {options,controls,cost,canSubmit:model !== undefined && (model.category === "text" || model.category === "video" && model.motion_control === true || (cost ?? 0)>0)};
}
