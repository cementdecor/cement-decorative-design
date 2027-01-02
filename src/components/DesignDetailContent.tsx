"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Loader2,
  MessageSquare,
  Send,
  Trash2,
} from "lucide-react";
import {
  createCommentAction,
  deleteOwnCommentAction,
} from "@/app/actions/interactions";
import { DesignCard } from "@/components/DesignCard";
import { DesignImageCarousel } from "@/components/DesignImageCarousel";
import {
  DesignInquiryCallout,
  DesignPrimaryActions,
} from "@/components/DesignPrimaryActions";
import { useViewer } from "@/components/ViewerProvider";

const loadImageLightbox = () =>
  import("@/components/ImageLightbox").then((mod) => ({
    default: mod.ImageLightbox,
  }));

const ImageLightbox = dynamic(loadImageLightbox, { ssr: false });
import {
  MAX_COMMENT_LENGTH,
  formatAdminDate,
  safeFeedThumbUrl,
  safeHdUrl,
} from "@/lib/admin-helpers";
import type {
  DesignDetailItem,
  DesignSlide,
  FeedImageItem,
  PublicComment,
  SimpleFeedBatch,
} from "@/lib/feed";
import { createClient } from "@/lib/supabase/client";

const SIMILAR_BATCH_LIMIT = 16;

interface DesignDetailContentProps {
  design: FeedImageItem | DesignDetailItem;
  commentsEnabled?: boolean;
  initialComments?: PublicComment[];
  initialSimilar?: FeedImageItem[];
  initialSimilarHasMore?: boolean;
}

