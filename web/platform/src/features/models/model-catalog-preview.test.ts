import { expect, it } from "vitest";
import fixture from "../session/model-catalog.preview.json";
import { parseModelCatalog, projectChatModelCatalog, projectImageModelCatalog, projectVideoModelCatalog } from "./model-catalog-contract";

it("parses the backend-generated fixture and projects every available purpose", () => {
  const catalog = parseModelCatalog(fixture);
  expect(projectChatModelCatalog(catalog).items.length).toBeGreaterThan(0);
  expect(projectImageModelCatalog(catalog).items.length).toBeGreaterThan(0);
  expect(projectVideoModelCatalog(catalog).items.length).toBeGreaterThan(0);
  expect(catalog.items.some(model => model.verification === "pending-verification")).toBe(true);
  const devModels = ["nano_banana_2", "nano_banana_3", "video_seedance_2_0_fast"];
  expect(catalog.items.filter(model => model.verification === "dev-smoke").map(model => model.id).sort()).toEqual(devModels);
  expect(projectImageModelCatalog(catalog).items.find(model => model.id === "nano_banana_3"))
    .toMatchObject({ name: "Nano Banana 3", quality_options: ["1K"], supports_reference_image: true, max_reference_images: 14, max_output_count: 1, price_by_quality: { "1K": 20 } });
  expect(catalog.items
    .filter(model => model.verification !== "pending-verification" && !devModels.includes(model.id))
    .every(model => model.verification === "legacy-unverified" || model.verification === "verified-contract")).toBe(true);
  const videoModels = projectVideoModelCatalog(catalog).items;
  const seedance = videoModels.find(model => model.id === "video_seedance_2_0_fast");
  expect(seedance).toMatchObject({
    allowed_resolutions: ["720p"],
    allowed_durations_sec: [5, 10],
    price_by_option: { "720p:5": 265, "720p:10": 520 },
  });
  expect(seedance?.variants).toHaveLength(6);
  expect(seedance?.variants?.every(variant => variant.fps === null && variant.audio === false)).toBe(true);
  const variants = videoModels.filter(model => model.id !== seedance?.id).flatMap(model => model.variants ?? []);
  expect(variants.length).toBeGreaterThan(0);
  expect(variants.every(variant => variant.fps === null && variant.audio === null)).toBe(true);
});

it("keeps the five APIMart candidates outside generation selectors until admission", () => {
  const catalog = parseModelCatalog(fixture);
  const ids = ["nano_banana", "grok_imagine_1_5_video", "kling_2_6", "seedance_2_0", "seedance_2_0_mini"];
  const selectable = [
    ...projectImageModelCatalog(catalog).items,
    ...projectVideoModelCatalog(catalog).items,
  ];
  for (const id of ids) {
    const model = catalog.items.find(item => item.id === id);
    expect(model?.verification).toBe("pending-verification");
    expect(model?.operations.every(operation => !operation.enabled)).toBe(true);
    expect(selectable.some(item => item.id === id)).toBe(false);
  }
  expect(selectable.some(item => item.id === "video_seedance_2_0_fast")).toBe(true);
});
