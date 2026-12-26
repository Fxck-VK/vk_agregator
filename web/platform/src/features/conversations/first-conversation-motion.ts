import { composerLayoutDuration, composerLayoutEasing } from "@/components/chat/ChatComposer/composer-motion";

type ComposerEntry = {
  pendingId: string;
  conversationId?: string;
  origin: DOMRect;
  viewportWidth: number;
  viewportHeight: number;
  expiresAt: number;
  startedAt?: number;
};

// A route handoff within this tab. Never store the prompt or persist layout coordinates.
let entry: ComposerEntry | undefined;

function composerBounds(form: HTMLFormElement | null) {
  return form?.querySelector('[data-ui="input-surface"]')?.getBoundingClientRect();
}

export function stageFirstComposerMotion(pendingId: string, form: HTMLFormElement | null) {
  const origin = composerBounds(form);
  if (!origin || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  entry = {
    pendingId, origin, viewportWidth: window.innerWidth, viewportHeight: window.innerHeight,
    expiresAt: performance.now() + 6_000,
  };
}

export function linkFirstComposerMotion(pendingId: string, conversationId: string) {
  if (entry?.pendingId === pendingId) entry.conversationId = conversationId;
}

export function animateFirstComposer(conversationId: string, form: HTMLFormElement | null) {
  const now = performance.now();
  if (!entry || now > entry.expiresAt || !form || typeof form.animate !== "function"
    || (entry.pendingId !== conversationId && entry.conversationId !== conversationId)
    || window.innerWidth !== entry.viewportWidth || window.innerHeight !== entry.viewportHeight
    || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const elapsed = now - (entry.startedAt ?? now);
  if (elapsed >= composerLayoutDuration) return;
  const target = composerBounds(form);
  if (!target) return;
  const x = entry.origin.left + entry.origin.width / 2 - target.left - target.width / 2;
  const y = entry.origin.top - target.top;
  if (y >= -1) return;

  entry.startedAt ??= now;
  const animation = form.animate(
    [{ translate: `${x}px ${y}px` }, { translate: "0px 0px" }],
    { duration: composerLayoutDuration, easing: composerLayoutEasing },
  );
  animation.currentTime = elapsed;
  return () => animation.cancel();
}
