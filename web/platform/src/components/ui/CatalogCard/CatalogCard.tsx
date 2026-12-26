import type { ReactNode } from "react";

import Link from "@/i18n/Link";

import { CardSurface } from "../CardSurface/CardSurface";
import styles from "./CatalogCard.module.css";

type CatalogCardProps = {
  className?: string;
  description?: ReactNode;
  detail?: ReactNode;
  heading?: "h2" | "h3";
  href?: string;
  icon: ReactNode;
  label?: string;
  revealed?: boolean;
  testId?: string;
  title: ReactNode;
};

export function CatalogCard({
  className, description, detail, heading: Heading = "h3", href, icon, label, revealed, testId, title,
}: Readonly<CatalogCardProps>) {
  const classNames = [styles.cardLink, className].filter(Boolean).join(" ");
  const card = (
    <CardSurface className={styles.card} interactive={Boolean(href)}>
      <div className={styles.cardTop}>{icon}{detail}</div>
      <div className={styles.copy}>
        <Heading>{title}</Heading>
        {description == null ? null : <p>{description}</p>}
      </div>
    </CardSurface>
  );

  if (!href) return <div className={classNames} data-interactive="false" data-testid={testId}>{card}</div>;

  return (
    <Link aria-label={label} className={classNames} data-revealed={revealed || undefined} data-testid={testId}
      href={href} prefetch={false}>
      {card}
    </Link>
  );
}
