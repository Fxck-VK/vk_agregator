"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type SyntheticEvent } from "react";

import { AssetIcon } from "@/components/icons/AssetIcon";
import { MediaState } from "@/components/ui/AsyncState/AsyncState";
import { PopoverPanel } from "@/components/ui/PopoverPanel/PopoverPanel";
import selectableStyles from "@/components/ui/selectable-control.module.css";
import { useMessages } from "@/i18n/LocaleProvider";

import styles from "./VideoPlayer.module.css";

const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];

export type VideoSource = {
  src: string;
  type?: "application/vnd.apple.mpegurl" | "video/mp4" | "video/webm";
};

type VideoPlayerProps = {
  aspectRatio?: number;
  autoPlayMuted?: boolean;
  deferPoster?: boolean;
  download?: boolean;
  layout?: "wide" | "message" | "preview";
  poster?: string;
  source?: VideoSource;
  title: string;
};

type PlayerIcon = "play" | "pause" | "sound" | "soundLow" | "muted" | "speed" | "fullscreen" | "exitFullscreen" | "pictureInPicture";

const iconPaths: Record<PlayerIcon, string> = {
  play: "M8 5v14l11-7z",
  pause: "M9 5v14m6-14v14",
  sound: "M3 9h4l5-4v14l-5-4H3zm12 0a4 4 0 0 1 0 6m2-8a7 7 0 0 1 0 10",
  soundLow: "M3 9h4l5-4v14l-5-4H3zm12 0a4 4 0 0 1 0 6",
  muted: "M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5",
  speed: "M20.7 10a9 9 0 1 1-3.1-5M12 12l8-5",
  fullscreen: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5",
  exitFullscreen: "M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5",
  pictureInPicture: "M3 5h18v14H3zm10 7h8v7h-8z",
};

function VideoIcon({ name }: Readonly<{ name: PlayerIcon }>) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill={name === "play" ? "currentColor" : "none"}
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d={iconPaths[name]} />
    </svg>
  );
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function updateTimeline(input: HTMLInputElement | null, video: HTMLVideoElement) {
  if (!input || !Number.isFinite(video.duration) || video.duration <= 0) return;
  const position = Math.min(video.currentTime, video.duration);
  input.value = String(position);
  input.style.setProperty("--video-played", `${position / video.duration * 100}%`);
}

export function VideoPlayer(props: Readonly<VideoPlayerProps>) {
  const [attempt, setAttempt] = useState(0);
  return <VideoPlayerSession {...props} key={`${props.source?.src}:${props.source?.type}:${attempt}`}
    onRetry={() => setAttempt(value => value + 1)} />;
}

