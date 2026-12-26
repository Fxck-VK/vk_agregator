"use client";

import { useEffect } from "react";
import { WorkspacePageFrame } from "@/components/layout/WorkspacePageFrame/WorkspacePageFrame";
import { LandingArrow } from "@/components/public/landing/LandingPrimitives";
import buttonStyles from "@/components/ui/Button/Button.module.css";
import { useWorkspaceAccountSnapshot } from "@/features/account/WorkspaceAccount/WorkspaceAccount";
import { pageChoiceStore } from "@/features/local-development/page-choice-store";
import { presentationHistoryCopy as historyCopy } from "@/i18n/presentation-studio";
import { useDictionary } from "@/i18n/LocaleProvider";
import Link from "@/i18n/Link";
import { useRouter } from "@/i18n/navigation";
import { PresentationHistory } from "./PresentationHistory";
import { PresentationStudio } from "./PresentationStudio";
import { PresentationViewer } from "./PresentationViewer";
import type { DeckRun } from "./deck-run";
import { presentationHistoryExample } from "./presentation-history.preview";
import { presentationWorkspacePath } from "./route";
import styles from "./Studio.module.css";

const previewModes = [
  { id: "empty", label: historyCopy.emptyPreview },
  { id: "example", label: historyCopy.filledPreview },
] as const;

export function PresentationWorkspace({ run, newPresentation = false, viewPresentation = false, preview, emptyPreview = false, openExample = false }: {
  run?: DeckRun;
  newPresentation?: boolean;
  viewPresentation?: boolean;
  preview: boolean;
  emptyPreview?: boolean;
  openExample?: boolean;
}) {
  const { profile } = useWorkspaceAccountSnapshot();
  const t = useDictionary();
  const example = preview && openExample ? presentationHistoryExample : undefined;
  const viewerRun = !newPresentation && viewPresentation && run?.job ? run : undefined;
  const viewer = Boolean(example || viewerRun);
  const studio = !viewer && (newPresentation || Boolean(run));
  const previewState = preview ? (emptyPreview ? "empty" : "example") : undefined;
  const historyPath = presentationWorkspacePath + (previewState === "empty" ? "?preview=empty" : "");
  const newPath = `${presentationWorkspacePath}?new=1${previewState === "empty" ? "&preview=empty" : ""}`;
  const back = <Link href={historyPath} className={`${buttonStyles.button} ${buttonStyles.outline} ${styles.workspaceAction}`}>
    <LandingArrow direction="left" /> {historyCopy.title}
  </Link>;
  if (viewer) return <WorkspacePageFrame>
    <PresentationViewer key={[profile.account_id, viewerRun?.conversation, viewerRun?.job, example?.path].join(":")}
      back={back} accountId={preview ? undefined : profile.account_id} run={viewerRun} example={example} />
  </WorkspacePageFrame>;

  return <WorkspacePageFrame>
    <section className={styles.workspacePage} aria-labelledby="workspace-presentations-title">
      <header className={studio ? `${styles.workspaceIntro} ${styles.studioIntro}` : styles.workspaceIntro}>
        {studio ? <>
          {back}
          <h1 id="workspace-presentations-title" className={styles.srOnly}>{t.navigation.presentations}</h1>
        </> : <div className={styles.workspaceTitleRow}>
          <h1 id="workspace-presentations-title">{t.navigation.presentations}</h1>
          <Link href={newPath} className={`${buttonStyles.button} ${buttonStyles.outline} ${styles.workspaceAction}`}>
            {historyCopy.newPresentation}
          </Link>
        </div>}
      </header>
      {studio ? <PresentationStudio key={[profile.account_id, run?.conversation, run?.job].join(":")}
        accountId={preview ? undefined : profile.account_id} initialRun={run}
        local={preview} localApiUnavailable={preview} workspace /> : <>
        {previewState && <PresentationPreviewSwitch active={previewState} />}
        <PresentationHistory key={profile.account_id} previewState={previewState} />
      </>}
    </section>
  </WorkspacePageFrame>;
}

function PresentationPreviewSwitch({ active }: { active: "empty" | "example" }) {
  const router = useRouter();
  useEffect(() => pageChoiceStore.register({
    id: "presentation-history",
    title: historyCopy.previewLabel,
    localOnly: true,
    value: active,
    options: previewModes,
    onChange: mode => {
      if (mode !== "empty" && mode !== "example" || mode === active) return;
      router.replace(presentationWorkspacePath + (mode === "empty" ? "?preview=empty" : ""), { scroll: false });
    },
  }), [active, router]);
  return null;
}
