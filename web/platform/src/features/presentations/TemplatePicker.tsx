"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/Button/Button";
import { CardSurface } from "@/components/ui/CardSurface/CardSurface";
import { ModalBackdrop } from "@/components/ui/ModalBackdrop/ModalBackdrop";
import { ModalCloseButton } from "@/components/ui/ModalCloseButton/ModalCloseButton";
import { ModeSwitchPanel } from "@/components/ui/ModeSwitchPanel/ModeSwitchPanel";
import { signatureExamples, templateCopy as copy, templateNames } from "@/i18n/presentation-templates";
import { presentationStyles } from "@/i18n/presentation-deck";
import { downloadDeck } from "./deck-download";
import { signatureId, signatureIds, signatureTemplate, type SignatureId } from "./signature-scenes";
import { defaultDeckAppearance, withDeckTemplate } from "./deck-appearance";
import { templateSchema, type DeckTemplate } from "./deck-template";
import { openTemplate, templateFileLimit } from "./template-package";
import { importTemplate } from "./template-import";
import gallery from "./slideforge.json";
import { TemplateSlide } from "./TemplateSlide";
import styles from "./TemplatePicker.module.css";

const signatures = signatureIds.map(signatureTemplate);
const standard = gallery.templates.map(item => templateSchema.parse(item));
const modes = [{ id: "cover", label: copy.cover }, { id: "content", label: copy.inside }] as const;
const name = (template?: DeckTemplate) => template ? (template.id && templateNames[template.id] || copy.own) : copy.initial;

function trapFocus(event: KeyboardEvent<HTMLDivElement>) {
  if (event.key !== "Escape") event.stopPropagation();
  if (event.key !== "Tab") return;
  const items = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled):not([tabindex='-1']),summary");
  const first = items[0], last = items[items.length - 1];
  if (event.shiftKey && event.target === first || !event.shiftKey && event.target === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

export function TemplatePicker({ value, onChange, topic, expanded = false }: {
  value?: DeckTemplate; onChange: (template?: DeckTemplate) => void; topic?: string; expanded?: boolean;
}) {
  const titleId = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"cover" | "content">("cover");
  const [uploaded, setCustom] = useState<DeckTemplate>();
  const custom = value && !value.id ? value : uploaded;
  const [sample, setSample] = useState<SignatureId>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);

  function close() {
    request.current++;
    setBusy(false);
    setError("");
    setOpen(false);
    opener.current?.focus();
  }

  async function upload(file: File) {
    if (file.size > templateFileLimit) return setError(copy.tooLarge);
    if (!/\.(pptx|potx)$/i.test(file.name)) return setError(copy.fail);
    const attempt = ++request.current;
    setError("");
    setBusy(true);
    try {
      const result = templateSchema.parse(await importTemplate(openTemplate(await file.arrayBuffer())));
      if (attempt !== request.current) return;
      if (!result.attribution && standard.some(t =>
        JSON.stringify([t.cover, t.content]) === JSON.stringify([result.cover, result.content]))) {
        result.attribution = "slideforge";
      }
      setCustom(result);
      onChange(result);
      close();
    } catch {
      if (attempt === request.current) setError(copy.fail);
    } finally { if (attempt === request.current) setBusy(false); }
  }

  async function download(id: SignatureId) {
    const attempt = request.current;
    setError("");
    setSample(id);
    try {
      const appearance = withDeckTemplate(defaultDeckAppearance, signatureTemplate(id));
      await downloadDeck(signatureExamples[id], presentationStyles.educational, { ...appearance, animation: "off" }, "epifera-" + id + ".pptx");
    } catch {
      if (request.current === attempt) setError(copy.sampleError);
    } finally { setSample(undefined); }
  }

  function card(item: DeckTemplate, inDialog: boolean) {
    const cover = !inDialog || page === "cover";
    const id = signatureId(item);
    const selected = !!value && item.id === value.id;
    return <CardSurface as="button" className={styles.card} key={item.id ?? "upload"} aria-label={name(item)}
      aria-pressed={selected} disabled={busy} onClick={() => { if (custom) setCustom(custom); onChange(item); if (inDialog) close(); }}>
      <span className={styles.poster} aria-hidden="true">
        {id ? <span className={cover ? styles.single : styles.contact}>
          {signatureExamples[id].slice(0, cover ? 1 : 4).map((slide, i) =>
            <TemplateSlide key={i} page={i ? item.content : item.cover} index={i} cover={!i} thumbnail heading="span"
              slide={!inDialog && i === 0 && topic?.trim() ? { title: topic.trim(), points: [] } : slide}
              appearance={{ ...defaultDeckAppearance, template: item }} />)}
        </span> : <TemplateSlide page={cover ? item.cover : item.content} cover={cover} thumbnail heading="span"
          slide={{ title: topic?.trim() || copy.title, points: cover ? [copy.subtitle] : [...copy.points] }}
          appearance={defaultDeckAppearance} />}
      </span>
      <span className={styles.caption}>{name(item)}{selected && <span aria-hidden="true">✓</span>}</span>
    </CardSurface>;
  }

  const featured = signatures.slice();
  if (value && !featured.some(t => t.id === value.id)) featured[0] = value;
  const trigger = <Button ref={opener} className={styles.trigger} variant="outline" aria-haspopup="dialog"
    aria-expanded={open} onClick={() => { setOpen(true); setPage("cover"); }}>
    {expanded ? copy.all + " · " + (signatures.length + standard.length) : copy.label + " · " + name(value)}
  </Button>;

  return <>
    {expanded ? <div className={styles.strip}>
      <div className={styles.bar}><strong>{copy.label} · {name(value)}</strong>{trigger}</div>
      <div className={styles.featured}>{featured.map(t => card(t, false))}</div>
    </div> : trigger}
    {open && <ModalBackdrop onClose={close}>
      {requestClose => <div role="dialog" aria-modal="true" aria-labelledby={titleId} className={styles.dialog} onKeyDown={trapFocus}>
        <div className={styles.bar}>
          <h2 id={titleId}>{copy.gallery}</h2>
          <ModalCloseButton autoFocus aria-label={copy.close} onClick={requestClose} />
        </div>
        <div className={styles.toolbar}>
          <ModeSwitchPanel ariaLabel={copy.label} items={modes} activeID={page} onChange={setPage} density="compact" />
          <input type="file" hidden ref={input} accept=".pptx,.potx" aria-label={copy.open}
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void upload(file);
            }} />
          <Button disabled={busy} onClick={() => input.current?.click()}>{busy ? copy.loading : copy.open}</Button>
          {value && <Button variant="outline" disabled={busy} onClick={() => { if (custom) setCustom(custom); onChange(); close(); }}>{copy.reset}</Button>}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className={styles.scroller}>
          <h3>{copy.signature}</h3>
          <p>{copy.about}</p>
          <div className={styles.collection}>
            {signatures.map((item, index) => {
              const id = signatureIds[index];
              return <div key={id} className={styles.example}>
                {card(item, true)}
                <Button variant="outline" aria-label={copy.sample + " · " + name(item)} disabled={busy || !!sample}
                  onClick={() => void download(id)}>{sample === id ? copy.preparing : copy.sample}</Button>
              </div>;
            })}
          </div>
          <h3>{copy.standard}</h3>
          <p>{copy.hint} {copy.scope}</p>
          <div className={styles.grid}>{custom && card(custom, true)}{standard.map(t => card(t, true))}</div>
          <details className={styles.license}><summary>{copy.credits}</summary><p>{gallery.source}</p><p>{gallery.license}</p></details>
        </div>
      </div>}
    </ModalBackdrop>}
  </>;
}
