import { assetPaths } from "@/assets/asset-paths";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { WorkspacePageFrame } from "@/components/layout/WorkspacePageFrame/WorkspacePageFrame";
import { CatalogCard } from "@/components/ui/CatalogCard/CatalogCard";
import { CreditAmount } from "@/components/ui/CreditAmount/CreditAmount";
import { loadPresentationQuote } from "@/features/presentations/access.server";
import { presentationWorkspacePath } from "@/features/presentations/route";
import { getRequestReleaseState } from "@/features/release/server";
import previewPrices from "@/features/session/presentation-prices.preview.json";
import { getTranslator } from "@/i18n/messages";
import { getRequestDictionary, getRequestLocale, notFound } from "@/i18n/server";

import styles from "./page.module.css";

export default async function WorkflowsPage() {
  const release = await getRequestReleaseState();
  if (release.view !== "dev") notFound();

  const [t, locale, quote] = await Promise.all([
    getRequestDictionary(),
    getRequestLocale(),
    release.localSimulation ? null : loadPresentationQuote(),
  ]);
  const msg = getTranslator(locale);
  const price = release.localSimulation ? previewPrices.textOnly : quote?.credits;
  const audioDownloadTitle = msg("audioDownload.title");

  return (
    <WorkspacePageFrame>
      <section aria-labelledby="workflows-title" className={styles.catalog}>
        <h1 id="workflows-title">{t.navigation.workflows}</h1>
        <div className={styles.grid}>
          <CatalogCard
            description={msg("workflows.presentationsDescription")}
            detail={price === undefined
              ? <span className={styles.price}>{msg("workflows.priceUnavailable")}</span>
              : <CreditAmount className={styles.price} prefix={release.localSimulation ? "≈" : undefined} value={price} />}
            heading="h2"
            href={presentationWorkspacePath}
            icon={<span aria-hidden="true" className={styles.icon}>
              <AssetIcon iconName="presentations" source={assetPaths.icons.plans.presentationGeneration} />
            </span>}
            label={t.navigation.presentations}
            title={t.navigation.presentations}
          />
          <CatalogCard
            description={msg("audioDownload.description")}
            heading="h2"
            href="/app/audio-download?from=workflows"
            icon={<span aria-hidden="true" className={styles.icon}>
              <AssetIcon iconName="download" source="/assets/icons/ui/download-white.svg" />
            </span>}
            label={audioDownloadTitle}
            title={audioDownloadTitle}
          />
        </div>
      </section>
    </WorkspacePageFrame>
  );
}