function VideoPlayerSession({
  aspectRatio = 16 / 9, autoPlayMuted = false, deferPoster = false, download = false, layout = "wide", onRetry, poster, source, title,
}: Readonly<VideoPlayerProps & { onRetry: () => void }>) {
  const msg = useMessages();
  const playerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const timelineRef = useRef<HTMLInputElement>(null);
  const speedButtonRef = useRef<HTMLButtonElement>(null);
  const volumeRef = useRef<HTMLButtonElement>(null);
  const volumeGroupRef = useRef<HTMLDivElement>(null);
  const volumePointerType = useRef("");
  const lastAudibleVolume = useRef(1);
  const spacePauseActiveRef = useRef(false);
  const speedPanelId = useId();
  const [isSpeedPanelOpen, setSpeedPanelOpen] = useState(false);
  const [touchVolumeOpen, setTouchVolumeOpen] = useState(false);
  const [volumeDismissed, setVolumeDismissed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [hasPlaybackError, setHasPlaybackError] = useState(false);
  const [isWaiting, setIsWaiting] = useState(false);
  const [posterRequested, setPosterRequested] = useState(false);
  const [volume, setVolume] = useState(autoPlayMuted ? 0 : 1);
  const [fullscreenContainer, setFullscreenContainer] = useState<HTMLElement | null>(null);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [canPictureInPicture, setCanPictureInPicture] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentSecond, setCurrentSecond] = useState(0);
  const [speed, setSpeed] = useState(1);
  const usesPreviewFrame = layout !== "wide";
  const sourceURL = source?.src;
  const activePoster = !deferPoster || posterRequested ? poster : undefined;
  const frameStyle = {
    "--video-player-ratio": aspectRatio,
    "--video-player-poster": activePoster ? `url("${activePoster}")` : "none",
  } as CSSProperties;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playing || isWaiting) return;

    let frameId: number;
    function syncFrame() {
      if (!video || video.paused || video.ended) return;
      updateTimeline(timelineRef.current, video);
      frameId = requestAnimationFrame(syncFrame);
    }

    frameId = requestAnimationFrame(syncFrame);
    return () => cancelAnimationFrame(frameId);
  }, [playing, isWaiting, hasPlaybackError]);

  useEffect(() => {
    function syncFullscreen() {
      const player = playerRef.current;
      const fullscreen = document.fullscreenElement === player;
      setFullscreenContainer(fullscreen ? player : null);
      setSpeedPanelOpen(false);
    }
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    if (!touchVolumeOpen) return;
    function closeVolumeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !volumeGroupRef.current?.contains(event.target)) {
        setTouchVolumeOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeVolumeOutside);
    return () => document.removeEventListener("pointerdown", closeVolumeOutside);
  }, [touchVolumeOpen]);

  useEffect(() => {
    const video = videoRef.current;
    if (!deferPoster || posterRequested || !poster || !sourceURL || !video) return;

    if (typeof IntersectionObserver === "undefined") {
      // Match server HTML until hydration, then load normally in older browsers.
      const timer = window.setTimeout(() => setPosterRequested(true), 0);
      return () => window.clearTimeout(timer);
    }

    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setPosterRequested(true);
        observer.disconnect();
      }
    }, { rootMargin: "400px 0px" });
    observer.observe(video);
    return () => observer.disconnect();
  }, [deferPoster, posterRequested, poster, hasPlaybackError, sourceURL]);

  useEffect(() => {
    const blockSpaceEvent = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };

    const pauseWithSpace = (event: KeyboardEvent) => {
      if (event.code !== "Space") {
        return;
      }

      if (spacePauseActiveRef.current) {
        blockSpaceEvent(event);
        return;
      }

      const target = event.target;
      const video = videoRef.current;
      if (
        !video
        || video.paused
        || video.ended
        || event.defaultPrevented
        || (target instanceof HTMLElement && (
          target.isContentEditable
          || target.closest("input, textarea, select, button, a, [role='button'], [contenteditable='true']")
          || (target.closest("[data-ui='video-player']") && !playerRef.current?.contains(target))
        ))
      ) {
        return;
      }

      spacePauseActiveRef.current = true;
      blockSpaceEvent(event);
      video.pause();
    };

    const finishSpacePause = (event: KeyboardEvent) => {
      if (event.code !== "Space" || !spacePauseActiveRef.current) {
        return;
      }

      blockSpaceEvent(event);
      spacePauseActiveRef.current = false;
    };

    const resetSpacePause = () => {
      spacePauseActiveRef.current = false;
    };

    window.addEventListener("keydown", pauseWithSpace, true);
    window.addEventListener("keyup", finishSpacePause, true);
    window.addEventListener("blur", resetSpacePause);
    return () => {
      window.removeEventListener("keydown", pauseWithSpace, true);
      window.removeEventListener("keyup", finishSpacePause, true);
      window.removeEventListener("blur", resetSpacePause);
    };
  }, []);

  function updateDuration(event: SyntheticEvent<HTMLVideoElement>) {
    const element = event.currentTarget;
    setDuration(Number.isFinite(element.duration) ? element.duration : 0);
    setCanPictureInPicture(document.pictureInPictureEnabled === true && typeof element.requestPictureInPicture === "function");
    setCanFullscreen(document.fullscreenEnabled === true && typeof playerRef.current?.requestFullscreen === "function");
  }

  function syncPosition(element: HTMLVideoElement) {
    updateTimeline(timelineRef.current, element);
    setCurrentSecond(Math.floor(element.currentTime));
  }

  function togglePlayback() {
    const element = videoRef.current;
    if (!element) return;
    if (!element.paused && !element.ended) {
      element.pause();
      return;
    }

    setPosterRequested(true);
    setHasStarted(true);
    setPlaying(true);
    void element.play()?.catch(() => {
      if (videoRef.current !== element || !element.paused) return;
      setHasStarted(hasStarted);
      setPlaying(false);
      setIsWaiting(false);
    });
  }

  function playFromOverlay() {
    videoRef.current?.focus({ preventScroll: true });
    togglePlayback();
  }

  function toggleFullscreen() {
    if (document.fullscreenElement === playerRef.current) void document.exitFullscreen().catch(() => undefined);
    else void playerRef.current?.requestFullscreen().catch(() => undefined);
  }

  function selectSpeed(rate: number) {
    if (videoRef.current) videoRef.current.playbackRate = rate;
    setSpeedPanelOpen(false);
    speedButtonRef.current?.focus();
  }

  function syncVolume(element: HTMLVideoElement) {
    if (element.volume > 0) lastAudibleVolume.current = element.volume;
    setVolume(element.muted ? 0 : element.volume);
  }

  function toggleSound(event: MouseEvent<HTMLButtonElement>) {
    setVolumeDismissed(false);
    if (event.detail > 0 && volumePointerType.current === "touch" && !touchVolumeOpen) {
      setTouchVolumeOpen(true);
      return;
    }

    const element = videoRef.current;
    if (!element) return;
    if (element.muted || element.volume === 0) {
      if (element.volume === 0) element.volume = lastAudibleVolume.current;
      element.muted = false;
    } else {
      element.muted = true;
    }
    syncVolume(element);
  }

  function togglePictureInPicture() {
    const element = videoRef.current;
    if (!element) return;
    const request = document.pictureInPictureElement === element ? document.exitPictureInPicture() : element.requestPictureInPicture();
    void request.catch(() => undefined);
  }

  if (!source || hasPlaybackError) {
    return (
      <div className={styles.frame} data-layout={layout} data-ui="video-player" style={frameStyle}
        aria-label={hasPlaybackError ? undefined : title} role={hasPlaybackError ? undefined : "img"}>
        {hasPlaybackError ? (
          <MediaState state="error" label={msg("videoPlayer.videoIsTemporarilyUnavailable")}
            retry={{ label: msg("chatComposer.uploadFailedRetry"), onClick: onRetry }} />
        ) : (
          <>
            <span aria-hidden="true" className={styles.playIcon}>▶</span>
            <span className={styles.placeholder}>{msg("videoPlayer.videoIsComingSoon")}</span>
          </>
        )}
      </div>
    );
  }

  const position = Math.min(duration, currentSecond);
  return (
    <div className={styles.frame} data-layout={layout} data-ui="video-player"
      onFocusCapture={() => setPosterRequested(true)} ref={playerRef} style={frameStyle}>
      <video
        aria-label={title} autoPlay={autoPlayMuted} className={styles.video} muted={autoPlayMuted} poster={activePoster}
        onCanPlay={() => setIsWaiting(false)}
        onClick={togglePlayback}
        onDurationChange={updateDuration}
        onEnded={event => {
          syncPosition(event.currentTarget);
          setPlaying(false);
          setIsWaiting(false);
        }}
        onError={() => setHasPlaybackError(true)}
        onLoadedMetadata={updateDuration}
        onPause={event => {
          syncPosition(event.currentTarget);
          setPlaying(false);
        }}
        onPlay={() => { setHasStarted(true); setPlaying(true); }}
        onPlaying={() => setIsWaiting(false)}
        onRateChange={event => setSpeed(event.currentTarget.playbackRate)}
        onSeeked={event => {
          const element = event.currentTarget;
          syncPosition(element);
          setPlaying(!element.paused && !element.ended);
        }}
        onTimeUpdate={event => syncPosition(event.currentTarget)}
        onVolumeChange={event => syncVolume(event.currentTarget)}
        onWaiting={() => setIsWaiting(true)}
        playsInline preload={usesPreviewFrame ? "metadata" : "none"} ref={videoRef}
        src={source.type ? undefined : source.src} tabIndex={-1}
      >
        {source.type ? <source src={source.src} type={source.type} onError={() => setHasPlaybackError(true)} /> : null}
        {msg("videoPlayer.yourBrowserDoesNotSupportVideoPlayback")}
      </video>
      {isWaiting && playing
        ? <div className={styles.waiting}><MediaState label={msg("videoPlayer.loading")} /></div> : null}
      {!hasStarted && !usesPreviewFrame ? (
        <button aria-label={msg("videoPlayer.playValue", { value1: title })}
          className={styles.posterOverlay} data-testid="video-poster-overlay"
          onClick={playFromOverlay} type="button">
          <span aria-hidden="true" className={styles.playButton}><VideoIcon name="play" /></span>
        </button>
      ) : null}
      {!playing && (hasStarted || usesPreviewFrame) ? (
        <div className={styles.pauseOverlay} data-testid={hasStarted ? "video-pause-overlay" : undefined}>
          <button aria-label={msg(hasStarted ? "videoPlayer.resumeValue" : "videoPlayer.playValue", { value1: title })}
            className={styles.playButton}
            onClick={playFromOverlay} type="button">
            <VideoIcon name="play" />
          </button>
        </div>
      ) : null}
      {hasStarted ? <div className={styles.controls} data-ui="video-player-controls">
        <div className={styles.toolbar}>
          <button aria-label={msg(playing ? "videoPlayer.pause" : "videoPlayer.play")}
            className={styles.control} onClick={togglePlayback} type="button">
            <VideoIcon name={playing ? "pause" : "play"} />
          </button>
          <div className={styles.volumeGroup} ref={volumeGroupRef}
            data-touch-open={touchVolumeOpen || undefined} data-volume-dismissed={volumeDismissed || undefined}
            onBlur={event => {
              if (!event.currentTarget.contains(event.relatedTarget)) setVolumeDismissed(false);
            }}
            onPointerEnter={() => setVolumeDismissed(false)}
            onKeyDown={event => {
              if (event.key !== "Escape" || isSpeedPanelOpen || volumeDismissed) return;
              event.stopPropagation();
              setTouchVolumeOpen(false);
              setVolumeDismissed(true);
              volumeRef.current?.focus();
            }}>
            <button aria-label={msg(volume === 0 ? "videoPlayer.unmute" : "videoPlayer.mute")}
              className={styles.control} onClick={toggleSound}
              onPointerDown={event => { volumePointerType.current = event.pointerType; }} ref={volumeRef} type="button">
              <VideoIcon name={volume === 0 ? "muted" : volume <= 0.5 ? "soundLow" : "sound"} />
            </button>
            <div className={styles.volumeSlider}>
              <input aria-label={msg("videoPlayer.volume")} aria-valuetext={`${Math.round(volume * 100)}%`}
                className={styles.timeline} min={0} max={1} step={0.05} type="range" value={volume}
                style={{ "--video-played": `${volume * 100}%` } as CSSProperties}
                onChange={event => {
                  const element = videoRef.current;
                  if (!element) return;
                  element.volume = Number(event.currentTarget.value);
                  if (element.volume > 0) element.muted = false;
                  syncVolume(element);
                }} />
            </div>
          </div>
          <span className={styles.time}>{formatTime(position)} / {formatTime(duration)}</span>
          <div className={styles.actions}>
            {canPictureInPicture && <button aria-label={msg("videoPlayer.pictureInPicture")}
              className={styles.control} onClick={togglePictureInPicture} type="button">
              <VideoIcon name="pictureInPicture" />
            </button>}
            <button aria-controls={isSpeedPanelOpen ? speedPanelId : undefined} aria-expanded={isSpeedPanelOpen} aria-haspopup="dialog"
              aria-label={msg("videoPlayer.speed")} className={styles.control}
              onClick={() => setSpeedPanelOpen(open => !open)} ref={speedButtonRef} type="button">
              <VideoIcon name="speed" />
            </button>
            {download && <a aria-label={msg("videoPlayer.download")} className={styles.control} download href={source.src}>
              <AssetIcon iconName="download" source="/assets/icons/ui/download-white.svg" />
            </a>}
            {canFullscreen && <button aria-label={msg(fullscreenContainer ? "videoPlayer.exitFullscreen" : "videoPlayer.fullscreen")}
              className={styles.control} onClick={toggleFullscreen} type="button">
              <VideoIcon name={fullscreenContainer ? "exitFullscreen" : "fullscreen"} />
            </button>}
          </div>
        </div>
        <input aria-label={msg("videoPlayer.timeline")} aria-valuetext={formatTime(position)}
          className={styles.timeline} defaultValue={0} disabled={duration === 0} max={duration || 1} min={0}
          ref={timelineRef} step="any" type="range"
          onChange={event => {
            const element = videoRef.current;
            if (!element) return;
            element.currentTime = Number(event.currentTarget.value);
            syncPosition(element);
          }} />
      </div> : null}
      <PopoverPanel align="end" anchorRef={speedButtonRef} id={speedPanelId} isOpen={isSpeedPanelOpen}
        label={msg("videoPlayer.speed")} onClose={() => setSpeedPanelOpen(false)}
        portalContainer={fullscreenContainer} width={280}>
        <div className={styles.speedGroup}>
          <span>{msg("videoPlayer.speed")}</span>
          <div className={styles.speeds}>
            {speeds.map(rate => (
              <button aria-pressed={speed === rate} className={`${selectableStyles.control} ${styles.rate}`} key={rate}
                onClick={() => selectSpeed(rate)} type="button">
                {rate.toLocaleString("ru-RU")}×
              </button>
            ))}
          </div>
        </div>
      </PopoverPanel>
    </div>
  );
}
