"use client";

import { useEffect, useRef, useState, type ComponentProps, type MouseEvent } from "react";

import { AssetIcon } from "@/components/icons/AssetIcon";
import { MediaPreviewDialogTemplate, MediaPreviewPromptHeader } from "@/components/media/MediaPreviewDialogTemplate/MediaPreviewDialogTemplate";
import { MediaVideo } from "@/components/media/MediaVideo/MediaVideo";
import { VideoPlayer } from "@/components/media/VideoPlayer/VideoPlayer";
import { StateNotice } from "@/components/ui/AsyncState/AsyncState";
import { getModelPresentation } from "@/features/models/ModelCard/model-card-content";
import { ModelIcon } from "@/features/models/ModelIcon/ModelIcon";
import { useDictionary, useMessages } from "@/i18n/LocaleProvider";

import fileCardStyles from "../FileCard/FileCard.module.css";
import filePreviewStyles from "../FilePreviewDialog/FilePreviewDialog.module.css";
import styles from "./VideoFiles.module.css";
import { videoArtifactPath } from "./video-data";

export type VideoPreviewItem = {
  id: string;
  width: number;
  height: number;
  title: string;
  prompt?: string;
  model?: { id: string; name: string };
  details?: string;
  aspectRatio?: string;
};

function videoDimensions(item: VideoPreviewItem) {
  if (item.width > 0 && item.height > 0) return { width: item.width, height: item.height };
  const [width, height] = item.aspectRatio?.split(":").map(Number) ?? [];
  return width > 0 && height > 0 ? { width, height } : { width: 16, height: 9 };
}

type VideoFileFrameProps = { item: VideoPreviewItem } & Pick<ComponentProps<typeof MediaVideo>, "loop" | "onCanPlay" | "videoRef">;

function VideoFileFrame({ item, ...playback }: Readonly<VideoFileFrameProps>) {
  return (
    <MediaVideo
      {...videoDimensions(item)}
      aria-hidden="true"
      fit="cover"
      loading="lazy"
      muted
      passive
      playsInline
      preload="metadata"
      src={videoArtifactPath(item.id)}
      tabIndex={-1}
      {...playback}
    />
  );
}

export function VideoFilePreviewButton({ item, onOpen }: Readonly<{
  item: VideoPreviewItem;
  onOpen: (event: MouseEvent<HTMLButtonElement>) => void;
}>) {
  const t = useDictionary();
  const msg = useMessages();
  const { width, height } = videoDimensions(item);
  const videoRef = useRef<HTMLVideoElement>(null);
  const isHovered = useRef(false);

  function playCardVideo() {
    const video = videoRef.current;
    if (isHovered.current && video?.hasAttribute("src") && video.paused) {
      void video.play().catch(() => undefined);
    }
  }

  function resetCardVideo() {
    isHovered.current = false;
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) video.pause();
    if (video.currentTime > 0) video.currentTime = 0;
  }

  return (
    <>
      <button
        aria-label={msg("fileCard.openFileValue", { value1: item.title })}
        className={`${fileCardStyles.mediaLink} ${styles.trigger}`}
        onClick={event => {
          resetCardVideo();
          onOpen(event);
        }}
        onPointerEnter={event => {
          if (event.pointerType === "touch") return;
          isHovered.current = true;
          playCardVideo();
        }}
        onPointerLeave={resetCardVideo}
        style={{ aspectRatio: `${width} / ${height}` }}
        type="button"
      >
        <VideoFileFrame item={item} loop onCanPlay={playCardVideo} videoRef={videoRef} />
        <span aria-hidden="true" className={fileCardStyles.mediaOverlay} />
      </button>
      <a aria-label={`${t.files.download}: ${item.title}`} className={fileCardStyles.downloadLabel} download href={videoArtifactPath(item.id)}>
        <AssetIcon className={fileCardStyles.actionIcon} iconName="download" source="/assets/icons/ui/download-white.svg" />
        <span>{t.files.download}</span>
      </a>
    </>
  );
}

