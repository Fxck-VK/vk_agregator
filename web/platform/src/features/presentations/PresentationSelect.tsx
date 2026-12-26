"use client";

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { InputControlChip } from "@/components/ui/InputControlChip/InputControlChip";
import { PopoverOption } from "@/components/ui/PopoverOption/PopoverOption";
import { PopoverPanel } from "@/components/ui/PopoverPanel/PopoverPanel";
import styles from "./PresentationsPage.module.css";

export function PresentationSelect<Value extends string>({ label, value, options, onChange, portalLayer, inComposer = false }: {
  label: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
  portalLayer?: number;
  inComposer?: boolean;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const selected = options.find(option => option.value === value)?.label;

  return <div className={inComposer ? undefined : styles.select}>
    {!inComposer && <span className={styles.selectLabel}>{label}</span>}
    <PresentationFieldButton trigger={trigger} label={`${label}: ${selected ?? value}`} open={open}
      className={inComposer ? styles.composerChip : styles.selectTrigger} onToggle={() => setOpen(current => !current)}>
      {selected ?? value}
    </PresentationFieldButton>
    <PopoverPanel label={label} anchorRef={trigger} isOpen={open} onClose={() => setOpen(false)}
      width={inComposer ? 232 : 320} portalLayer={portalLayer}>
      <div role="radiogroup" aria-label={label} className={styles.selectOptions}>
        {options.map(option => <PopoverOption key={option.value} selected={value === option.value} onClick={() => {
          onChange(option.value);
          setOpen(false);
          trigger.current?.focus();
        }}>{option.label}</PopoverOption>)}
      </div>
    </PopoverPanel>
  </div>;
}

export function PresentationFieldButton({ trigger, label, open, onToggle, className = styles.composerChip, children }: {
  trigger: RefObject<HTMLButtonElement | null>;
  label?: string;
  open: boolean;
  onToggle: () => void;
  className?: string;
  children: ReactNode;
}) {
  return <InputControlChip ref={trigger} className={className} aria-label={label} aria-expanded={open}
    aria-haspopup="dialog" onClick={onToggle}>
    <span>{children}</span>
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
      <path d="m6 9 6 6 6-6" />
    </svg>
  </InputControlChip>;
}
