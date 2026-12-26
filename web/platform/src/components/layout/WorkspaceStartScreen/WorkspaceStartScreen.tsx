import { useId, type ReactNode } from "react";

import styles from "./WorkspaceStartScreen.module.css";

export function WorkspaceStartScreen({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className={styles.screen}>
      <div aria-labelledby={titleId} className={styles.content} role="group">
        <h1 className={styles.heading} id={titleId}>{title}</h1>
        {children}
      </div>
    </section>
  );
}
