"use client";

import { useDictionary, useLocale } from "@/i18n/LocaleProvider";


import Link from "@/i18n/Link";
import { useState } from "react";

import { assetPaths } from "@/assets/asset-paths";
import { MediaImage } from "@/components/media/MediaImage/MediaImage";
import { CardSurface } from "@/components/ui/CardSurface/CardSurface";
import { MasonryGrid } from "@/components/ui/MasonryGrid/MasonryGrid";
import { ScrollArea } from "@/components/ui/ScrollArea/ScrollArea";
import selectableStyles from "@/components/ui/selectable-control.module.css";
import { InspirationExampleCard } from "@/features/inspiration/InspirationExampleCard/InspirationExampleCard";
import { selectInspirationExamples } from "@/features/inspiration/inspiration-examples";
import { useWorkspaceModelSelection } from "@/features/models/WorkspaceModelSelection/WorkspaceModelSelection";
import { ImageAspectRatioIcon } from "../ImageAspectRatioSelector/ImageAspectRatioSelector";
import { ImageTemplateIcon } from "../ImageTemplatePicker/ImageTemplatePicker";

import styles from "./ImageGenerationGuide.module.css";

type GuideTab = "guide" | "examples";

function IdeaPreview() {
  const { imageGeneration: { guide } } = useDictionary();
  return (
    <>
      <span className={styles.visualLabel}>{guide.ideaLabel}</span>
      <blockquote className={styles.ideaPrompt}>{guide.promptExample}</blockquote>
      <span className={styles.ideaHint}>
        <svg aria-hidden="true" className={styles.controlIcon} viewBox="0 0 24 24">
          <path d="m10 4 2.2 5.8L18 12l-5.8 2.2L10 20l-2.2-5.8L2 12l5.8-2.2L10 4ZM19 2l1 2.5L22.5 5.5 20 6.5 19 9l-1-2.5-2.5-1L18 4.5 19 2Z" />
        </svg>
        {guide.anyIdea}
      </span>
    </>
  );
}

function ParametersPreview() {
  const { imageGeneration: { guide } } = useDictionary();
  return (
    <>
      <span className={styles.visualLabel}>{guide.parametersLabel}</span>
      <div aria-hidden="true" className={styles.parameterIcons}>
        <span className={styles.parameterIcon}><ImageTemplateIcon /></span>
        <span className={styles.parameterPlus}>+</span>
        <span className={styles.parameterIcon}><ImageAspectRatioIcon ratio={guide.aspectControl} /></span>
      </div>
      <div className={styles.parameterTags}>
        <span>{guide.referenceControl}</span>
        <span>{guide.aspectControl}</span>
      </div>
    </>
  );
}

export function ImageGenerationGuide() {
  const t = useDictionary();
  const [activeTab, setActiveTab] = useState<GuideTab>("guide");
  const workspaceModelSelection = useWorkspaceModelSelection();
  const locale = useLocale();
  const guide = t.imageGeneration.guide;
  const examples = selectInspirationExamples(
    workspaceModelSelection?.selectedModelId,
    6,
    "image",
    { fillFromCollection: true },
    locale,
  );

  return (
    <section aria-label={guide.tabsLabel} className={styles.root}>
      <ScrollArea
        className={styles.tabsScroll}
        orientation="horizontal"
        viewportClassName={styles.tabs}
        viewportProps={{ "aria-label": guide.tabsLabel, role: "tablist" }}
      >
        <button
          aria-controls="image-generation-guide-panel"
          aria-selected={activeTab === "guide"}
          className={styles.tab}
          id="image-generation-guide-tab"
          onClick={() => setActiveTab("guide")}
          role="tab"
          type="button"
        >
          {guide.howToTab}
        </button>
        <button
          aria-controls="image-generation-examples-panel"
          aria-selected={activeTab === "examples"}
          className={styles.tab}
          id="image-generation-examples-tab"
          onClick={() => setActiveTab("examples")}
          role="tab"
          type="button"
        >
          {guide.examplesTab}
        </button>
      </ScrollArea>

      {activeTab === "guide" ? (
        <div
          aria-labelledby="image-generation-guide-tab"
          className={styles.panel}
          id="image-generation-guide-panel"
          role="tabpanel"
        >
          <ol className={styles.steps}>
            {guide.steps.map((step, index) => (
              <li className={styles.step} data-testid="image-generation-guide-step" key={step.number}>
                <CardSurface className={`${styles.visual} ${index === 2 ? styles.resultVisual : ""}`} interactive={false} role="presentation">
                  {index === 0 ? <IdeaPreview /> : null}
                  {index === 1 ? <ParametersPreview /> : null}
                  {index === 2 ? <MediaImage
                    alt={guide.resultPreviewLabel}
                    fit="cover"
                    height={1086}
                    loading="lazy"
                    passive
                    src={assetPaths.images.imageGeneration.candyWonderland}
                    width={1448}
                  /> : null}
                </CardSurface>
                <span className={styles.stepNumber}>{step.number}</span>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div
          aria-labelledby="image-generation-examples-tab"
          className={styles.panel}
          id="image-generation-examples-panel"
          role="tabpanel"
        >
          <MasonryGrid>
            {examples.map((example) => (
              <li key={example.id}>
                <InspirationExampleCard example={example} />
              </li>
            ))}
          </MasonryGrid>
          <div className={`${selectableStyles.actionItems} ${styles.examplesFooter}`}>
            <Link className={`${selectableStyles.control} ${styles.viewMoreExamples}`} href="/app/inspiration">
              {guide.viewMoreExamples}
            </Link>
          </div>
        </div>
      )}
    </section>
  );
}