export function DesignDetailContent({
  design,
  commentsEnabled: commentsEnabledProp,
  initialComments,
  initialSimilar,
  initialSimilarHasMore = false,
}: DesignDetailContentProps) {
  const {
    user,
    commentsEnabled: viewerCommentsEnabled,
    openAuthModal,
  } = useViewer();
  const commentsEnabled = commentsEnabledProp ?? viewerCommentsEnabled;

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

  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxMounted, setLightboxMounted] = useState(false);
  const [prevDesignId, setPrevDesignId] = useState(design.id);

  const preloadLightbox = useCallback(() => {
    void loadImageLightbox();
  }, []);

  if (prevDesignId !== design.id) {
    setPrevDesignId(design.id);
    setActiveSlideIndex(0);
    setLightboxOpen(false);
  }

  const [comments, setComments] = useState<PublicComment[]>(
    () => initialComments ?? []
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

  const userId = user?.id ?? null;

  // "More like this" — 3-tier random grouping with explicit "Show more" (zero repeats).
  // Stored as separate batches so appending Batch 2+ never rebalances earlier columns.
  const [similarBatches, setSimilarBatches] = useState<FeedImageItem[][]>(() =>
    initialSimilar && initialSimilar.length > 0 ? [initialSimilar] : []
  );
  const [similarHasMore, setSimilarHasMore] = useState<boolean>(
    initialSimilarHasMore
  );
  const [similarLoadingMore, setSimilarLoadingMore] = useState(false);
  const [similarError, setSimilarError] = useState<string | null>(null);
  const shownSimilarIdsRef = useRef<Set<string>>(
    new Set((initialSimilar ?? []).map((item) => item.id))
  );

  useEffect(() => {
    if (initialComments !== undefined) {
      setComments(initialComments);
    }
  }, [design.id, initialComments]);

  useEffect(() => {
    if (initialSimilar !== undefined) {
      setSimilarBatches(initialSimilar.length > 0 ? [initialSimilar] : []);
      setSimilarHasMore(initialSimilarHasMore);
      shownSimilarIdsRef.current = new Set(
        initialSimilar.map((item) => item.id)
      );
    }
  }, [design.id, initialSimilar, initialSimilarHasMore]);

  const hasComments = comments.length > 0;

  // Check which comments on this design the signed-in user can delete (RLS-filtered).
  useEffect(() => {
    if (
      !userId ||
      !commentsEnabled ||
      !hasComments ||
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
  }, [design.id, userId, commentsEnabled, hasComments]);

  async function handleShowMoreSimilar() {
    if (similarLoadingMore || !similarHasMore) return;
    setSimilarLoadingMore(true);
    setSimilarError(null);

    try {
      const excludeList = Array.from(shownSimilarIdsRef.current);
      let nextItems: FeedImageItem[] | null = null;
      let nextHasMore = false;

      if (
        process.env.NEXT_PUBLIC_SUPABASE_URL &&
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      ) {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("get_similar_designs", {
          p_image_id: design.id,
          p_exclude: excludeList.slice(0, 500),
          p_limit: SIMILAR_BATCH_LIMIT,
        });

        if (!error && Array.isArray(data)) {
          nextHasMore = data.length > SIMILAR_BATCH_LIMIT;
          const slice = nextHasMore ? data.slice(0, SIMILAR_BATCH_LIMIT) : data;
          nextItems = slice.map((row) => ({
            id: row.id,
            cloudinaryPublicId: row.cloudinary_public_id,
            thumbUrl: safeFeedThumbUrl(row.cloudinary_public_id),
            width: row.width,
            height: row.height,
            title: row.title,
            description: row.description,
            categoryId: row.category_id,
            categoryName: row.category_name,
            categorySlug: row.category_slug,
            tags: Array.isArray(row.tags) ? row.tags : [],
            createdAt: row.created_at,
            isFeatured: Boolean(row.is_featured),
            slideCount: row.slide_count,
          }));
        }
      }

      if (nextItems === null) {
        const res = await fetch(`/api/images/${design.id}/similar`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            exclude: excludeList,
            limit: SIMILAR_BATCH_LIMIT,
          }),
        });
        const payload = (await res.json().catch(() => null)) as
          | (Partial<SimpleFeedBatch> & { error?: string })
          | null;

        if (!res.ok) {
          throw new Error(payload?.error || "Could not load more designs.");
        }

        nextItems = payload?.items ?? [];
        nextHasMore = Boolean(payload?.hasMore);
      }

      const fresh = nextItems.filter(
        (item) => !shownSimilarIdsRef.current.has(item.id)
      );
      for (const item of fresh) {
        shownSimilarIdsRef.current.add(item.id);
      }
      if (fresh.length > 0) {
        setSimilarBatches((prev) => [...prev, fresh]);
      }
      setSimilarHasMore(nextHasMore);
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

  const categoryBadge = design.categorySlug ? (
    <Link
      href={`/category/${design.categorySlug}`}
      className="inline-flex items-center rounded-full border border-border bg-secondary/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground transition hover:bg-accent hover:text-foreground"
    >
      {design.categoryName}
    </Link>
  ) : (
    <span className="inline-flex items-center rounded-full border border-border bg-secondary/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
      {design.categoryName}
    </span>
  );

  return (
    <div className="space-y-12">
      {/* Main Split Card */}
      <div className="grid overflow-hidden rounded-2xl border border-border bg-card shadow-soft lg:grid-cols-[minmax(0,1.25fr)_minmax(360px,1fr)]">
        {/* Left: Amazon/Flipkart-style Swipeable Carousel */}
        <DesignImageCarousel
          slides={ssrSlides}
          activeIndex={activeSlideIndex}
          onActiveIndexChange={setActiveSlideIndex}
          onOpenLightbox={(idx) => {
            setActiveSlideIndex(idx);
            setLightboxMounted(true);
            setLightboxOpen(true);
          }}
          onPreloadLightbox={preloadLightbox}
          altText={altText}
          designTitle={designTitle}
        />

        {/* Right: Title, Actions & Comments */}
        <div className="flex min-w-0 flex-col border-t border-border bg-card lg:border-t-0 lg:border-l">
          {/* Design Details + Actions */}
          <div className="flex-1 space-y-5 p-4 sm:p-6">
            <div>
              <div className="mb-3">{categoryBadge}</div>

              <h1 className="break-words font-display text-2xl leading-tight font-semibold text-foreground sm:text-[1.75rem]">
                {design.title || "Untitled design"}
              </h1>

              {design.description && (
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">
                  {design.description}
                </p>
              )}

              <DesignPrimaryActions
                designId={design.id}
                designTitle={designTitle}
                designDescription={design.description}
                categoryName={design.categoryName}
              />
            </div>

            <DesignInquiryCallout
              designId={design.id}
              designTitle={designTitle}
            />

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
                  {comments.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border bg-background px-4 py-5 text-center text-xs text-muted-foreground">
                      No comments yet. Be the first to share your thoughts.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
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
      {similarBatches.length > 0 && (
        <section aria-labelledby={`similar-heading-${design.id}`}>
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
                className="text-xs font-medium text-muted-foreground underline underline-offset-4 transition hover:text-foreground"
              >
                Explore {design.categoryName}
              </Link>
            )}
          </div>

          <div className="space-y-0">
            {similarBatches.map((batch, batchIndex) => (
              <div
                key={batch[0]?.id ?? batchIndex}
                className="columns-2 gap-3 sm:columns-3 sm:gap-4 lg:columns-4"
              >
                {batch.map((item) => (
                  <DesignCard key={item.id} item={item} />
                ))}
              </div>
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
                <span>{similarLoadingMore ? "Loading…" : "Show more"}</span>
              </button>
            </div>
          )}
        </section>
      )}

      {lightboxMounted && (
        <ImageLightbox
          open={lightboxOpen}
          slides={ssrSlides}
          initialIndex={activeSlideIndex}
          onIndexChange={setActiveSlideIndex}
          alt={altText}
          title={designTitle}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
