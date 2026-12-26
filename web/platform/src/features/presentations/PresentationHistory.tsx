"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { assetPaths } from "@/assets/asset-paths";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { Button } from "@/components/ui/Button/Button";
import { CardSurface } from "@/components/ui/CardSurface/CardSurface";
import { presentationDeckCopy } from "@/i18n/presentation-deck";
import { presentationHistoryCopy as copy } from "@/i18n/presentation-studio";
import Link from "@/i18n/Link";
import { useLocale } from "@/i18n/LocaleProvider";
import { startGenerationPolling } from "@/lib/generation-polling";
import { webBrowserFetch } from "@/lib/web-api/browser";
import { webChatJobSchema } from "@/lib/web-api/contracts";
import { failedPresentationStatuses, presentationStages } from "./deck-generation";
import { presentationHistoryExample } from "./presentation-history.preview";
import { presentationRunPath } from "./route";
import styles from "./PresentationHistory.module.css";

const historySchema = z.object({
  items: z.array(webChatJobSchema.extend({
    conversation_id: z.uuid(),
    title: z.string().min(1),
    created_at: z.iso.datetime({ offset: true }),
    model_name: z.string().optional(),
    failure_code: z.string().optional(),
  })),
  next_cursor: z.string().min(1).optional(),
});

type HistoryPage = z.infer<typeof historySchema>;
type HistoryItem = HistoryPage["items"][number];

const phases = presentationDeckCopy.request;
const stageLabels = [phases.stageQueued, phases.stageWriting, phases.stagePreparing];

function getStatus(item: HistoryItem) {
  if (item.status === "succeeded") {
    return item.failure_code === "answer_missing"
      ? { tone: "failed", label: copy.missing }
      : { tone: "ready", label: copy.ready };
  }
  if (item.status === "cancelled") return { tone: "failed", label: copy.cancelled };
  if (failedPresentationStatuses.has(item.status)) return { tone: "failed", label: copy.failed };
  return { tone: "active", label: stageLabels[presentationStages(item.status)] };
}

export function PresentationHistory({ previewState }: { previewState?: "empty" | "example" }) {
  const locale = useLocale();
  const dateFormat = useMemo(() => new Intl.DateTimeFormat(locale, {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit",
  }), [locale]);
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const [loadedPage, setPage] = useState<HistoryPage>();
  const page: HistoryPage | undefined = previewState
    ? { items: previewState === "example" ? [presentationHistoryExample.item] : [] }
    : loadedPage;
  const [failed, setFailed] = useState(false);
  const polling = useRef<ReturnType<typeof startGenerationPolling> | null>(null);

  useEffect(() => {
    if (previewState) return;
    let active = false;
    const tracker = startGenerationPolling({
      delayMs: 10_000,
      pauseWhenHidden: true,
      poll: async signal => {
        try {
          const query = cursor ? "?" + new URLSearchParams({ cursor }) : "";
          const response = await webBrowserFetch(`/web/v1/presentations${query}`, { signal, cache: "no-store" });
          if (!response.ok) throw new Error("presentation_history");
          const result = historySchema.parse(await response.json());
          if (signal.aborted) return false;
          active = result.items.some(item => getStatus(item).tone === "active");
          setPage(result);
          setFailed(false);
        } catch {
          if (!signal.aborted) setFailed(true);
        }
        return active;
      },
    });
    polling.current = tracker;
    return () => { tracker.stop(); polling.current = null; };
  }, [cursor, previewState]);

  function navigate(next: string[]) {
    setPage(undefined);
    setFailed(false);
    setCursors(next);
  }

  return <section className={styles.history} aria-label={copy.title}>
    {failed && <StateNotice kind="error" action={{ label: copy.retry, onClick: () => polling.current?.refresh() }}>
      {page ? copy.refreshError : copy.loadError}
    </StateNotice>}
    {!page && !failed && <StateNotice kind="loading">{copy.loading}</StateNotice>}
    {!failed && page?.items.length === 0 && <StateNotice>{copy.empty}</StateNotice>}
    {page && page.items.length > 0 && <ul className={styles.list}>
      {page.items.map(item => {
        const { tone, label } = getStatus(item);
        const title = item.title.startsWith(copy.titlePrefix)
          ? item.title.slice(copy.titlePrefix.length).trim() || item.title
          : item.title;
        const titleId = `presentation-title-${item.job_id}`;
        const detailsId = `presentation-details-${item.job_id}`;
        const statusId = `presentation-status-${item.job_id}`;
        return <li key={item.job_id}>
          <Link href={previewState ? presentationHistoryExample.path : presentationRunPath(item.conversation_id, item.job_id, tone === "ready")}
            className={styles.link} prefetch={false}
            aria-labelledby={titleId} aria-describedby={`${detailsId} ${statusId}`}>
            <CardSurface className={styles.row}>
              <span className={styles.icon} aria-hidden="true">
                <AssetIcon iconName="presentations" source={assetPaths.icons.plans.presentationGeneration} />
              </span>
              <div className={styles.details}>
                <strong id={titleId}>{title}</strong>
                <span id={detailsId}><time dateTime={item.created_at}>{dateFormat.format(new Date(item.created_at))}</time>
                  {item.model_name && <> · {item.model_name}</>}</span>
              </div>
              <span className={styles.status} data-tone={tone} id={statusId}>{label}</span>
              <AssetIcon className={styles.chevron} iconName="chevron-right" source={assetPaths.icons.ui.faqArrow} />
            </CardSurface>
          </Link>
        </li>;
      })}
    </ul>}
    {(cursor || page?.next_cursor) && <div className={styles.pagination}>
      <Button variant="outline" disabled={!cursor} onClick={() => navigate(cursors.slice(0, -1))}>{copy.newer}</Button>
      <Button variant="outline" disabled={!page?.next_cursor} onClick={() => {
        if (page?.next_cursor) navigate([...cursors, page.next_cursor]);
      }}>{copy.older}</Button>
    </div>}
  </section>;
}
