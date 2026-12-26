"use client";

import { assetPaths } from "@/assets/asset-paths";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { LoadingIndicator } from "@/components/ui/AsyncState/AsyncState";
import { RetryAction } from "@/components/ui/AsyncState/RetryAction";
import buttonStyles from "@/components/ui/Button/Button.module.css";
import { useOptionalWorkspaceAccount } from "@/features/account/WorkspaceAccount/WorkspaceAccount";
import { useDictionary, useMessages } from "@/i18n/LocaleProvider";
import Link from "@/i18n/Link";
import { presentationWorkspacePath } from "@/features/presentations/route";


import { usePathname } from "@/i18n/navigation";
import type { ReactNode } from "react";

import { WorkspaceModelSelector } from "@/features/models/WorkspaceModelSelector/WorkspaceModelSelector";
import type { Dictionary } from "@/i18n/dictionary";

import { BalanceTopUpButton } from "./BalanceTopUpButton";
import { SubscriptionPlansButton } from "./SubscriptionPlansButton";
import styles from "./WorkspaceHeader.module.css";

type WorkspaceHeaderProps = {
  balance: number | null;
  trailingAction?: ReactNode;
};

function getWorkspaceHeaderTitle(pathname: string | null, t: Dictionary) {
  if (pathname === "/app/inspiration" || pathname?.startsWith("/app/inspiration/")) {
    return t.navigation.inspiration;
  }

  switch (pathname) {
    case "/app/chats":
      return t.navigation.chats;
    case "/app/files":
      return t.navigation.files;
    case "/app/models":
      return t.navigation.models;
    case "/app/music":
    case "/app/speech":
    case "/app/audio-download":
      return t.navigation.audio;
    case "/app/workflows":
      return t.navigation.workflows;
    case presentationWorkspacePath:
      return t.navigation.presentations;
    case "/app/profile":
      return t.navigation.profile;
    default:
      return t.navigation.workspace;
  }
}

export function WorkspaceHeader({ balance, trailingAction }: WorkspaceHeaderProps) {
  const account = useOptionalWorkspaceAccount();
  balance = account ? account.balance : balance;
  const t = useDictionary();
  const msg = useMessages();
  const pathname = usePathname();
  const title = getWorkspaceHeaderTitle(pathname, t);
  const isMusic = pathname === "/app/music";
  const isBalanceLoading = balance === null;

  return (
    <>
      <header aria-label={title} className={styles.header} data-testid="workspace-header" data-music-header={isMusic || undefined}>
        <div className={styles.leading}>
          {pathname === presentationWorkspacePath ? null : <WorkspaceModelSelector />}
        </div>
        <div className={styles.trailing}>
          {isMusic ? (
            <Link aria-label={msg("music.studio.myTracks")} className={`${buttonStyles.button} ${buttonStyles.outline} ${styles.musicTracks}`}
              href="/app/files?category=music">
              <AssetIcon iconName="file-library" source={assetPaths.icons.features.fileLibrary} />
              <span className={styles.musicTracksLabel}>{msg("music.studio.myTracks")}</span>
            </Link>
          ) : null}
          {trailingAction ?? (
            <>
              {account?.failed && isBalanceLoading ? <RetryAction iconOnly label={t.preloading.balanceRetry} onClick={account.retry} /> : balance === null ? (
                <span
                  aria-busy="true"
                  aria-label={t.workspace.balanceLoading}
                  className={styles.balance}
                  data-testid="workspace-balance"
                >
                  <LoadingIndicator label={t.workspace.balanceLoading} className={styles.balanceLoading} />
                </span>
              ) : (
                <BalanceTopUpButton balance={balance} className={styles.balance} />
              )}
              {account?.failed && !isBalanceLoading ? <RetryAction iconOnly label={t.preloading.balanceRetry} onClick={account.retry} /> : null}
              <SubscriptionPlansButton className={styles.tariffButton} />
            </>
          )}
        </div>
      </header>
    </>
  );
}
