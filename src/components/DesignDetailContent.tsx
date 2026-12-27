"use client";

import Link from "next/link";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  Check,
  ExternalLink,
  Heart,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Send,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import {
  createCommentAction,
  deleteOwnCommentAction,
  recordInquiryAction,
} from "@/app/actions/interactions";
import { DesignCard } from "@/components/DesignCard";
import { DesignImageCarousel } from "@/components/DesignImageCarousel";
import { ImageLightbox } from "@/components/ImageLightbox";
import { useViewer } from "@/components/ViewerProvider";
import {
  MAX_COMMENT_LENGTH,
  formatAdminDate,
  safeFeedThumbUrl,
  safeHdUrl,
} from "@/lib/admin-helpers";
import { SITE_CONFIG, getWhatsAppUrl } from "@/lib/config";
import type {
  DesignDetailItem,
  DesignSlide,
  FeedImageItem,
  PublicComment,
  SimpleFeedBatch,
} from "@/lib/feed";
import { getSanitizedDisplayName } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/client";

const SIMILAR_BATCH_LIMIT = 16;

interface DesignDetailContentProps {
  design: FeedImageItem | DesignDetailItem;
  mode: "modal" | "page";
  commentsEnabled?: boolean;
  initialComments?: PublicComment[];
  initialSimilar?: FeedImageItem[];
  initialSimilarHasMore?: boolean;
  onSelectDesign?: (item: FeedImageItem) => void;
  onNavigateAway?: () => void;
  onClose?: () => void;
}

