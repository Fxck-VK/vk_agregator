import styles from "./AssistantTypingIndicator.module.css";

type AssistantTypingIndicatorProps = {
  label: string;
  text?: string;
};

export function AssistantTypingIndicator({ label, text }: AssistantTypingIndicatorProps) {
  return (
    <span aria-label={label} aria-live="polite" className={styles.indicator} role="status">
      {text !== undefined ? <span className={styles.thinkingText}>{text}</span> : <>
        <span aria-hidden="true" className={styles.dot} />
        <span aria-hidden="true" className={styles.dot} />
        <span aria-hidden="true" className={styles.dot} />
      </>}
    </span>
  );
}
