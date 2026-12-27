import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

const stylesheet = readFileSync(
  resolve(process.cwd(), "src/features/conversations/ConversationHistory/ConversationHistory.module.css"),
  "utf8",
);

function getClassBlock(className: string) {
  const match = stylesheet.match(new RegExp(`\\.${className}\\s*\\{([\\s\\S]*?)\\n\\}`));

  if (!match) {
    throw new Error(`CSS class .${className} was not found`);
  }

  return match[1];
}

describe("ConversationHistory message surfaces", () => {
  it("aligns attachments and actions to the right and gives only the prompt a bubble", () => {
    const userMessage = getClassBlock("userMessage");
    const bubble = getClassBlock("userMessage > p");

    expect(userMessage).toContain("justify-self: end");
    expect(userMessage).toContain("align-items: flex-end");
    expect(userMessage).not.toMatch(/border:|background:|padding:/);
    expect(bubble).toContain("background: var(--color-surface-raised)");
    expect(bubble).toContain("white-space: pre-wrap");
    expect(bubble).toContain("max-inline-size: 100%");
  });

  it("renders assistant replies directly on the page", () => {
    const assistantMessage = getClassBlock("assistantMessage");
    expect(assistantMessage).toContain("border: 0");
    expect(assistantMessage).toContain("padding: 0");
    expect(assistantMessage).toContain("background: transparent");
  });
});
