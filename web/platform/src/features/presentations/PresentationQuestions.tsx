import { useState } from "react";
import { Button } from "@/components/ui/Button/Button";
import { CreditAmount, getCreditAmountLabel } from "@/components/ui/CreditAmount/CreditAmount";
import { presentationQuestionsCopy as copy } from "@/i18n/presentation-chat";
import type { PresentationChatTurn, PresentationClarifications } from "./presentation-chat-api";
import styles from "./PresentationQuestions.module.css";

const steps = ["audience", "purpose", "style", "slide_count", "details"] as const;
type Step = (typeof steps)[number];

function firstQuestion(brief: PresentationChatTurn["brief"]): Step {
  if (brief?.slide_count === 0) return "slide_count";
  if (!brief?.audience) return "audience";
  if (!brief.purpose) return "purpose";
  return brief.style ? "details" : "style";
}

type Props = {
  turn: PresentationChatTurn;
  onCreate: (choices?: PresentationClarifications) => void;
};

export function PresentationQuestions({ turn, onCreate }: Props) {
  const { brief, presentation_credits: price } = turn;
  const [step, setStep] = useState<Step>(() => firstQuestion(brief));
  const [answers, setAnswers] = useState<PresentationClarifications>({});
  const count = answers.slide_count ?? brief?.slide_count ?? 5;
  const current = steps.indexOf(step);
  const textStep = step === "audience" || step === "purpose" || step === "style" ? step : null;
  const suggestion = step === "audience" ? brief?.suggested_audience : step === "purpose" ? brief?.suggested_purpose : undefined;
  const options = textStep ? [...new Set([brief?.[textStep], suggestion, ...copy[textStep].options])] : [];
  const original = textStep ? brief?.[textStep] ?? "" : "";
  const value = textStep ? answers[textStep] ?? original : "";
  const chooseText = (answer: string) => {
    if (textStep) setAnswers(prev => ({ ...prev, [textStep]: answer }));
  };
  const submit = () => {
    const choices = Object.fromEntries(Object.entries(answers).filter(([, answer]) =>
      typeof answer === "number" || (typeof answer === "string" && answer.trim())));
    onCreate(Object.keys(choices).length ? choices : undefined);
  };

  return <section className={styles.card} aria-label={copy.heading}>
    <div className={styles.steps} role="group" aria-label={copy.heading}>
      {steps.map(key => <button key={key} type="button" aria-pressed={key === step}
        className={styles.step} data-answered={Boolean(answers[key])} onClick={() => setStep(key)}>
        {copy[key].label}
      </button>)}
    </div>
    <div className={styles.body}>
      <h2 className={styles.question} aria-live="polite">{copy[step].question}</h2>
      {textStep ? <>
        <div className={styles.options}>
          {options.map(option => option && <Button key={option} variant="outline" className={styles.choice}
            aria-pressed={option === value} onClick={() => chooseText(option === value ? original : option)}>
            {option}
          </Button>)}
        </div>
        <input key={textStep} className={styles.field} aria-label={copy.other} type="text"
          placeholder={copy[textStep].placeholder} maxLength={textStep === "style" ? 120 : 160}
          value={value} onChange={event => chooseText(event.target.value)} />
      </> : step === "slide_count" ? <div className={styles.options}>
        {([5, 10] as const).map(size => <Button key={size} variant="outline" className={styles.choice}
          aria-pressed={count === size} onClick={() => setAnswers(prev => ({ ...prev, slide_count: size }))}>
          {size === 5 ? copy.slide_count.short : copy.slide_count.long}
        </Button>)}
      </div> : <>
        {brief?.key_points || brief?.notes ? <details className={styles.source}>
          <summary>{copy.details.earlier}</summary>
          {brief.key_points ? <p>{brief.key_points}</p> : null}
          {brief.notes ? <p>{brief.notes}</p> : null}
        </details> : null}
        <textarea className={styles.field} rows={4} maxLength={500} aria-label={copy.details.question}
          placeholder={copy.details.placeholder} value={answers.details ?? ""}
          onChange={event => setAnswers({ ...answers, details: event.target.value })} />
      </>}
      <p className={styles.hint}>{count ? copy.hint : copy.slide_count.required}</p>
    </div>
    <div className={styles.footer}>
      <div className={styles.move}>
        {current > 0 ? <Button variant="outline" onClick={() => setStep(steps[current - 1])}>{copy.back}</Button> : null}
        {current < steps.length - 1 ? <Button variant="outline" onClick={() => setStep(steps[current + 1])}>{copy.next}</Button> : null}
      </div>
      <Button className={styles.create} disabled={!count} onClick={submit}
        aria-label={[copy.create, count ? copy.slides(count) : "", getCreditAmountLabel(price)].join(" ")}>
        {copy.create} {count ? copy.slides(count) : null}
        <CreditAmount className={styles.price} value={price} />
      </Button>
    </div>
  </section>;
}
