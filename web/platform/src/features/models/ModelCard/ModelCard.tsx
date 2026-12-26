"use client";

import { BrandText } from "@/components/brand/BrandName/BrandName";

import { useMessages, useDictionary } from "@/i18n/LocaleProvider";

import type { ReactNode } from "react";

import { CreditAmount } from "@/components/ui/CreditAmount/CreditAmount";
import { CatalogCard } from "@/components/ui/CatalogCard/CatalogCard";
import selectableStyles from "@/components/ui/selectable-control.module.css";

import { ModelIcon } from "../ModelIcon/ModelIcon";

import { getModelPresentation } from "./model-card-content";
import styles from "./ModelCard.module.css";

export type ModelCardModel = {
  artworkSrc?: string;
  default_quality?: string;
  description?: string;
  description_translations?: Partial<Record<import("@/i18n/locales").Locale, string>>;
  estimate_credits?: number;
  id: string;
  max_reference_images?: number;
  name: string;
  price_by_option?: Record<string, number>;
  price_by_quality?: Record<string, number>;
  quality_options?: readonly string[];
  supports_reference_image?: boolean;
  [key: string]: unknown;
};

type SharedModelCardProps = {
  className?: string;
  testId?: string;
};

type CatalogueModelCardProps = SharedModelCardProps & {
  interactive?: boolean;
  model: ModelCardModel;
  onActivate?: never;
  revealed?: boolean;
  selected?: never;
  variant?: "catalog";
};

type SelectorModelCardProps = SharedModelCardProps & {
  disabled?: boolean;
  descriptionContent?: ReactNode;
  descriptionId?: string;
  descriptionMode?: "inline" | "tooltip";
  model: ModelCardModel;
  onActivate: (model: ModelCardModel, href: string) => void;
  revealed?: never;
  selected: boolean;
  variant: "selector";
};

type ModelCardProps = CatalogueModelCardProps | SelectorModelCardProps;

export function ModelCard(props: Readonly<ModelCardProps>) {
  const msg = useMessages();
  const t = useDictionary();
  const { className, model, testId } = props;
  const presentation = getModelPresentation(model, msg);

  if (props.variant === "selector") {
    const classNames = [
      selectableStyles.control,
      styles.selectorCard,
      className,
    ].filter(Boolean).join(" ");

    return (
      <button
        aria-describedby={props.descriptionMode === "tooltip" ? props.descriptionId : undefined}
        aria-pressed={props.selected}
        className={classNames}
        data-testid={testId}
        disabled={props.disabled}
        onClick={() => props.onActivate(model, presentation.href)}
        type="button"
      >
        <ModelIcon className={styles.selectorIcon} src={presentation.artworkSrc} />
        <span className={styles.selectorCopy}>
          <span className={styles.selectorTitle}><BrandText>{model.name}</BrandText></span>
          <span className={styles.selectorDescription} hidden={props.descriptionMode === "tooltip"} id={props.descriptionId}>
            {props.descriptionContent ?? <BrandText>{presentation.description}</BrandText>}
          </span>
        </span>
      </button>
    );
  }

  const prices = [
    ...Object.values(model.price_by_quality ?? {}),
    ...Object.values(model.price_by_option ?? {}),
    ...(model.estimate_credits === undefined ? [] : [model.estimate_credits]),
  ];
  const minimumPrice = prices.length > 0 ? Math.min(...prices) : null;
  return (
    <CatalogCard
      className={className}
      description={<BrandText>{presentation.description}</BrandText>}
      detail={minimumPrice !== null ? <CreditAmount className={styles.price} value={minimumPrice} /> : null}
      href={props.interactive === false ? undefined : presentation.href}
      icon={<ModelIcon src={presentation.artworkSrc} />}
      label={`${t.modelsCatalog.openGeneratorLabel}: ${model.name}`}
      revealed={props.revealed}
      testId={testId ?? (props.interactive === false ? "catalog-placeholder-card" : undefined)}
      title={<BrandText>{model.name}</BrandText>}
    />
  );
}
