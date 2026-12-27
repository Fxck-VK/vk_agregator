import { useState } from "react";
import { LandingDialog } from "@/components/public/landing/LandingDialog";
import { Button } from "@/components/ui/Button/Button";
import { CreditAmount } from "@/components/ui/CreditAmount/CreditAmount";
import { storyCopy as copy } from "@/i18n/presentation-story";
import type { DeckSlide } from "./deck-content";
import { validArtPrompt, type ArtPlan } from "./story-images";
import dialogStyles from "./SlideImageGeneration.module.css";
import styles from "./StoryReview.module.css";

type Props = {
  plan: ArtPlan;
  currentSlide?: number;
  slides: readonly DeckSlide[];
  drafts: Readonly<Record<string, string>>;
  onEdit: (key: string, value: string) => void;
  onClose: () => void;
  onRun: (plan: ArtPlan) => void;
};

export function StoryReview({ plan, currentSlide, slides, drafts, onEdit, onClose, onRun }: Props) {
  const [position, setPosition] = useState(() => Math.max(0, plan.requests.findIndex(request => request.index === currentSlide)));
  const [approved, setApproved] = useState<ReadonlySet<string>>(new Set());
  const { model, requests } = plan;
  const frame = requests[position];
  const series = requests.length > 1;
  const text = (request: typeof frame) => request.existing ? request.intent.prompt : drafts[request.key] ?? request.intent.prompt;
  const withPrompt = (request: typeof frame) => request.existing ? request : {
    ...request, intent: { ...request.intent, prompt: text(request).trim() },
  };
  const valid = validArtPrompt(model, withPrompt(frame).intent.prompt);
  const complete = requests.every(request => approved.has(request.key));

  function approve() {
    if (!valid) return;
    const updated = new Set(approved).add(frame.key);
    setApproved(updated);
    const next = requests.findIndex((request, i) => i > position && !updated.has(request.key));
    if (next >= 0) setPosition(next);
    else if (updated.size < requests.length) setPosition(requests.findIndex(request => !updated.has(request.key)));
  }

  function edit(value: string) {
    onEdit(frame.key, value);
    if (approved.has(frame.key)) {
      const updated = new Set(approved);
      updated.delete(frame.key);
      setApproved(updated);
    }
  }

  return <LandingDialog className={dialogStyles.dialog} title={copy.review} closeLabel={copy.close} onClose={onClose}>
    <div className={styles.review}>
      <div className={styles.row}>
        <strong>{model.name}</strong>
        {series && <span role="status">{copy.approvedCount(approved.size, requests.length)}</span>}
      </div>
      {series && <div role="group" aria-label={copy.list} className={styles.frames}>
        {requests.map((request, i) => <Button key={request.key} variant="outline"
          aria-label={copy.slideNumber(request.index + 1) + (approved.has(request.key) ? " · " + copy.approved : "")}
          aria-current={position === i ? "step" : undefined} onClick={() => setPosition(i)}>
          {request.index + 1}{approved.has(request.key) && " ✓"}
        </Button>)}
      </div>}
      <div key={frame.key} className={styles.frame} aria-live="polite">
        <span>{copy.slideNumber(frame.index + 1)} · {frame.intent.aspect_ratio}</span>
        <strong>{slides[frame.index].title}</strong>
        <label>
          {copy.prompt}
          <textarea rows={7} tabIndex={0} value={text(frame)} readOnly={!!frame.existing}
            aria-invalid={!valid} onChange={event => edit(event.target.value)} />
        </label>
      </div>
      {!valid && <span role="alert">{copy.invalidPrompt}</span>}
      {frame.existing && <span>{copy.pinned}</span>}
      {series && <span>{complete ? copy.description : copy.reviewHint}</span>}
      <div className={styles.row}>
        <Button variant={series ? "outline" : "filled"} disabled={!valid}
          onClick={() => onRun({ model, cost: frame.cost, requests: [withPrompt(frame)] })}>
          {copy.single(frame.index + 1)} · <CreditAmount value={frame.cost} />
        </Button>
        {series && <Button disabled={!valid || approved.has(frame.key)} onClick={approve}>
          {approved.has(frame.key) ? copy.approved : approved.size === requests.length - 1 ? copy.approve : copy.next}
        </Button>}
      </div>
      <div className={styles.footer}>
        <Button variant="outline" onClick={onClose}>{copy.cancel}</Button>
        {series && <Button disabled={!complete} onClick={() => {
          if (complete) onRun({ ...plan, requests: requests.map(withPrompt) });
        }}>{copy.series(requests.length)} · <CreditAmount value={plan.cost} /></Button>}
      </div>
    </div>
  </LandingDialog>;
}
