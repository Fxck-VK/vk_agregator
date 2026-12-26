"use client";

import { BrandName } from "@/components/brand/BrandName/BrandName";
import { BrandLogo } from "@/components/brand/BrandLogo/BrandLogo";

import { useDictionary, useMessages } from "@/i18n/LocaleProvider";
import { useReleaseView } from "@/features/release/ReleaseViewProvider";
import { presentationWorkspacePath } from "@/features/presentations/route";


import Image from "next/image";
import Link from "@/i18n/Link";
import { usePathname, useSearchParams } from "@/i18n/navigation";
import {
  type FocusEvent as ReactFocusEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { assetPaths } from "@/assets/asset-paths";
import { AssetIcon } from "@/components/icons/AssetIcon";
import { EditIcon } from "@/components/icons/EditIcon";
import { FileIcon } from "@/components/icons/FileIcon";
import { GridIcon } from "@/components/icons/GridIcon";
import { ImageIcon } from "@/components/icons/ImageIcon";
import { MenuIcon } from "@/components/icons/MenuIcon";
import { MusicIcon } from "@/components/icons/MusicIcon";
import { SoundWavesIcon } from "@/components/icons/SoundWavesIcon";
import { WorkflowIcon } from "@/components/icons/WorkflowIcon";
import { Button } from "@/components/ui/Button/Button";
import { TooltipBubble } from "@/components/ui/Tooltip/Tooltip";
import { SidebarConversationsActivityProvider } from "@/features/conversations/SidebarConversations/SidebarConversationsActivity";
import { getDictionary, type Dictionary } from "@/i18n/dictionary";

import styles from "./Sidebar.module.css";

const desktopViewportQuery = "(min-width: 48rem)";
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
const desktopSidebarContentFadeDurationMs = 100;
const desktopSidebarMotionDurationMs = 400;

function BrandChip() {
  return (
    <BrandLogo
      className={styles.brandChip}
      testId="neirohub-brand-chip"
    />
  );
}

export const getWorkspaceNavigationItems = (t: Dictionary) => [
  { href: "/app/chats", icon: "edit", label: t.navigation.chats, prefetch: true },
  { href: "/app/files", icon: "file", label: t.navigation.files, prefetch: true },
  { href: "/app/models", icon: "grid", label: t.navigation.models, prefetch: true },
  { href: "/app/music", icon: "music", label: t.navigation.audio, prefetch: true },
  { href: "/app/inspiration", icon: "image", label: t.navigation.inspiration, prefetch: true },
  { href: "/app/workflows", icon: "workflow", label: t.navigation.workflows, prefetch: true },
] as const;

export const workspaceNavigationItems = getWorkspaceNavigationItems(getDictionary("ru"));

const workspaceNavigationIcons = {
  download: ({ className }: { className?: string }) => (
    <AssetIcon className={className} iconName="download" source="/assets/icons/ui/download-white.svg" />
  ),
  edit: EditIcon,
  file: FileIcon,
  grid: GridIcon,
  image: ImageIcon,
  music: MusicIcon,
  speech: SoundWavesIcon,
  workflow: WorkflowIcon,
} as const;

type SidebarProps = {
  account?: ReactNode;
  conversations?: ReactNode;
  isDesktopCollapsed?: boolean;
  onDesktopToggle?: () => void;
};

export function Sidebar({ account, conversations, isDesktopCollapsed = false, onDesktopToggle }: SidebarProps) {
  const t = useDictionary();
  const msg = useMessages();
  const { allowsPath } = useReleaseView();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const fromWorkflows = pathname === "/app/audio-download"
    && searchParams?.get("from") === "workflows"
    && allowsPath("/app/workflows");
  const activePath = fromWorkflows ? "/app/workflows" : pathname;
  const audioItems = [
    { href: "/app/music", icon: "music", label: t.navigation.music, prefetch: true },
    { href: "/app/speech", icon: "speech", label: t.navigation.speech, prefetch: true },
    { href: "/app/audio-download", icon: "download", label: msg("audioDownload.title"), prefetch: true },
  ] as const;
  const isAudioSection = audioItems.some(({ href }) => activePath === href || activePath?.startsWith(href + "/"));
  const availableAudioItems = audioItems.filter(item => allowsPath(item.href));
  const navigationItems = isAudioSection ? availableAudioItems : getWorkspaceNavigationItems(t)
    .map(item => item.href === "/app/music" && availableAudioItems[0] ? { ...item, href: availableAudioItems[0].href } : item)
    .filter(item => allowsPath(item.href));
  const [isNarrowViewport, setIsNarrowViewport] = useState<boolean | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [desktopTransition, setDesktopTransition] = useState<"in" | "out" | null>(null);
  const [railTooltip, setRailTooltip] = useState<{ label: string; top: number; left?: number } | null>(null);
  const [conversationPanelSession, setConversationPanelSession] = useState(0);
  const firstLinkRef = useRef<HTMLAnchorElement>(null);
  const desktopTransitionTimerRef = useRef<number | null>(null);
  const hasObservedPathnameRef = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const previousPathnameRef = useRef(pathname);
  const pendingConversationPanelIdsRef = useRef(new Set<string>());
  const visibleConversationPanelRef = useRef<{ closePanel: () => void; conversationId: string; session: number } | null>(null);
  const restoreFocusRef = useRef(false);
  const sidebarActivityRef = useRef({ isActive: false, session: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasPanelOpenRef = useRef(false);
  const navigationId = "workspace-navigation";
  const desktopRailIsCollapsed = isDesktopCollapsed && isNarrowViewport === false;
  const panelIsVisible = isNarrowViewport === false || isOpen;
  const conversationControlsAreActive = !isAudioSection && ((isNarrowViewport === false && !isDesktopCollapsed) || isOpen);
  const panelIsInactive = isNarrowViewport === true && !isOpen;

  const closeNavigation = (restoreFocus = false) => {
    restoreFocusRef.current = restoreFocus;
    setIsOpen(false);
  };

  useLayoutEffect(() => {
    if (wasPanelOpenRef.current && !conversationControlsAreActive) {
      setConversationPanelSession((session) => session + 1);
      pendingConversationPanelIdsRef.current.clear();
      visibleConversationPanelRef.current = null;
    }
    wasPanelOpenRef.current = conversationControlsAreActive;
    sidebarActivityRef.current = { isActive: conversationControlsAreActive, session: conversationPanelSession };
  }, [conversationControlsAreActive, conversationPanelSession]);

  const updatePendingConversationPanel = (conversationId: string, isPending: boolean, session: number) => {
    const sidebarActivity = sidebarActivityRef.current;
    if (!sidebarActivity.isActive || sidebarActivity.session !== session) return;
    if (isPending) pendingConversationPanelIdsRef.current.add(conversationId);
    else pendingConversationPanelIdsRef.current.delete(conversationId);
  };

  const updateVisibleConversationPanel = useCallback((conversationId: string, closePanel: (() => void) | null, session: number) => {
    const sidebarActivity = sidebarActivityRef.current;
    if (!sidebarActivity.isActive || sidebarActivity.session !== session) return;
    if (closePanel) {
      visibleConversationPanelRef.current = { closePanel, conversationId, session };
    } else if (
      visibleConversationPanelRef.current?.conversationId === conversationId
      && visibleConversationPanelRef.current.session === session
    ) {
      visibleConversationPanelRef.current = null;
    }
  }, []);

  const consumeConversationEscape = useCallback(() => {
    if (pendingConversationPanelIdsRef.current.size > 0) return true;

    const visiblePanel = visibleConversationPanelRef.current;
    const sidebarActivity = sidebarActivityRef.current;
    if (!visiblePanel || !sidebarActivity.isActive || visiblePanel.session !== sidebarActivity.session) return false;

    visiblePanel.closePanel();
    return true;
  }, []);

  useEffect(() => {
    return () => {
      if (desktopTransitionTimerRef.current !== null) {
        window.clearTimeout(desktopTransitionTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia(desktopViewportQuery);
    const updateViewport = () => {
      setIsNarrowViewport(!mediaQuery.matches);
      setRailTooltip(null);
      if (mediaQuery.matches) {
        setIsOpen(false);
      }
    };

    updateViewport();
    mediaQuery.addEventListener("change", updateViewport);

    return () => mediaQuery.removeEventListener("change", updateViewport);
  }, []);

  useEffect(() => {
    if (!hasObservedPathnameRef.current) {
      hasObservedPathnameRef.current = true;
      previousPathnameRef.current = pathname;

      return;
    }

    const pathnameChanged = previousPathnameRef.current !== pathname;
    previousPathnameRef.current = pathname;

    if (pathnameChanged && isNarrowViewport && isOpen) {
      closeNavigation(false);
    }
  }, [isNarrowViewport, isOpen, pathname]);

  useEffect(() => {
    if (!conversationControlsAreActive) return undefined;

    const closeConversationOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && consumeConversationEscape()) event.preventDefault();
    };
    window.addEventListener("keydown", closeConversationOnEscape);

    return () => window.removeEventListener("keydown", closeConversationOnEscape);
  }, [consumeConversationEscape, conversationControlsAreActive]);

  useEffect(() => {
    if (!isNarrowViewport) {
      return undefined;
    }

    if (!isOpen) {
      if (restoreFocusRef.current) {
        restoreFocusRef.current = false;
        triggerRef.current?.focus();
      }

      return undefined;
    }

    firstLinkRef.current?.focus();
    const keepFocusInDrawer = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (event.defaultPrevented || consumeConversationEscape()) return;

        restoreFocusRef.current = true;
        setIsOpen(false);

        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const focusableElements = Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), [tabindex]:not([tabindex='-1'])") ?? [],
      );
      const firstFocusableElement = focusableElements[0];
      const lastFocusableElement = focusableElements.at(-1);

      if (firstFocusableElement === undefined || lastFocusableElement === undefined) {
        event.preventDefault();

        return;
      }

      if (!panelRef.current?.contains(document.activeElement)) {
        event.preventDefault();
        firstFocusableElement.focus();

        return;
      }

      if (event.shiftKey && document.activeElement === firstFocusableElement) {
        event.preventDefault();
        lastFocusableElement.focus();

        return;
      }

      if (!event.shiftKey && document.activeElement === lastFocusableElement) {
        event.preventDefault();
        firstFocusableElement.focus();
      }
    };

    window.addEventListener("keydown", keepFocusInDrawer);

    return () => window.removeEventListener("keydown", keepFocusInDrawer);
  }, [consumeConversationEscape, isNarrowViewport, isOpen]);

  const toggleNavigation = () => {
    if (isOpen) {
      closeNavigation(true);

      return;
    }

    setIsOpen(true);
  };

  const toggleDesktopSidebar = () => {
    setRailTooltip(null);
    if (!onDesktopToggle || desktopTransition !== null) return;

    if (window.matchMedia(reducedMotionQuery).matches) {
      onDesktopToggle();

      return;
    }

    setDesktopTransition("out");
    desktopTransitionTimerRef.current = window.setTimeout(() => {
      onDesktopToggle();
      setDesktopTransition("in");
      desktopTransitionTimerRef.current = window.setTimeout(() => {
        setDesktopTransition(null);
        desktopTransitionTimerRef.current = null;
      }, desktopSidebarMotionDurationMs);
    }, desktopSidebarContentFadeDurationMs);
  };

  const getTooltipTarget = (target: EventTarget | null) =>
    target instanceof Element ? target.closest<HTMLElement>("[data-sidebar-tooltip]") : null;

  const showRailTooltip = (target: EventTarget | null) => {
    if (isNarrowViewport !== false) return;
    const tooltipTarget = getTooltipTarget(target);
    if (!tooltipTarget || !panelRef.current?.contains(tooltipTarget)) return;
    if (!isDesktopCollapsed && !tooltipTarget.hasAttribute("data-sidebar-tooltip-always")) return;
    const label = tooltipTarget.dataset.sidebarTooltip?.trim();
    if (!label) return;
    const bounds = tooltipTarget.getBoundingClientRect();
    setRailTooltip({
      label,
      top: bounds.top + bounds.height / 2,
      left: isDesktopCollapsed ? undefined : bounds.right + 8,
    });
  };

  const hideRailTooltip = (currentTarget: EventTarget | null, nextTarget: EventTarget | null) => {
    const currentTooltipTarget = getTooltipTarget(currentTarget);
    const nextTooltipTarget = getTooltipTarget(nextTarget);
    if (currentTooltipTarget && currentTooltipTarget === nextTooltipTarget) return;
    setRailTooltip(null);
  };

  const closeAfterConversationSelection = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target;
    const conversationLink = target instanceof Element ? target.closest<HTMLAnchorElement>("a[href]") : null;
    const href = conversationLink?.getAttribute("href");

    if (
      !isNarrowViewport ||
      !isOpen ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !href?.startsWith("/app/chat/")
    ) {
      return;
    }

    closeNavigation();
  };

  return (
    <>
      <Button
        aria-controls={navigationId}
        aria-expanded={isOpen}
        aria-label={t.navigation.openMenuLabel}
        className={styles.menuTrigger}
        hidden={isOpen}
        onClick={toggleNavigation}
        ref={triggerRef}
      >
        <MenuIcon className={styles.menuIcon} />
      </Button>
      {isNarrowViewport && isOpen ? (
        <button
          aria-label={t.navigation.closeMenuLabel}
          className={styles.backdrop}
          onClick={() => closeNavigation(true)}
          type="button"
        />
      ) : null}
      <div
        aria-hidden={panelIsInactive || undefined}
        aria-label={isNarrowViewport && isOpen ? t.navigation.label : undefined}
        aria-modal={isNarrowViewport && isOpen ? true : undefined}
        className={styles.panel}
        data-desktop-collapsed={isDesktopCollapsed}
        data-desktop-transition={desktopTransition ?? undefined}
        data-open={panelIsVisible}
        data-testid="sidebar-panel"
        id="sidebar-panel"
        inert={panelIsInactive || undefined}
        onBlurCapture={(event: ReactFocusEvent<HTMLDivElement>) => hideRailTooltip(event.target, event.relatedTarget)}
        onFocusCapture={(event: ReactFocusEvent<HTMLDivElement>) => showRailTooltip(event.target)}
        onMouseOut={(event: ReactMouseEvent<HTMLDivElement>) => hideRailTooltip(event.target, event.relatedTarget)}
        onMouseOver={(event: ReactMouseEvent<HTMLDivElement>) => showRailTooltip(event.target)}
        ref={panelRef}
        role={isNarrowViewport && isOpen ? "dialog" : undefined}
      >
        <div className={styles.brandRow}>
          {desktopRailIsCollapsed && onDesktopToggle ? (
            <Button
              aria-controls="sidebar-panel"
              aria-expanded="false"
              aria-label={t.navigation.expandSidebarLabel}
              className={`${styles.desktopTrigger} ${styles.collapsedBrandControl}`}
              data-sidebar-tooltip={t.navigation.expandSidebarLabel}
              disabled={desktopTransition !== null}
              onClick={toggleDesktopSidebar}
            >
              <BrandChip />
              <Image
                alt=""
                aria-hidden="true"
                className={`${styles.desktopChevron} ${styles.expandMark}`}
                height={8}
                src={assetPaths.icons.ui.faqArrow}
                unoptimized
                width={14}
              />
            </Button>
          ) : (
            <Link
              aria-current={pathname === "/app" ? "page" : undefined}
              className={styles.brand}
              href="/app"
              onClick={() => closeNavigation(true)}
              prefetch
              ref={firstLinkRef}
            >
              <BrandChip />
              <span><BrandName /></span>
            </Link>
          )}
          {(isNarrowViewport || (!desktopRailIsCollapsed && onDesktopToggle)) ? (
            <Button
              aria-controls="sidebar-panel"
              aria-expanded={isNarrowViewport ? isOpen : true}
              aria-label={t.navigation.collapseSidebarLabel}
              className={`${styles.desktopTrigger}${isNarrowViewport ? ` ${styles.mobileCloseTrigger}` : ""}`}
              data-sidebar-tooltip={isNarrowViewport ? undefined : t.navigation.collapseSidebarTooltip}
              data-sidebar-tooltip-always={isNarrowViewport ? undefined : "true"}
              disabled={!isNarrowViewport && desktopTransition !== null}
              onClick={isNarrowViewport ? () => closeNavigation(true) : toggleDesktopSidebar}
            >
              <Image
                alt=""
                aria-hidden="true"
                className={`${styles.desktopChevron} ${styles.collapseMark}`}
                height={8}
                src={assetPaths.icons.ui.faqArrow}
                unoptimized
                width={14}
              />
            </Button>
          ) : null}
        </div>
        <div className={styles.scrollArea}>
          <nav aria-label={t.navigation.label} id={navigationId}>
            {isAudioSection ? (
              <Link
                aria-label={t.navigation.returnToEpifera}
                className={styles.returnLink}
                data-sidebar-tooltip={t.navigation.returnToEpifera}
                href="/app"
                onClick={() => closeNavigation(true)}
                prefetch
              >
                <svg aria-hidden="true" className={styles.navigationIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m10 5-7 7 7 7M3 12h18" />
                </svg>
                <span className={styles.navigationLabel}>{t.navigation.returnToEpifera}</span>
              </Link>
            ) : null}
            <ul className={styles.navigationList}>
              {navigationItems.map((item) => {
                const Icon = workspaceNavigationIcons[item.icon];
                const active = activePath === item.href || activePath?.startsWith(item.href + "/")
                  || (item.href === "/app/workflows" && activePath === presentationWorkspacePath);

                return (
                  <li key={item.href}>
                    <Link
                      aria-current={active ? "page" : undefined}
                      aria-label={item.label}
                      data-sidebar-tooltip={item.label}
                      href={item.href}
                      id={item.href === "/app/chats" ? "sidebar-new-chat" : undefined}
                      onClick={() => closeNavigation(true)}
                      prefetch={item.prefetch}
                    >
                      <Icon className={styles.navigationIcon} />
                      <span className={styles.navigationLabel}>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          {conversations && !isAudioSection ? (
            <div className={styles.conversationsSlot} onClickCapture={closeAfterConversationSelection}>
              <SidebarConversationsActivityProvider
                isActive={conversationControlsAreActive}
                onPendingPanelChange={updatePendingConversationPanel}
                onVisiblePanelChange={updateVisibleConversationPanel}
                session={conversationPanelSession}
              >
                {conversations}
              </SidebarConversationsActivityProvider>
            </div>
          ) : null}
        </div>
        {account ? <div className={styles.accountSlot}>{account}</div> : null}
      </div>
      {railTooltip ? (
        <TooltipBubble className={styles.railTooltip} style={{ left: railTooltip.left, top: railTooltip.top }}>
          {railTooltip.label}
        </TooltipBubble>
      ) : null}
    </>
  );
}
