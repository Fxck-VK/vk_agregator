import { useId, type ReactNode, type Ref } from "react";

import styles from "./WorkspaceStartScreen.module.css";

export function WorkspaceStartScreen({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  const titleId = useId();

  return (
    <section aria-labelledby={titleId} className={styles.screen}>
      <WorkspaceStartContent title={title} headingId={titleId}>{children}</WorkspaceStartContent>
    </section>
  );
}

export function WorkspaceStartContent({ title, children, headingId, headingRef, as: Heading = "h1" }: Readonly<{
  title: string;
  children: ReactNode;
  headingId?: string;
  headingRef?: Ref<HTMLHeadingElement>;
  as?: "h1" | "h2";
}>) {
  const generatedId = useId();
  const titleId = headingId ?? generatedId;

  return (
    <div aria-labelledby={titleId} className={styles.content} role="group">
      <Heading className={styles.heading} id={titleId} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</Heading>
      {children}
    </div>
  );
}
