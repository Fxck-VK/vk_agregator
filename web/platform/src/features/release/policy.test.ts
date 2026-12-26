import { describe, expect, it } from "vitest";
import { featureEnabled, allowsReleasePath, filterReleaseCatalog, releaseFeatures, releasePages } from "./policy";

describe("shared first-release policy", () => {
  it("keeps implemented core and excludes unfinished features in PROD", () => {
    expect(featureEnabled("images", "prod")).toBe(true);
    expect(featureEnabled("music", "prod")).toBe(false);
    expect(featureEnabled("mcp", "dev")).toBe(true);
    expect(featureEnabled("unknown", "dev")).toBe(false);
    expect(new Set(releaseFeatures.map(f => f.id)).size).toBe(releaseFeatures.length);
  });
  it("blocks direct and encoded unfinished routes while preserving account and legal", () => {
    for (const route of ["/ru/app/music", "/app/speech", "/app/presentations", "/app/workflows", "/ru/mcp", "/business", "/app/%6dusic"]) {
      expect(allowsReleasePath(route, "prod")).toBe(false);
      expect(allowsReleasePath(route, "dev")).toBe(true);
    }
    for (const route of ["/app", "/app/files", "/app/profile", "/login", "/legal", "/legal/paid-access"]) expect(allowsReleasePath(route, "prod")).toBe(true);
  });
  it("shows checked audio in the protected DEV preview only", () => {
    const devPreview = { view: "prod" as const, canSwitch: true, localSimulation: false };
    for (const [id, path] of [["music", "/ru/app/music/tracks"], ["transcription", "/ru/app/speech"]]) {
      expect(featureEnabled(id, "prod", devPreview)).toBe(true);
      expect(allowsReleasePath(path, "prod", Date.now(), devPreview)).toBe(true);
      expect(allowsReleasePath(path, "prod", Date.now(), { ...devPreview, canSwitch: false })).toBe(false);
      expect(allowsReleasePath(path, "prod", Date.now(), { ...devPreview, localSimulation: true })).toBe(false);
    }
    expect(featureEnabled("tts", "prod", devPreview)).toBe(false);
    const catalog = { items: [
      { id: "suno_v6", kind: "audio", verification: "dev-release-preview", operations: [
        { id: "generate", kind: "audio", enabled: true }, { id: "cover", kind: "audio", enabled: true },
      ] },
      { id: "whisper_1", kind: "audio", verification: "dev-release-preview", operations: [{ id: "transcribe", kind: "audio", enabled: true }] },
      { id: "gpt_4o_mini_tts", kind: "audio", verification: "dev-smoke", operations: [{ id: "synthesize", kind: "audio", enabled: true }] },
    ] };
    expect(filterReleaseCatalog(catalog, "prod").items.map(model => [model.id, model.operations.map(op => op.id)])).toEqual([
      ["suno_v6", ["generate"]], ["whisper_1", ["transcribe"]],
    ]);
  });
  it("uses publication status for all24 SEO pages and preserves DEV drafts", () => {
    expect(releasePages).toHaveLength(24);
    expect(releasePages.filter(p => p.status === "published").map(p => p.path)).toEqual(["/"]);
    expect(releasePages.filter(p => p.path !== "/").every(p => p.status === "draft")).toBe(true);
    expect(allowsReleasePath("/ru", "prod")).toBe(true);
    expect(allowsReleasePath("/", "prod")).toBe(true);
    expect(allowsReleasePath("/ru/ai/image-generator", "prod")).toBe(false);
    expect(allowsReleasePath("/ru/ai/image-generator", "dev")).toBe(true);
    expect(allowsReleasePath("/academy/courses/epifera-essentials/choose-a-model", "prod")).toBe(false);
    expect(allowsReleasePath("javascript:alert(1)", "dev")).toBe(false);
  });
});
