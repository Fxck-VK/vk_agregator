"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";

import styles from "./MasonryGrid.module.css";

export function PackedMasonryGrid({ children, className, ...props }: Readonly<ComponentPropsWithoutRef<"ol">>) {
  const gridRef = useRef<HTMLOListElement>(null);

  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid || typeof ResizeObserver === "undefined") return;

    const items = Array.from(grid.children).filter((child): child is HTMLLIElement => child instanceof HTMLLIElement);
    grid.classList.add(styles.packed);

    function pack() {
      // The grid uses one-pixel rows so later cards can use the first free column.
      const spans = items.map(item => {
        const height = item.getBoundingClientRect().height + parseFloat(getComputedStyle(item).marginBlockEnd);
        return `span ${Math.max(1, Math.ceil(height))}`;
      });
      items.forEach((item, index) => {
        if (item.style.gridRowEnd !== spans[index]) item.style.gridRowEnd = spans[index];
      });
    }

    pack();
    const observer = new ResizeObserver(pack);
    items.forEach(item => observer.observe(item, { box: "border-box" }));
    return () => observer.disconnect();
  }, [children]);

  return <ol {...props} className={className} ref={gridRef}>{children}</ol>;
}
