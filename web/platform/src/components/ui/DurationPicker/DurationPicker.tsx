"use client";

import { useCallback, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";

import { InputControlChip } from "@/components/ui/InputControlChip/InputControlChip";
import { PopoverPanel } from "@/components/ui/PopoverPanel/PopoverPanel";
import { useMessages } from "@/i18n/LocaleProvider";

import styles from "./DurationPicker.module.css";

type DurationPickerProps = {
  disabled?: boolean;
  label: string;
  onChange: (seconds: number) => void;
  options: readonly number[];
  portalLayer?: number;
  value?: number;
};

type PointerDrag = {
  pointerId: number;
  startY: number;
  startTop: number;
  moved: boolean;
  samples: ScrollSample[];
};

type ScrollSample = { time: number; top: number };

const dragThreshold = 4;
const velocityWindowMs = 100;
const maxReleasePauseMs = 65;
const minFlingSpeed = 0.3;
const maxFlingSpeed = 2.8;
const flingProjectionMs = 145;

function releaseSpeed(samples: ScrollSample[], time: number) {
  const first = samples.find(sample => time - sample.time <= velocityWindowMs);
  const last = samples.at(-1);
  if (!first || !last || time - last.time > maxReleasePauseMs) return 0;
  const speed = (last.top - first.top) / Math.max(16, time - first.time);
  return Math.abs(speed) < minFlingSpeed ? 0 : Math.max(-maxFlingSpeed, Math.min(maxFlingSpeed, speed));
}

function rowSize(viewport: HTMLDivElement | null) {
  return viewport?.firstElementChild?.getBoundingClientRect().height ?? 0;
}

export function DurationPicker({ disabled, label, onChange, options, portalLayer, value }: Readonly<DurationPickerProps>) {
  const msg = useMessages();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const seconds = [...new Set(options)].sort((a, b) => a - b);
  const selectedIndex = seconds.findIndex(option => option === value);
  const isDisabled = disabled || selectedIndex < 0;
  const isOpen = expanded && !isDisabled;
  const displayValue = value === undefined ? "—" : msg("generationOptions.valueS", { value1: value });
  const maxDuration = seconds.at(-1);
  const widestValue = maxDuration === undefined ? displayValue : msg("generationOptions.valueS", { value1: maxDuration });

  function closeAndRestoreFocus() {
    setExpanded(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <InputControlChip
        aria-controls={isOpen ? id : undefined}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={`${label}: ${displayValue}`}
        disabled={isDisabled}
        onClick={() => setExpanded(open => !open)}
        ref={triggerRef}
      >
        <svg aria-hidden="true" className={styles.icon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l2.5 2" />
        </svg>
        <span aria-hidden="true" className={styles.triggerValue} data-width-reference={widestValue}>
          <span>{displayValue}</span>
        </span>
      </InputControlChip>
      <PopoverPanel align="end" anchorRef={triggerRef} id={id} isOpen={isOpen} label={label}
        onClose={() => setExpanded(false)} portalLayer={portalLayer} width={216}>
        <p className={styles.title}>{label}</p>
        <DurationWheel isOpen={isOpen} label={label} onChange={onChange} onConfirm={closeAndRestoreFocus}
          options={seconds} selectedIndex={Math.max(0, selectedIndex)} />
      </PopoverPanel>
    </>
  );
}

function DurationWheel({ isOpen, label, onChange, onConfirm, options, selectedIndex }: Readonly<{
  isOpen: boolean;
  label: string;
  onChange: (seconds: number) => void;
  onConfirm: () => void;
  options: readonly number[];
  selectedIndex: number;
}>) {
  const msg = useMessages();
  const id = useId();
  const viewportRef = useRef<HTMLDivElement>(null);
  const activeIndex = useRef(-1);
  const previousOptions = useRef("");
  const pointerDrag = useRef<PointerDrag | null>(null);
  const suppressClick = useRef(false);
  const frame = useRef(0);
  const optionsKey = options.join(",");
  const visibleRows = options.length > 3 ? 5 : 3;

  const stopMotion = useCallback(() => {
    window.cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (viewportRef.current) delete viewportRef.current.dataset.motion;
  }, []);

  useLayoutEffect(() => stopMotion, [stopMotion]);

  useLayoutEffect(() => {
    if (isOpen && previousOptions.current === optionsKey && activeIndex.current === selectedIndex) return;
    stopMotion();
    pointerDrag.current = null;
    previousOptions.current = isOpen ? optionsKey : "";
    activeIndex.current = selectedIndex;
    const viewport = viewportRef.current;
    const rowHeight = rowSize(viewport);
    if (isOpen && viewport && rowHeight) viewport.scrollTop = selectedIndex * rowHeight;
  }, [isOpen, optionsKey, selectedIndex, stopMotion]);

  function select(index: number) {
    const seconds = options[index];
    if (seconds === undefined || index === activeIndex.current) return;
    activeIndex.current = index;
    onChange(seconds);
  }

  function moveTo(index: number, smooth = false) {
    const viewport = viewportRef.current;
    const rowHeight = rowSize(viewport);
    const next = Math.max(0, Math.min(options.length - 1, index));
    if (!viewport || !rowHeight) {
      select(next);
      return;
    }

    window.cancelAnimationFrame(frame.current);
    const start = viewport.scrollTop;
    const target = next * rowHeight;
    const distance = target - start;
    if (!smooth || Math.abs(distance) < 1 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      viewport.scrollTop = target;
      stopMotion();
      select(next);
      return;
    }

    viewport.dataset.motion = "settling";
    const duration = Math.min(600, 160 + 42 * Math.abs(distance) / rowHeight);
    let started: number | undefined;
    const tick = (now: number) => {
      started ??= now;
      const progress = Math.min(1, (now - started) / duration);
      viewport.scrollTop = start + distance * (1 - (1 - progress) ** 3);
      if (progress === 1) {
        stopMotion();
        select(next);
        return;
      }
      frame.current = window.requestAnimationFrame(tick);
    };
    frame.current = window.requestAnimationFrame(tick);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) return;
    suppressClick.current = false;
    if (options.length < 2) return;
    // Capture on the pressed option so a press without a drag still clicks it.
    event.target.setPointerCapture(event.pointerId);
    window.cancelAnimationFrame(frame.current);
    frame.current = 0;
    pointerDrag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTop: event.currentTarget.scrollTop,
      moved: false,
      samples: [{ time: event.timeStamp, top: event.currentTarget.scrollTop }],
    };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId || !(event.buttons & 1)) return;
    const distance = event.clientY - drag.startY;
    const viewport = event.currentTarget;
    if (!drag.moved) {
      if (Math.abs(distance) < dragThreshold) return;
      viewport.dataset.motion = "dragging";
      drag.moved = true;
      suppressClick.current = true;
    }
    viewport.scrollTop = drag.startTop - distance;
    drag.samples = drag.samples.filter(sample => event.timeStamp - sample.time <= velocityWindowMs);
    drag.samples.push({ time: event.timeStamp, top: viewport.scrollTop });
  }

  function finishDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    pointerDrag.current = null;
    const viewport = event.currentTarget;
    if (!drag.moved && viewport.dataset.motion !== "settling") return;
    const rowHeight = rowSize(viewport);
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const speed = drag.moved && event.type === "pointerup" && !reducedMotion ? releaseSpeed(drag.samples, event.timeStamp) : 0;
    if (rowHeight) moveTo(Math.round((viewport.scrollTop + speed * flingProjectionMs) / rowHeight), true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = activeIndex.current;
    const nextIndex: Record<string, number> = {
      ArrowDown: currentIndex + 1, ArrowUp: currentIndex - 1,
      PageDown: currentIndex + visibleRows, PageUp: currentIndex - visibleRows,
      Home: 0, End: options.length - 1,
    };
    if (Object.hasOwn(nextIndex, event.key)) {
      event.preventDefault();
      moveTo(nextIndex[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      moveTo(currentIndex);
      onConfirm();
    }
  }

  return (
    <div className={styles.wheel} style={{ "--duration-wheel-offset": (visibleRows - 1) / 2 } as CSSProperties}>
      <div aria-activedescendant={options.length ? `${id}-${selectedIndex}` : undefined} aria-label={label}
        className={styles.viewport} role="listbox" tabIndex={0} ref={viewportRef} onKeyDown={handleKeyDown}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onLostPointerCapture={finishDrag}
        onWheel={() => {
          if (!pointerDrag.current) stopMotion();
        }}
        onClickCapture={event => {
          if (!suppressClick.current) return;
          suppressClick.current = false;
          event.stopPropagation();
        }}
        onScroll={event => {
          const viewport = event.currentTarget;
          const rowHeight = rowSize(viewport);
          if (isOpen && rowHeight) select(Math.min(options.length - 1, Math.max(0, Math.round(viewport.scrollTop / rowHeight))));
        }}>
        {options.map((seconds, index) => (
          <div aria-selected={index === selectedIndex} className={styles.option} id={`${id}-${index}`} key={seconds}
            onClick={() => moveTo(index, true)} role="option">
            {msg("generationOptions.valueS", { value1: seconds })}
          </div>
        ))}
      </div>
    </div>
  );
}
