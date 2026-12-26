import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ModelSelector, type ModelSelectorModel } from "./ModelSelector";

const model: ModelSelectorModel = { id: "suno_v6", name: "Suno V6", category: "audio", categories: ["video-audio"] };
const originalFontSize = document.documentElement.style.fontSize;

afterEach(() => {
  cleanup();
  document.documentElement.style.fontSize = originalFontSize;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each([
  { width: 1440, height: 900, left: 1000, top: 400, placement: "left", x: 476 },
  { width: 1440, height: 900, left: 50, top: 400, placement: "right", x: 262 },
  { width: 768, height: 900, left: 300, top: 400, placement: "viewport", x: 240 },
  { width: 360, height: 640, left: 100, top: 260, placement: "viewport", x: 16 },
])("keeps a usable composer panel when vertical anchor space runs out: $placement $width", ({ width, height, left, top, placement, x }) => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("innerHeight", height);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left, right: left + 200, top, bottom: top + 40, width: 200, height: 40, x: left, y: top, toJSON: () => ({}) });
  render(<ModelSelector models={[model]} selectedModelId={model.id} onSelect={vi.fn()} renderInPortal variant="composer" />);
  fireEvent.click(screen.getByRole("button", { name: /Suno V6/ }));
  const dialog = screen.getByRole("dialog");
  expect(dialog.dataset.placement).toBe(placement);
  expect(dialog.style.blockSize).toBe("586px");
  expect(dialog.style.insetInlineStart).toBe(`${x}px`);
  expect(parseFloat(dialog.style.insetBlockStart)).toBeGreaterThanOrEqual(16);
  expect(parseFloat(dialog.style.insetBlockStart) + parseFloat(dialog.style.blockSize)).toBeLessThanOrEqual(height - 16);
});

it.each([[false, "512px"], [true, "1024px"]] as const)("scales portal geometry only when requested: %s", (scaleWithRootFont, expectedWidth) => {
  vi.stubGlobal("innerWidth", 2560);
  vi.stubGlobal("innerHeight", 1440);
  document.documentElement.style.fontSize = "32px";
  render(<ModelSelector models={[model]} selectedModelId={model.id} onSelect={vi.fn()} renderInPortal variant="composer" scaleWithRootFont={scaleWithRootFont} />);
  fireEvent.click(screen.getByRole("button", { name: /Suno V6/ }));
  const dialog = screen.getByRole("dialog");
  expect(dialog.style.inlineSize).toBe(expectedWidth);
  expect(parseFloat(dialog.style.maxBlockSize)).toBeLessThan(1440);
});
