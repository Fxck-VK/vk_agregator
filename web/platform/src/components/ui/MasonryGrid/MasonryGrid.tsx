import type { ComponentPropsWithoutRef } from "react";

import styles from "./MasonryGrid.module.css";
import { PackedMasonryGrid } from "./PackedMasonryGrid";

type MasonryGridProps = ComponentPropsWithoutRef<"ol"> & { packColumns?: boolean };

export function MasonryGrid({ className, packColumns = false, ...props }: Readonly<MasonryGridProps>) {
  const classes = [styles.grid, className].filter(Boolean).join(" ");
  return packColumns
    ? <PackedMasonryGrid {...props} className={classes} />
    : <ol {...props} className={classes} />;
}
