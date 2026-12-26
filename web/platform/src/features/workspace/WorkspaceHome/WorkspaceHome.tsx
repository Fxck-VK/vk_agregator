"use client";

import { BrandText } from "@/components/brand/BrandName/BrandName";
import { WorkspaceStartScreen } from "@/components/layout/WorkspaceStartScreen/WorkspaceStartScreen";

import { useDictionary } from "@/i18n/LocaleProvider";

import type { Dictionary } from "@/i18n/dictionary";
import { InspirationGallery } from "@/features/inspiration/InspirationGallery/InspirationGallery";
import { useRevalidateWorkspaceConversationList } from "@/features/conversations/WorkspaceConversationList/WorkspaceConversationList";
import { PresentationChat } from "@/features/presentations/PresentationChat";
import { presentationChatModelId, presentationWorkspacePath } from "@/features/presentations/route";
import { useReleaseView } from "@/features/release/ReleaseViewProvider";

import { WorkspaceLanding } from "../WorkspaceLanding/WorkspaceLanding";
import { WorkspacePrompt } from "../WorkspacePrompt/WorkspacePrompt";
import { NewChatPrompt } from "../WorkspacePrompt/NewChatPrompt";

import styles from "./WorkspaceHome.module.css";

type WorkspaceSection = keyof Dictionary["workspace"]["sections"];

type WorkspaceHomeProps = {
  access?: "authenticated" | "guest";
  section?: WorkspaceSection;
  chatModelId?: string;
};

export function WorkspaceHome({ access = "authenticated", section = "home", chatModelId }: WorkspaceHomeProps) {
  const t = useDictionary();
  const release = useReleaseView();
  useRevalidateWorkspaceConversationList(access === "authenticated" && section === "chats");
  const content = t.workspace.sections[section];

  if (section === "inspiration") {
    return <InspirationGallery />;
  }

  if (section === "home") {
    return <WorkspaceLanding access={access} />;
  }

  if (section === "chats") {
    const presentation = chatModelId === presentationChatModelId;
    if (presentation && access === "authenticated" && release.allowsPath(presentationWorkspacePath)) {
      return <PresentationChat />;
    }
    return (
      <WorkspaceStartScreen title={t.workspace.startTitle}>
        {access === "authenticated"
          ? <NewChatPrompt modelId={presentation ? undefined : chatModelId} />
          : <WorkspacePrompt access={access} variant="newChat" />}
      </WorkspaceStartScreen>
    );
  }

  return (
    <section aria-labelledby="workspace-title" className={styles.content}>
      <h1 id="workspace-title">{content.title}</h1>
      <p className={styles.description}><BrandText>{content.description}</BrandText></p>
    </section>
  );
}