export function DesignDetailContent({
  design,
  mode,
  commentsEnabled: commentsEnabledProp,
  initialComments,
  initialSimilar,
  initialSimilarHasMore = false,
  onSelectDesign,
  onNavigateAway,
  onClose,
}: DesignDetailContentProps) {
  const {
    user,
    commentsEnabled: viewerCommentsEnabled,
    setCommentsEnabled: setViewerCommentsEnabled,
    isFavorited,
    toggleFavorite,
    openAuthModal,
  } = useViewer();
  const [commentsEnabled, setCommentsEnabled] = useState(
    () => commentsEnabledProp ?? viewerCommentsEnabled
  );
  const fallbackCommentsEnabledRef = useRef(
    commentsEnabledProp ?? viewerCommentsEnabled
  );
  fallbackCommentsEnabledRef.current =
    commentsEnabledProp ?? viewerCommentsEnabled;
  const favorited = isFavorited(design.id);

  const primarySlide = useMemo<DesignSlide | null>(() => {
    if ("slides" in design && Array.isArray(design.slides) && design.slides[0]) {
      return design.slides[0];
    }
    const thumbUrl = design.thumbUrl ?? safeFeedThumbUrl(design.cloudinaryPublicId);
    const hdUrl = safeHdUrl(design.cloudinaryPublicId);
    if (!thumbUrl || !hdUrl) return null;
    return {
      id: `primary-${design.id}`,
      cloudinaryPublicId: design.cloudinaryPublicId,
      thumbUrl,
      hdUrl,
      width: design.width,
      height: design.height,
      sortOrder: 0,
    };
  }, [design]);

  const ssrSlides = useMemo<DesignSlide[]>(() => {
    if ("slides" in design && Array.isArray(design.slides) && design.slides.length > 0) {
      return design.slides;
    }
    return primarySlide ? [primarySlide] : [];
  }, [design, primarySlide]);

  const [slides, setSlides] = useState<DesignSlide[]>(ssrSlides);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    setSlides(ssrSlides);
    setActiveSlideIndex(0);
  }, [design.id, ssrSlides]);

  // In modal mode, fetch remaining slides ONLY when the design has multiple photos.
  useEffect(() => {
    if (mode !== "modal") return;
    if ("slides" in design && Array.isArray(design.slides) && design.slides.length > 1) {
      return;
    }
    if ((design.slideCount ?? 1) <= 1) return;

    const controller = new AbortController();
    let active = true;

    fetch(`/api/images/${design.id}/slides`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json().catch(() => null)) as {
          slides?: DesignSlide[];
        } | null;
      })
      .then((payload) => {
        if (!active || !payload?.slides?.length) return;
        setSlides(payload.slides);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [design, mode]);

  const [shareUrl, setShareUrl] = useState(
    () => `${SITE_CONFIG.siteUrl.replace(/\/+$/, "")}/design/${design.id}`
  );
  const [canWebShare, setCanWebShare] = useState(false);
  const [copied, setCopied] = useState(false);

  const [comments, setComments] = useState<PublicComment[]>(
    () => initialComments ?? []
  );
  const [commentsLoading, setCommentsLoading] = useState(
    mode === "modal" && initialComments === undefined
  );
  const [deletableCommentIds, setDeletableCommentIds] = useState<Set<string>>(
    () => new Set()
  );
  const [commentBody, setCommentBody] = useState("");
  const commentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [postingComment, setPostingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);

  useEffect(() => {
    const el = commentTextareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(76, Math.min(el.scrollHeight, 260))}px`;
  }, [commentBody]);

  // "More like this" — 3-tier random grouping with explicit "Show more" (zero repeats)
  const [similarItems, setSimilarItems] = useState<FeedImageItem[]>(
    () => initialSimilar ?? []
  );
  const [similarHasMore, setSimilarHasMore] = useState<boolean>(
    initialSimilarHasMore
  );
  const [similarLoading, setSimilarLoading] = useState(
    mode === "modal" && initialSimilar === undefined
  );
  const [similarLoadingMore, setSimilarLoadingMore] = useState(false);
  const [similarError, setSimilarError] = useState<string | null>(null);
  const shownSimilarIdsRef = useRef<Set<string>>(
    new Set((initialSimilar ?? []).map((item) => item.id))
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      setShareUrl(`${window.location.origin}/design/${design.id}`);
      setCanWebShare(typeof navigator.share === "function");
    }
  }, [design.id]);

  useEffect(() => {
    if (initialComments !== undefined) {
      setComments(initialComments);
      setCommentsLoading(false);
    }
  }, [design.id, initialComments]);

  useEffect(() => {
    if (initialSimilar !== undefined) {
      setSimilarItems(initialSimilar);
      setSimilarHasMore(initialSimilarHasMore);
      setSimilarLoading(false);
      shownSimilarIdsRef.current = new Set(
        initialSimilar.map((item) => item.id)
      );
    }
  }, [design.id, initialSimilar, initialSimilarHasMore]);

  useEffect(() => {
    if (mode === "page") {
      setCommentsEnabled(commentsEnabledProp ?? viewerCommentsEnabled);
    }
  }, [mode, commentsEnabledProp, viewerCommentsEnabled]);

  // Fetch public_comments and live site_settings in modal mode when opening a card.
  useEffect(() => {
    if (mode !== "modal") return;

    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      setComments([]);
      setCommentsLoading(false);
      return;
    }

    let active = true;
    setCommentsLoading(true);
    const supabase = createClient();

    Promise.all([
      supabase
        .from("site_settings")
        .select("comments_enabled")
        .eq("id", 1)
        .maybeSingle(),
      supabase
        .from("public_comments")
        .select("id, image_id, display_name, body, created_at")
        .eq("image_id", design.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(100),
    ]).then(([settingsRes, commentsRes]) => {
      if (!active) return;

      const liveEnabled =
        settingsRes.error || !settingsRes.data
          ? fallbackCommentsEnabledRef.current
          : settingsRes.data.comments_enabled;
      setCommentsEnabled(liveEnabled);
      if (!settingsRes.error && settingsRes.data) {
        setViewerCommentsEnabled(liveEnabled);
      }

      if (!liveEnabled || commentsRes.error) {
        setComments([]);
      } else {
        const parsed: PublicComment[] = (commentsRes.data ?? [])
          .filter(
            (
              row
            ): row is typeof row & {
              id: string;
              image_id: string;
              body: string;
              created_at: string;
            } =>
              Boolean(
                row.id && row.image_id && row.body !== null && row.created_at
              )
          )
          .map((row) => ({
            id: row.id,
            imageId: row.image_id,
            displayName: getSanitizedDisplayName(row.display_name, "Guest"),
            body: row.body,
            createdAt: row.created_at,
          }));
        setComments(parsed);
      }
      setCommentsLoading(false);
    });

    return () => {
      active = false;
    };
  }, [design.id, mode, setViewerCommentsEnabled]);

  // Check which comments on this design the signed-in user can delete (RLS-filtered).
  useEffect(() => {
    if (
      !user ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      setDeletableCommentIds(new Set());
      return;
    }

    let active = true;
    const supabase = createClient();

    supabase
      .from("comments")
      .select("id")
      .eq("image_id", design.id)
      .then(({ data, error }) => {
        if (!active || error) return;
        setDeletableCommentIds(new Set((data ?? []).map((r) => r.id)));
      });

    return () => {
      active = false;
    };
  }, [design.id, user]);

  // Fetch initial "More like this" in modal mode.
  useEffect(() => {
    if (mode !== "modal") return;

    const controller = new AbortController();
    let active = true;
    setSimilarLoading(true);
    setSimilarError(null);
    setSimilarItems([]);
    setSimilarHasMore(false);
    shownSimilarIdsRef.current = new Set();

    fetch(`/api/images/${design.id}/similar`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) return { items: [] as FeedImageItem[], hasMore: false };
        return (await res.json()) as Partial<SimpleFeedBatch>;
      })
      .then((payload) => {
        if (!active) return;
        const items = Array.isArray(payload.items) ? payload.items : [];
        setSimilarItems(items);
        setSimilarHasMore(Boolean(payload.hasMore));
        shownSimilarIdsRef.current = new Set(items.map((item) => item.id));
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (active) {
          setSimilarItems([]);
          setSimilarHasMore(false);
        }
      })
      .finally(() => {
        if (active) setSimilarLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [design.id, mode]);

  async function handleShowMoreSimilar() {
    if (similarLoadingMore || !similarHasMore) return;
    setSimilarLoadingMore(true);
    setSimilarError(null);

    try {
      const res = await fetch(`/api/images/${design.id}/similar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exclude: Array.from(shownSimilarIdsRef.current),
          limit: SIMILAR_BATCH_LIMIT,
        }),
      });
      const payload = (await res.json().catch(() => null)) as
        | (Partial<SimpleFeedBatch> & { error?: string })
        | null;

      if (!res.ok) {
        throw new Error(payload?.error || "Could not load more designs.");
      }

      const fresh = (payload?.items ?? []).filter(
        (item) => !shownSimilarIdsRef.current.has(item.id)
      );
      for (const item of fresh) {
        shownSimilarIdsRef.current.add(item.id);
      }
      if (fresh.length > 0) {
        setSimilarItems((prev) => [...prev, ...fresh]);
      }
      setSimilarHasMore(Boolean(payload?.hasMore));
    } catch (err) {
      setSimilarError(
        err instanceof Error ? err.message : "Could not load more designs."
      );
    } finally {
      setSimilarLoadingMore(false);
    }
  }

  const designTitle = design.title || design.categoryName;
  const altText =
    design.title || `${design.categoryName} decorative cement design`;
  const designPath = `/design/${design.id}`;

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `${designTitle} — ${SITE_CONFIG.studioName}\n${shareUrl}`
  )}`;

  const studioInquiryUrl = getWhatsAppUrl(
    `Hello ${SITE_CONFIG.artisan.name}, I liked this cement design (${designTitle}) and would like to discuss a project: ${shareUrl}`
  );

  function handleInquiryClick() {
    // Fire-and-forget when signed in; never blocks opening WhatsApp.
    if (user) {
      void recordInquiryAction(design.id);
    }
  }

  async function copyLinkToClipboard() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const tempInput = document.createElement("input");
        tempInput.value = shareUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand("copy");
        document.body.removeChild(tempInput);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be blocked in restricted contexts.
    }
  }

  async function handleWebShare() {
    if (canWebShare && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${designTitle} — ${SITE_CONFIG.studioName}`,
          text:
            design.description ||
            `Handcrafted ${design.categoryName.toLowerCase()} by ${SITE_CONFIG.studioName}`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      }
    }
    await copyLinkToClipboard();
  }

  async function handleFavoriteClick() {
    await toggleFavorite(design.id, designPath);
  }

  async function handleCommentSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setCommentError(null);

    if (!user) {
      openAuthModal({
        title: "Sign in to comment",
        description: `Sign in with Google to comment on "${designTitle}". Only your name is shown publicly — never your email.`,
        nextPath: designPath,
      });
      return;
    }

    const trimmed = commentBody.trim();
    if (!trimmed) {
      setCommentError("Please write a comment before posting.");
      return;
    }

    if (trimmed.length > MAX_COMMENT_LENGTH) {
      setCommentError(
        `Comments must be ${MAX_COMMENT_LENGTH} characters or fewer.`
      );
      return;
    }

    setPostingComment(true);
    try {
      const result = await createCommentAction({
        imageId: design.id,
        body: trimmed,
      });

      if (!result.ok) {
        if (result.unauthenticated) {
          openAuthModal({
            title: "Sign in to comment",
            description: result.error,
            nextPath: designPath,
          });
          return;
        }
        setCommentError(result.error);
        return;
      }

      setComments((prev) => [result.comment, ...prev]);
      setDeletableCommentIds((prev) => {
        const next = new Set(prev);
        next.add(result.comment.id);
        return next;
      });
      setCommentBody("");
    } catch {
      setCommentError("Could not post your comment. Please try again.");
    } finally {
      setPostingComment(false);
    }
  }

  async function handleDeleteComment(commentId: string) {
    setDeletingCommentId(commentId);
    setCommentError(null);
    try {
      const result = await deleteOwnCommentAction(commentId);
      if (!result.ok) {
        if (result.unauthenticated) {
          openAuthModal({
            title: "Sign in to manage your comment",
            description: result.error,
            nextPath: designPath,
          });
          return;
        }
        setCommentError(result.error);
        return;
      }

      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setDeletableCommentIds((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    } catch {
      setCommentError("Could not delete comment. Please try again.");
    } finally {
      setDeletingCommentId(null);
    }
  }

  function handleTagClick(e: ReactMouseEvent<HTMLAnchorElement>, tag: string) {
    if (typeof window !== "undefined" && window.location.pathname === "/") {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent("cdd:search-sync", { detail: tag }));
      window.dispatchEvent(
        new CustomEvent("cdd:search-submit", { detail: tag })
      );
      onNavigateAway?.();
      return;
    }
    onNavigateAway?.();
  }

  const categoryBadge = design.categorySlug ? (
    <Link
      href={`/category/${design.categorySlug}`}
      onClick={onNavigateAway}
      className="inline-flex items-center rounded-full border border-border bg-secondary/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground transition hover:bg-accent hover:text-foreground"
    >
      {design.categoryName}
    </Link>
  ) : (
    <span className="inline-flex items-center rounded-full border border-border bg-secondary/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
      {design.categoryName}
    </span>
  );

  const modalUtilityControls = mode === "modal" && (
    <div className="flex shrink-0 items-center gap-1.5">
      <Link
        href={designPath}
        onClick={onNavigateAway}
        aria-label="Open standalone design page"
        title="Open standalone page"
        className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:bg-accent hover:text-foreground"
      >
        <ExternalLink className="size-3.5" />
      </Link>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Close design details"
          className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:bg-accent hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );

  return (
    <div className={mode === "modal" ? undefined : "space-y-12"}>
      {/* Single Sticky Modal Top Bar */}
      {mode === "modal" && (
        <div
          data-modal-dismiss-zone="true"
          className="sticky top-0 z-20 border-b border-border bg-card/95 px-4 pt-2 pb-2.5 backdrop-blur-md sm:px-6 sm:py-2.5 lg:py-3"
        >
          <div
            aria-hidden="true"
            className="mx-auto mb-2 h-1 w-9 rounded-full bg-border sm:hidden"
          />
          <div className="flex items-center justify-between gap-3">
            {categoryBadge}
            {modalUtilityControls}
          </div>
        </div>
      )}

      {/* Main Split Card */}
      <div
        className={
          mode === "modal"
            ? "grid lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,1fr)]"
            : "grid overflow-hidden rounded-2xl border border-border bg-card shadow-soft lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]"
        }
      >
        {/* Left: Amazon/Flipkart-style Swipeable Carousel */}
        <DesignImageCarousel
          slides={slides}
          activeIndex={activeSlideIndex}
          onActiveIndexChange={setActiveSlideIndex}
          onOpenLightbox={(idx) => {
            setActiveSlideIndex(idx);
            setLightboxOpen(true);
          }}
          altText={altText}
          designTitle={designTitle}
          mode={mode}
        />

        {/* Right: Title, Actions & Comments */}
        <div className="flex min-w-0 flex-col border-t border-border bg-card lg:border-t-0 lg:border-l">
          {/* Design Details + Actions */}
          <div className="flex-1 space-y-5 p-4 sm:p-6">
            <div>
              {mode === "page" && <div className="mb-3">{categoryBadge}</div>}

              <h1
                id={mode === "modal" ? "detail-modal-title" : undefined}
                className="break-words font-display text-2xl leading-tight font-semibold text-foreground sm:text-[1.75rem]"
              >
                {design.title || "Untitled design"}
              </h1>

              {design.description && (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                  {design.description}
                </p>
              )}

              {design.tags.length > 0 && (
                <div className="mt-3.5 flex flex-wrap gap-1.5">
                  {design.tags.map((tag) => (
                    <Link
                      key={tag}
                      href={`/?q=${encodeURIComponent(tag)}`}
                      prefetch={false}
                      onClick={(e) => handleTagClick(e, tag)}
                      className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs text-muted-foreground transition hover:bg-accent hover:text-foreground"
                    >
                      #{tag}
                    </Link>
                  ))}
                </div>
              )}

              {/* Primary Action Bar */}
              <div className="mt-5 flex flex-wrap items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={handleFavoriteClick}
                  aria-pressed={favorited}
                  className={`inline-flex h-8.5 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold whitespace-nowrap transition sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs ${
                    favorited
                      ? "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90"
                      : "border border-input bg-background text-foreground shadow-2xs hover:bg-accent"
                  }`}
                >
                  <Heart
                    className={`size-3.5 ${
                      favorited ? "fill-current text-red-400" : ""
                    }`}
                  />
                  <span>{favorited ? "Saved" : "Save"}</span>
                </button>

                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8.5 shrink-0 items-center gap-1 rounded-full bg-whatsapp px-2.5 text-[11px] font-medium whitespace-nowrap text-whatsapp-foreground shadow-2xs transition hover:brightness-95 sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs"
                >
                  <MessageCircle className="size-3.5" />
                  <span>WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={copyLinkToClipboard}
                  className="inline-flex h-8.5 shrink-0 items-center gap-1 rounded-full border border-input bg-background px-2.5 text-[11px] font-medium whitespace-nowrap text-foreground shadow-2xs transition hover:bg-accent sm:h-9 sm:gap-1.5 sm:px-3.5 sm:text-xs"
                >
                  {copied ? (
                    <>
                      <Check className="size-3.5 text-whatsapp" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="size-3.5" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>

                {canWebShare && (
                  <button
                    type="button"
                    onClick={handleWebShare}
                    aria-label="Share design"
                    title="Share design"
                    className="inline-flex size-8.5 shrink-0 items-center justify-center rounded-full border border-input bg-background text-foreground shadow-2xs transition hover:bg-accent sm:size-9"
                  >
                    <Share2 className="size-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Studio Commission / Inquiry Callout */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground">
                  Like this work for your space?
                </p>
                <p className="text-xs text-muted-foreground">
                  Send this design to {SITE_CONFIG.artisan.name} on WhatsApp.
                </p>
              </div>
              <a
                href={studioInquiryUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleInquiryClick}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground shadow-2xs transition hover:bg-accent"
              >
                <MessageCircle className="size-3.5 text-whatsapp" />
                <span>Inquire</span>
              </a>
            </div>

            {/* Comments Section */}
            {commentsEnabled && (
              <section
                aria-labelledby={`comments-heading-${design.id}`}
                className="border-t border-border pt-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id={`comments-heading-${design.id}`}
                    className="flex items-center gap-2 font-display text-lg font-semibold text-foreground"
                  >
                    <MessageSquare className="size-4 text-muted-foreground" />
                    <span>Comments ({comments.length})</span>
                  </h2>
                </div>

                {/* Comment Form */}
                <form
                  onSubmit={handleCommentSubmit}
                  className="mt-3 space-y-2.5"
                >
                  <label
                    htmlFor={`comment-input-${design.id}`}
                    className="sr-only"
                  >
                    Write a comment
                  </label>
                  <textarea
                    ref={commentTextareaRef}
                    id={`comment-input-${design.id}`}
                    rows={2}
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    maxLength={MAX_COMMENT_LENGTH}
                    placeholder={
                      user
                        ? `Add a comment as ${user.displayName}…`
                        : "Sign in with Google to leave a comment…"
                    }
                    className="no-scrollbar min-h-[76px] max-h-[260px] w-full resize-none overflow-y-auto rounded-xl border border-input bg-background px-3.5 py-2.5 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground transition focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-muted-foreground">
                      {user
                        ? `${commentBody.length} / ${MAX_COMMENT_LENGTH} · Public name only`
                        : "Only your display name is shown — never your email."}
                    </span>

                    <button
                      type="submit"
                      disabled={
                        postingComment ||
                        (Boolean(user) && commentBody.trim().length === 0)
                      }
                      className="ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground shadow-2xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      {postingComment ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Send className="size-3.5" />
                      )}
                      <span>
                        {user
                          ? postingComment
                            ? "Posting…"
                            : "Post comment"
                          : "Sign in to comment"}
                      </span>
                    </button>
                  </div>

                  {commentError && (
                    <p
                      role="alert"
                      className="rounded-lg border border-destructive/25 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                    >
                      {commentError}
                    </p>
                  )}
                </form>

                {/* Comments List */}
                <div className="mt-4">
                  {commentsLoading ? (
                    <div className="space-y-2.5">
                      <div className="h-14 animate-pulse rounded-xl bg-muted" />
                      <div className="h-14 animate-pulse rounded-xl bg-muted" />
                    </div>
                  ) : comments.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border bg-background px-4 py-5 text-center text-xs text-muted-foreground">
                      No comments yet. Be the first to share your thoughts.
                    </p>
                  ) : (
                    <ul
                      className={
                        mode === "modal"
                          ? "max-h-72 space-y-2.5 overflow-y-auto pr-1"
                          : "space-y-2.5"
                      }
                    >
                      {comments.map((comment) => {
                        const canDelete = deletableCommentIds.has(comment.id);
                        const isDeleting = deletingCommentId === comment.id;

                        return (
                          <li
                            key={comment.id}
                            className="rounded-xl border border-border bg-background px-3.5 py-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <span className="font-semibold text-foreground">
                                  {comment.displayName}
                                </span>
                                <span className="text-muted-foreground">·</span>
                                <span className="text-muted-foreground">
                                  {formatAdminDate(comment.createdAt)}
                                </span>
                              </div>

                              {canDelete && (
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => handleDeleteComment(comment.id)}
                                  aria-label="Delete your comment"
                                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                                >
                                  {isDeleting ? (
                                    <Loader2 className="size-3 animate-spin" />
                                  ) : (
                                    <Trash2 className="size-3" />
                                  )}
                                </button>
                              )}
                            </div>
                            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                              {comment.body}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>

      {/* More Like This (explicit "Show more" — never auto-loads) */}
      {(similarLoading || similarItems.length > 0) && (
        <section
          aria-labelledby={`similar-heading-${design.id}`}
          className={
            mode === "modal"
              ? "border-t border-border bg-card px-4 py-6 sm:px-6 sm:py-8"
              : undefined
          }
        >
          <div className="mb-5 flex items-baseline justify-between gap-3">
            <h2
              id={`similar-heading-${design.id}`}
              className="font-display text-2xl font-semibold text-foreground"
            >
              More like this
            </h2>
            {design.categorySlug && (
              <Link
                href={`/category/${design.categorySlug}`}
                prefetch={false}
                onClick={onNavigateAway}
                className="text-xs font-medium text-muted-foreground underline underline-offset-4 transition hover:text-foreground"
              >
                Explore {design.categoryName}
              </Link>
            )}
          </div>

          {similarLoading ? (
            <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4">
              {(
                [
                  "aspect-[4/5]",
                  "aspect-[4/3]",
                  "aspect-square",
                  "aspect-[3/4]",
                ] as const
              ).map((cls, idx) => (
                <div key={idx} className="mb-5 break-inside-avoid sm:mb-6">
                  <div
                    className={`w-full ${cls} animate-pulse rounded-xl bg-muted`}
                  />
                  <div className="mt-2.5 h-3.5 w-2/3 animate-pulse rounded bg-muted" />
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4">
                {similarItems.map((item) => (
                  <DesignCard
                    key={item.id}
                    item={item}
                    onSelect={onSelectDesign}
                  />
                ))}
              </div>

              {similarError && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-destructive/25 bg-destructive/10 px-4 py-2.5 text-center text-xs font-medium text-destructive"
                >
                  {similarError}
                </p>
              )}

              {similarHasMore && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    disabled={similarLoadingMore}
                    onClick={() => void handleShowMoreSimilar()}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-input bg-card px-6 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {similarLoadingMore && (
                      <Loader2 className="size-4 animate-spin" />
                    )}
                    <span>
                      {similarLoadingMore ? "Loading…" : "Show more"}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      <ImageLightbox
        open={lightboxOpen}
        slides={slides}
        initialIndex={activeSlideIndex}
        onIndexChange={setActiveSlideIndex}
        alt={altText}
        title={designTitle}
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  );
}
