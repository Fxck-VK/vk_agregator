import { createElement, type ComponentPropsWithoutRef } from "react";

import styles from "./CardSurface.module.css";

type CardSurfaceProps = (
  | ({ as?: "article" } & ComponentPropsWithoutRef<"article">)
  | ({ as: "button" } & ComponentPropsWithoutRef<"button">)
) & { interactive?: boolean };

/** Shared appearance; each consumer owns its content, layout and action. */
export function CardSurface({ as = "article", className, interactive = true, ...props }: CardSurfaceProps) {
  return createElement(as, {
    ...(as === "button" ? { type: "button" } : {}),
    ...props,
    className: [styles.surface, className].filter(Boolean).join(" "),
    "data-ui": "card-surface",
    "data-interactive": interactive,
  });
}
