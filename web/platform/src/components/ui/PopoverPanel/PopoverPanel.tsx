"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { ScrollArea } from "@/components/ui/ScrollArea/ScrollArea";
import selectableStyles from "@/components/ui/selectable-control.module.css";

import styles from "./PopoverPanel.module.css";
import { usePopoverPresence } from "./usePopoverPresence";

type PopoverItemVariant = "action" | "selection";

type PopoverPanelProps = {
  align?: "start" | "end";
  animated?: boolean;
  anchorRef: RefObject<HTMLButtonElement | null>;
  children: ReactNode;
  id?: string;
  isOpen: boolean;
  itemVariant?: PopoverItemVariant;
  label: string;
  observeContentSize?: boolean;
  onClose: () => void;
  portalContainer?: HTMLElement | null;
  portalLayer?: number;
  role?: "dialog" | "menu";
  width: number;
};

type PanelLayout = { left: number; maxHeight: number; top: number; width: number; motionOrigin: "top" | "bottom" };

const viewportMargin = 16;
const anchorGap = 12;
const focusableSelector = 'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
const PopoverAncestors = createContext("");

type PopoverSurfaceProps = ComponentProps<typeof ScrollArea> & {
  animated?: boolean;
  isOpen?: boolean;
  itemVariant?: PopoverItemVariant;
  motionOrigin?: "top" | "bottom";
  onAfterClose?: () => void;
};

export function PopoverSurface({
  animated = true,
  className,
  isOpen = true,
  itemVariant = "selection",
  motionOrigin = "top",
  onAfterClose,
  onTransitionEnd,
  ...props
}: PopoverSurfaceProps) {
  const presence = usePopoverPresence(isOpen, animated);
  const wasPresent = useRef(false);

  useLayoutEffect(() => {
    if (presence.isPresent) wasPresent.current = true;
    else if (wasPresent.current) {
      wasPresent.current = false;
      onAfterClose?.();
    }
  }, [onAfterClose, presence.isPresent]);

  if (!presence.isPresent) return null;

  return (
    <ScrollArea
      {...props}
      aria-hidden={!isOpen ? true : props["aria-hidden"]}
      inert={!isOpen || props.inert}
      className={[
        styles.surface,
        animated ? styles.motion : undefined,
        itemVariant === "action" ? selectableStyles.actionItems : undefined,
        className,
      ].filter(Boolean).join(" ")}
      data-item-variant={itemVariant}
      data-motion-state={animated ? presence.motionState : undefined}
      data-motion-origin={animated ? motionOrigin : undefined}
      data-ui="popover-panel"
      onTransitionEnd={(event) => {
        presence.onTransitionEnd(event);
        onTransitionEnd?.(event);
      }}
    />
  );
}

