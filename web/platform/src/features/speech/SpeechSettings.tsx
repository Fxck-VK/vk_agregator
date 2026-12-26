"use client";

import { useId, useRef, useState, type ReactNode } from "react";

import { AssetIcon } from "@/components/icons/AssetIcon";
import { InputControlChip } from "@/components/ui/InputControlChip/InputControlChip";
import { PopoverOption } from "@/components/ui/PopoverOption/PopoverOption";
import { PopoverPanel } from "@/components/ui/PopoverPanel/PopoverPanel";
import { RangeSlider } from "@/components/ui/RangeSlider/RangeSlider";

import styles from "./SpeechWorkspace.module.css";

type SettingOption = { value: string; label: string };

function SettingPopover({ label, value, disabled, selection, children }: {
  label: string;
  value: string;
  disabled: boolean;
  selection?: { value: string; options: readonly SettingOption[]; onChange: (value: string) => void };
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const id = useId();
  const isOpen = open && !disabled;

  return (
    <>
      <InputControlChip ref={anchor} className={styles.setting} aria-haspopup="dialog" aria-expanded={isOpen}
        aria-controls={isOpen ? id : undefined} aria-label={`${label} ${value}`} disabled={disabled}
        onClick={() => setOpen(current => !current)}>
        <span className={styles.settingLabel}>{label}</span>
        <span>{value}</span>
        <AssetIcon iconName="chevron-down" source="/assets/icons/ui/chevron-down.svg" />
      </InputControlChip>
      <PopoverPanel anchorRef={anchor} isOpen={isOpen} label={label} id={id} onClose={() => setOpen(false)} width={240}>
        {selection ? (
          <div className={styles.options} role="radiogroup" aria-label={label}>
            {selection.options.map(option => (
              <PopoverOption key={option.value} selected={option.value === selection.value} onClick={() => {
                selection.onChange(option.value);
                setOpen(false);
                anchor.current?.focus();
              }}>
                {option.label}
              </PopoverOption>
            ))}
          </div>
        ) : children}
      </PopoverPanel>
    </>
  );
}

export function SpeechOptions({ label, value, options, disabled, onChange }: {
  label: string;
  value: string;
  options: readonly SettingOption[];
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const selected = options.find(option => option.value === value);

  return <SettingPopover label={label} value={selected?.label ?? value} disabled={disabled} selection={{ value, options, onChange }} />;
}

export function SpeechSpeed({ label, value, disabled, locale, onChange }: {
  label: string;
  value: number;
  disabled: boolean;
  locale: string;
  onChange: (value: number) => void;
}) {
  const format = (speed: number) => `${new Intl.NumberFormat(locale).format(speed)}×`;

  return (
    <SettingPopover label={label} value={format(value)} disabled={disabled}>
      <div className={styles.speedLabel}>
        <span>{label}</span>
        <output>{format(value)}</output>
        <RangeSlider className={styles.speedSlider} aria-label={label} min={0.25} max={4} step={0.25} value={value}
          onValueChange={onChange} />
      </div>
    </SettingPopover>
  );
}
