import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MusicModelSelector } from "./MusicModelSelector";
import type { MusicWorkspaceModel } from "./MusicWorkspace";

afterEach(cleanup);

const models: readonly MusicWorkspaceModel[] = [
  { id: "suno_v6", name: "Suno V6", enabled: true, availability: "available" },
  { id: "suno_v6_wild", name: "Suno V6 Wild", enabled: false, availability: "unverified", statusReason: "Проверяем модель" },
  { id: "lyria_3_5", name: "Lyria 3.5", enabled: true, availability: "available" },
];

it("searches the supplied music catalogue and selects an available model by its original ID", () => {
  const select = vi.fn();
  render(<MusicModelSelector models={models} selectedModelId="suno_v6" disabled={false} onSelect={select} />);
  fireEvent.click(screen.getByRole("button", { name: "Модель генерации музыки" }));
  const dialog = screen.getByRole("dialog", { name: "Модель генерации музыки" });
  const unavailable = within(dialog).getByRole("button", { name: /Suno V6 Wild/ });
  expect(unavailable).toBeDisabled();
  fireEvent.click(unavailable);
  expect(select).not.toHaveBeenCalled();
  fireEvent.change(within(dialog).getByRole("searchbox"), { target: { value: "Lyria" } });
  expect(within(dialog).queryByRole("button", { name: /Suno/ })).not.toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: /Lyria 3.5/ }));
  expect(select).toHaveBeenCalledExactlyOnceWith("lyria_3_5");
});

it("blocks opening the selector while the workspace is busy or has no music models", () => {
  const select = vi.fn();
  const view = render(<MusicModelSelector models={models} selectedModelId="suno_v6" disabled onSelect={select} />);
  expect(screen.getByRole("button")).toBeDisabled();
  fireEvent.click(screen.getByRole("button"));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  view.rerender(<MusicModelSelector models={[]} selectedModelId="suno_v6" disabled={false} onSelect={select} />);
  expect(screen.getByRole("button")).toBeDisabled();
  expect(select).not.toHaveBeenCalled();
});