export function PopoverPanel({
  align = "start",
  animated = true,
  anchorRef,
  children,
  id,
  isOpen,
  itemVariant = "selection",
  label,
  observeContentSize = false,
  onClose,
  portalContainer,
  portalLayer,
  role = "dialog",
  width: preferredWidth,
}: Readonly<PopoverPanelProps>) {
  const ancestors = useContext(PopoverAncestors);
  const instanceId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const hasFocusedOnOpen = useRef(false);
  const [layout, setLayout] = useState<PanelLayout | null>(null);
  const isPositioned = layout !== null;

  useEffect(() => {
    if (!isOpen) {
      hasFocusedOnOpen.current = false;
      return;
    }
    if (!layout || hasFocusedOnOpen.current) return;
    const panel = panelRef.current;
    const initialFocus = panel?.querySelector<HTMLElement>('[aria-checked="true"]')
      ?? panel?.querySelector<HTMLElement>(focusableSelector);
    initialFocus?.focus();
    hasFocusedOnOpen.current = true;
  }, [isOpen, layout]);

  useEffect(() => {
    if (!isOpen) return;

    const isInChildPanel = (target: EventTarget | null) => target instanceof Element
      && target.closest('[data-ui="popover-panel"]')?.getAttribute("data-popover-ancestors")?.split(" ").includes(instanceId);
    const closeOnOutsidePress = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && !anchorRef.current?.contains(target) && !panelRef.current?.contains(target) && !isInChildPanel(target)) {
        onClose();
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || isInChildPanel(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
      anchorRef.current?.focus();
    };

    document.addEventListener("mousedown", closeOnOutsidePress);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsidePress);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [anchorRef, instanceId, isOpen, onClose]);

  useLayoutEffect(() => {
    if (!isOpen) return;

    const updateLayout = () => {
      const anchor = anchorRef.current;
      const panel = panelRef.current;
      if (!anchor || !panel) return;

      const rootFontScale = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
      const margin = viewportMargin * rootFontScale;
      const gap = anchorGap * rootFontScale;
      const width = Math.max(0, Math.min(preferredWidth * rootFontScale, window.innerWidth - margin * 2));
      const maxHeight = Math.max(0, window.innerHeight - margin * 2);
      panel.style.width = `${width}px`;
      panel.style.maxHeight = `${maxHeight}px`;
      const panelHeight = Math.min(panel.offsetHeight, maxHeight);
      const bounds = anchor.getBoundingClientRect();
      const left = clamp(
        align === "end" ? bounds.right - width : bounds.left,
        margin,
        Math.max(margin, window.innerWidth - margin - width),
      );
      const above = bounds.top - gap - panelHeight;
      const below = bounds.bottom + gap;
      const maxTop = Math.max(margin, window.innerHeight - margin - panelHeight);
      const top = below >= margin && below + panelHeight <= window.innerHeight - margin
        ? below
        : above >= margin && above <= maxTop
          ? above
          : clamp(above, margin, maxTop);
      const motionOrigin = top < bounds.top ? "bottom" : "top";

      setLayout((current) => current?.left === left && current.top === top && current.width === width && current.maxHeight === maxHeight && current.motionOrigin === motionOrigin
        ? current
        : { left, maxHeight, top, width, motionOrigin });
    };

    updateLayout();
    const panel = panelRef.current;
    const observer = observeContentSize && panel && typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(updateLayout)
      : null;
    if (panel) observer?.observe(panel);
    window.addEventListener("resize", updateLayout);
    window.addEventListener("scroll", updateLayout, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateLayout);
      window.removeEventListener("scroll", updateLayout, true);
    };
  }, [align, anchorRef, isOpen, isPositioned, observeContentSize, preferredWidth]);

  if (typeof document === "undefined" || (!isOpen && layout === null)) return null;

  const { motionOrigin, ...panelStyle } = layout ?? { motionOrigin: "top" as const, visibility: "hidden" as const };

  return createPortal(
    <PopoverSurface
      animated={animated && layout !== null}
      aria-label={label}
      className={styles.panel}
      data-popover-ancestors={ancestors || undefined}
      id={id}
      isOpen={isOpen}
      itemVariant={itemVariant}
      key={layout ? "positioned" : "measuring"}
      motionOrigin={motionOrigin}
      onAfterClose={() => setLayout(null)}
      onKeyDown={(event) => {
        if (!isOpen) return;
        // A surrounding media viewer must not consume the panel's navigation keys.
        if (event.key.startsWith("Arrow")) event.stopPropagation();
        if (event.key !== "Tab") return;
        event.stopPropagation();
        const controls = Array.from(panelRef.current?.querySelectorAll<HTMLElement>(focusableSelector) ?? []);
        const boundary = event.shiftKey ? controls[0] : controls.at(-1);
        if (document.activeElement === boundary) {
          event.preventDefault();
          onClose();
          anchorRef.current?.focus();
        }
      }}
      ref={panelRef}
      role={role}
      style={{ ...panelStyle, zIndex: portalLayer }}
    >
      <PopoverAncestors.Provider value={ancestors ? `${ancestors} ${instanceId}` : instanceId}>
        {children}
      </PopoverAncestors.Provider>
    </PopoverSurface>,
    portalContainer ?? document.body,
  );
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}
