import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { CardSurface } from "./CardSurface";

afterEach(cleanup);

it("retains article semantics inside a model link and forwards custom content", () => {
  render(<a href="https://example.test/model"><CardSurface className="catalog-layout"><h3>Модель</h3></CardSurface></a>);
  expect(screen.getByRole("article")).toHaveClass("catalog-layout");
  expect(screen.getByRole("link", { name: "Модель" })).toContainElement(screen.getByRole("article"));
});

it("activates a tool without accidentally submitting its surrounding form", () => {
  const activate = vi.fn(), submit = vi.fn(event => event.preventDefault());
  render(<form onSubmit={submit}><CardSurface as="button" onClick={activate} aria-pressed>Инструмент</CardSurface></form>);
  const button = screen.getByRole("button", { name: "Инструмент" });
  fireEvent.click(button);
  expect(activate).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
  expect(button).toHaveAttribute("aria-pressed", "true");
});

it("preserves the native disabled state of a busy tool", () => {
  const activate = vi.fn();
  render(<CardSurface as="button" disabled onClick={activate}>Инструмент</CardSurface>);
  fireEvent.click(screen.getByRole("button"));
  expect(activate).not.toHaveBeenCalled();
});
