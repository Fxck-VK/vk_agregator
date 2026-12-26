import type { ComponentPropsWithRef } from "react";

import styles from "./InputSurface.module.css";

type InputSurfaceProps = ComponentPropsWithRef<"div"> & {
  highlightOnFocus?: boolean;
};

export function InputSurface({ className, highlightOnFocus = true, ...props }: InputSurfaceProps) {
  const classNames = [styles.surface, className].filter(Boolean).join(" ");

  return <div {...props} className={classNames} data-focus-highlight={highlightOnFocus ? undefined : "false"} data-ui="input-surface" />;
}