export function VideoFilePreviewDialog({ items, selectedIndex, onSelect, onClose, returnFocusTo }: Readonly<{
  items: readonly VideoPreviewItem[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  onClose: () => void;
  returnFocusTo?: HTMLButtonElement | null;
}>) {
  const t = useDictionary();
  const [feedback, setFeedback] = useState<{ id: string; text: string; error?: boolean }>();
  const [copiedID, setCopiedID] = useState<string>();
  const selected = items[selectedIndex];

  useEffect(() => () => {
    if (returnFocusTo?.isConnected) returnFocusTo.focus();
  }, [returnFocusTo]);

  if (!selected) return null;

  async function copyPrompt(item: VideoPreviewItem) {
    if (!item.prompt) return;
    try {
      await navigator.clipboard.writeText(item.prompt);
      setCopiedID(item.id);
      setFeedback(undefined);
    } catch {
      setFeedback({ id: item.id, text: t.files.previewCopyFailure, error: true });
    }
  }

  async function share(item: VideoPreviewItem) {
    const url = new URL(videoArtifactPath(item.id), window.location.origin).href;
    try {
      if (navigator.share) await navigator.share({ title: item.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setFeedback({ id: item.id, text: t.files.previewLinkCopied });
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setFeedback({ id: item.id, text: t.files.previewShareFailure, error: true });
      }
    }
  }

  return (
    <MediaPreviewDialogTemplate
      ariaLabel={`${t.files.previewDialogLabel}: ${selected.title}`}
      closeLabel={t.files.closePreview}
      getActions={item => ({
        download: { ariaLabel: t.files.previewDownloadLabel, download: true, href: videoArtifactPath(item.id), label: t.files.download },
        feedback: feedback?.id === item.id
          ? <StateNotice inline kind={feedback.error ? "error" : "success"}>{feedback.text}</StateNotice>
          : null,
        share: { ariaLabel: t.files.previewShareLabel, label: t.files.previewShare, onClick: () => void share(item) },
      })}
      getItemKey={item => item.id}
      getPreviewDimensions={videoDimensions}
      getThumbnailLabel={item => `${t.files.previewSelectFile}: ${item.title}`}
      infoPanel={item => <VideoFileInfo item={item} isCopied={copiedID === item.id} onCopy={() => void copyPrompt(item)} />}
      items={items}
      nextLabel={t.files.previewNextFile}
      onClose={onClose}
      onSelect={index => {
        setCopiedID(undefined);
        setFeedback(undefined);
        onSelect(index);
      }}
      previousLabel={t.files.previewPreviousFile}
      renderPreview={item => {
        const { width, height } = videoDimensions(item);
        return <VideoPlayer aspectRatio={width / height} autoPlayMuted layout="preview" source={{ src: videoArtifactPath(item.id) }} title={item.title} />;
      }}
      renderThumbnail={item => <VideoFileFrame item={item} />}
      selectedIndex={selectedIndex}
      testIdPrefix="video-file-preview"
      thumbnailRailLabel={t.files.previewFilesLabel}
    />
  );
}

function VideoFileInfo({ item, isCopied, onCopy }: Readonly<{
  item: VideoPreviewItem;
  isCopied: boolean;
  onCopy: () => void;
}>) {
  const t = useDictionary();
  const msg = useMessages();

  return (
    <div className={styles.info}>
      <div className={filePreviewStyles.modelHeader}>
        {item.model ? <ModelIcon className={filePreviewStyles.modelIcon} src={getModelPresentation(item.model, msg).artworkSrc} /> : null}
        <strong>{item.model?.name ?? item.title}</strong>
      </div>
      {item.details ? <p className={styles.details}>{item.details}</p> : null}
      {item.prompt ? (
        <section className={styles.prompt}>
          <MediaPreviewPromptHeader className={styles.promptHeader} copiedLabel={t.files.previewPromptCopied} copyLabel={t.files.previewCopyPrompt} isCopied={isCopied} onCopy={onCopy} title={t.files.previewPromptTitle} />
          <div className={filePreviewStyles.promptBody}>
            <p className={filePreviewStyles.promptExpanded}>{item.prompt}</p>
          </div>
        </section>
      ) : null}
    </div>
  );
}
