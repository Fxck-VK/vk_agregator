import { useId, useRef, useState, type MouseEventHandler, type ReactNode } from "react";

import { assetPaths } from "@/assets/asset-paths";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { CheckIcon } from "@/components/icons/CheckIcon";
import { MusicIcon } from "@/components/icons/MusicIcon";
import { Button } from "@/components/ui/Button/Button";
import { CreditAmount } from "@/components/ui/CreditAmount/CreditAmount";
import { CardSurface } from "@/components/ui/CardSurface/CardSurface";
import { InputControlChip } from "@/components/ui/InputControlChip/InputControlChip";
import { InputSurface } from "@/components/ui/InputSurface/InputSurface";
import { PopoverPanel } from "@/components/ui/PopoverPanel/PopoverPanel";
import selectableStyles from "@/components/ui/selectable-control.module.css";
import { useMessages } from "@/i18n/LocaleProvider";
import type { MessageKey } from "@/i18n/messages";

import type { MusicOperationID, MusicWorkspaceOperation } from "./MusicWorkspace";
import { MusicToolIcon, type MusicToolIconKind } from "./MusicToolIcon";
import styles from "./MusicWorkspace.module.css";

const genreHints = [
  ["pop", "pop"], ["rock", "rock"], ["indie", "indie pop"],
  ["rap", "rap"], ["lofi", "lo-fi"], ["electronic", "electronic"],
] as const;

export function MusicStyleControl({ disabled, style, onChange, onEnhance }: Readonly<{
  disabled: boolean;
  style: string;
  onChange: (style: string) => void;
  onEnhance?: (style: string, anchor: HTMLButtonElement | null) => void;
}>) {
  const msg = useMessages();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const styleParts = style.split(",").map(part => part.trim()).filter(Boolean);
  const selectedGenres = new Set(styleParts.map(part => part.toLowerCase()));
  const count = genreHints.filter(([, value]) => selectedGenres.has(value)).length;
  const label = msg("music.shared.style");
  const hasStyle = style.trim().length > 0;
  const isOpen = open && !disabled;

  return (
    <>
      <InputControlChip aria-controls={isOpen ? panelId : undefined} aria-expanded={isOpen} aria-haspopup="dialog"
        className={styles.composerControl} data-has-style={hasStyle || undefined} disabled={disabled}
        onClick={() => setOpen(current => !current)} ref={anchor}>
        <MusicIcon />{label}{count > 0 ? ` (${count})` : null}
        <AssetIcon className={styles.styleChevron} iconName="chevron-down" source={assetPaths.icons.ui.faqArrow} />
      </InputControlChip>
      <PopoverPanel anchorRef={anchor} id={panelId} isOpen={isOpen} label={label} observeContentSize
        onClose={() => setOpen(false)} portalLayer={171} width={336}>
        <div className={styles.stylePanel}>
          <div className={styles.field} role="group" aria-label={msg("music.studio.genres")}>
            <span>{msg("music.studio.genres")}</span>
            <div className={styles.genreOptions}>
              {genreHints.map(([key, value]) => {
                const selected = selectedGenres.has(value);
                return (
                  <button aria-pressed={selected} className={`${selectableStyles.control} ${styles.genreOption}`} key={key} type="button"
                    onClick={() => onChange((selected ? styleParts.filter(part => part.toLowerCase() !== value) : [...styleParts, value]).join(", "))}>
                    {msg(`music.studio.genre.${key}`)}{selected ? <CheckIcon /> : null}
                  </button>
                );
              })}
            </div>
          </div>
          <InputSurface className={styles.inputSurface}>
            <input aria-label={label} disabled={disabled} onChange={(event) => onChange(event.target.value)}
              placeholder={msg("music.shared.stylePlaceholder")} type="text" value={style} />
          </InputSurface>
          {onEnhance ? (
            <Button disabled={!hasStyle} onClick={() => {
              setOpen(false);
              onEnhance(style, anchor.current);
            }} type="button" variant="outline">
              {msg("music.shared.enhanceStyle")}
            </Button>
          ) : null}
        </div>
      </PopoverPanel>
    </>
  );
}

export function MusicToolGroup({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <details className={styles.toolGroup}>
      <summary className={styles.toolGroupToggle}>
        <span>{title}</span>
        <AssetIcon iconName="chevron-down" source={assetPaths.icons.ui.faqArrow} />
      </summary>
      <div className={`${styles.toolGrid} ${styles.toolGroupCards}`}>{children}</div>
    </details>
  );
}

export function MusicOperationPrice({ operation }: Readonly<{ operation?: MusicWorkspaceOperation }>) {
  const msg = useMessages();
  if (operation?.quote) return <CreditAmount value={operation.quote.credits} />;
  const value = operation?.maxEstimateCredits ?? operation?.estimateCredits;
  if (value == null) return null;
  return <CreditAmount prefix={msg(operation?.maxEstimateCredits != null ? "music.operation.upTo" : "music.studio.approximatePrice")} value={value} />;
}

const descriptions: Partial<Record<MusicOperationID, MessageKey>> = {
  lyrics: "music.studio.lyricsDescription",
  sounds: "music.studio.soundsDescription",
  cover: "music.studio.coverDescription",
  upload_cover: "music.studio.uploadCoverDescription",
  upload_extend: "music.studio.uploadExtendDescription",
  mashup: "music.studio.mashupDescription",
  stems: "music.studio.stemsDescription",
  stems_all: "music.studio.stemsAllDescription",
  add_vocals: "music.studio.vocalsDescription",
  add_instrumental: "music.studio.instrumentalDescription",
};

export function MusicToolCard({ active, busy, children, description, icon, label, onClick, operation, panelId, unavailable }: Readonly<{
  active?: boolean;
  busy: boolean;
  children?: ReactNode;
  description?: string;
  icon?: MusicToolIconKind;
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
  operation: MusicWorkspaceOperation;
  panelId?: string;
  unavailable?: boolean;
}>) {
  const msg = useMessages();
  const descriptionKey = descriptions[operation.id];
  return (
    <CardSurface as="button" aria-label={label} aria-pressed={active === true} aria-haspopup="dialog"
      aria-controls={active ? panelId : undefined} aria-expanded={active === true}
      className={styles.toolCard} disabled={busy} onClick={onClick}>
      <span className={styles.toolCardHeader}>
        <span className={styles.toolIcon}><MusicToolIcon kind={icon ?? operation.id} /></span>
        <span className={styles.toolName}>{label}</span>
      </span>
      <span className={styles.toolDescription}>{description ?? (descriptionKey ? msg(descriptionKey) : operation.description)}</span>
      <span className={styles.toolCardFooter}>
        <span className={styles.toolTag}>{unavailable ? msg("music.studio.toolUnavailable") : children ?? msg("music.studio.openTool")}</span>
        <span className={styles.toolPrice}><MusicOperationPrice operation={operation} /></span>
      </span>
    </CardSurface>
  );
}
