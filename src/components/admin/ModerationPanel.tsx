"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquare, MessagesSquare, Search, Trash2 } from "lucide-react";
import {
  deleteCommentAction,
  deleteFeedbackAction,
  setCommentsEnabledAction,
} from "@/app/admin/actions";
import { formatAdminDate, safeFeedThumbUrl } from "@/lib/admin-helpers";
import { ConfirmDialog } from "./ConfirmDialog";
import type { AdminComment, AdminFeedback } from "./types";

interface ModerationPanelProps {
  comments: AdminComment[];
  feedback: AdminFeedback[];
  commentsEnabled: boolean;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

type ModerationFilter = "all" | "comments" | "feedback";

type DeleteTarget =
  | { kind: "comment"; item: AdminComment }
  | { kind: "feedback"; item: AdminFeedback }
  | null;

export function ModerationPanel({
  comments,
  feedback,
  commentsEnabled: initialCommentsEnabled,
  onSuccess,
  onError,
}: ModerationPanelProps) {
  const [view, setView] = useState<ModerationFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [deleting, setDeleting] = useState(false);
  const [commentsEnabled, setCommentsEnabled] = useState(initialCommentsEnabled);
  const [togglingComments, setTogglingComments] = useState(false);

  useEffect(() => {
    setCommentsEnabled(initialCommentsEnabled);
  }, [initialCommentsEnabled]);

  async function handleToggleComments() {
    if (togglingComments) return;
    const nextEnabled = !commentsEnabled;
    setTogglingComments(true);
    setCommentsEnabled(nextEnabled);
    try {
      const result = await setCommentsEnabledAction(nextEnabled);
      if (!result.ok) {
        setCommentsEnabled(!nextEnabled);
        onError(result.error);
        return;
      }
      setCommentsEnabled(result.commentsEnabled);
      onSuccess(
        result.commentsEnabled
          ? "Public comments turned on across the site."
          : "Public comments turned off across the site (Comments section hidden)."
      );
    } catch {
      setCommentsEnabled(!nextEnabled);
      onError("Could not update comment settings.");
    } finally {
      setTogglingComments(false);
    }
  }

  const q = searchQuery.trim().toLowerCase();

  const filteredComments = useMemo(() => {
    if (!q) return comments;
    return comments.filter(
      (c) =>
        c.body.toLowerCase().includes(q) ||
        c.authorName.toLowerCase().includes(q) ||
        c.imageTitle.toLowerCase().includes(q)
    );
  }, [comments, q]);

  const filteredFeedback = useMemo(() => {
    if (!q) return feedback;
    return feedback.filter(
      (f) =>
        f.message.toLowerCase().includes(q) ||
        f.authorName.toLowerCase().includes(q)
    );
  }, [feedback, q]);

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const result =
        deleteTarget.kind === "comment"
          ? await deleteCommentAction(deleteTarget.item.id)
          : await deleteFeedbackAction(deleteTarget.item.id);

      if (!result.ok) {
        onError(result.error);
        setDeleteTarget(null);
        return;
      }

      const kindLabel =
        deleteTarget.kind === "comment" ? "comment" : "feedback message";
      setDeleteTarget(null);
      onSuccess(`Deleted ${kindLabel}.`);
    } catch {
      onError("Failed to delete entry.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Global Public Comments Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5 shadow-2xs">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-lg font-semibold text-foreground">
              Public comments
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                commentsEnabled
                  ? "bg-whatsapp/15 text-whatsapp"
                  : "bg-secondary text-muted-foreground"
              }`}
            >
              {commentsEnabled ? "Enabled" : "Turned off"}
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {commentsEnabled
              ? "Visitors can read comments and sign in to post new comments on designs."
              : "The Comments section is completely hidden on all design pages and modals. Existing comments stay saved below."}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={commentsEnabled}
          aria-label="Toggle public comments"
          disabled={togglingComments}
          onClick={handleToggleComments}
          className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60 ${
            commentsEnabled
              ? "border-primary bg-primary"
              : "border-border bg-secondary"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block size-5 transform rounded-full bg-card shadow-xs transition ${
              commentsEnabled ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `All (${comments.length + feedback.length})` },
              { id: "comments", label: `Comments (${comments.length})` },
              { id: "feedback", label: `Feedback (${feedback.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`inline-flex h-8 items-center rounded-full px-3.5 text-xs font-medium transition ${
                view === item.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search text or author…"
            aria-label="Search comments and feedback"
            className="h-9 w-full rounded-full border border-input bg-background pr-3 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>
      </div>

      {/* Comments Section */}
      {(view === "all" || view === "comments") && (
        <section
          aria-labelledby="moderation-comments-heading"
          className="rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
        >
          <div className="flex items-center gap-2">
            <MessagesSquare className="size-4 text-muted-foreground" />
            <h2
              id="moderation-comments-heading"
              className="font-display text-xl font-semibold text-foreground"
            >
              Design comments ({filteredComments.length})
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Public comments left on individual designs. Only display names are shown.
          </p>

          {filteredComments.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-border bg-background px-4 py-10 text-center text-xs text-muted-foreground">
              {comments.length === 0
                ? "No design comments yet."
                : "No comments match your search."}
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {filteredComments.map((comment) => {
                const thumb = safeFeedThumbUrl(comment.imagePublicId);

                return (
                  <li
                    key={comment.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-background p-4"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={comment.imageTitle || "Commented design"}
                          width={48}
                          height={48}
                          loading="lazy"
                          decoding="async"
                          className="size-12 shrink-0 rounded-lg border border-border object-cover bg-muted"
                        />
                      ) : (
                        <div className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-[10px] text-muted-foreground">
                          Design
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-semibold text-foreground">
                            {comment.authorName}
                          </span>
                          <span className="text-muted-foreground">on</span>
                          <span className="truncate font-medium text-foreground">
                            {comment.imageTitle || "Untitled design"}
                          </span>
                          <span className="text-muted-foreground">·</span>
                          <span className="text-muted-foreground">
                            {formatAdminDate(comment.createdAt)}
                          </span>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                          {comment.body}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({ kind: "comment", item: comment })
                      }
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/8 px-3 text-xs font-medium text-destructive transition hover:bg-destructive/15"
                    >
                      <Trash2 className="size-3" />
                      <span>Delete</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Feedback Section */}
      {(view === "all" || view === "feedback") && (
        <section
          aria-labelledby="moderation-feedback-heading"
          className="rounded-xl border border-border bg-card p-5 shadow-2xs sm:p-6"
        >
          <div className="flex items-center gap-2">
            <MessageSquare className="size-4 text-muted-foreground" />
            <h2
              id="moderation-feedback-heading"
              className="font-display text-xl font-semibold text-foreground"
            >
              User feedback ({filteredFeedback.length})
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Private feedback submitted by signed-in visitors.
          </p>

          {filteredFeedback.length === 0 ? (
            <div className="mt-4 rounded-xl border border-dashed border-border bg-background px-4 py-10 text-center text-xs text-muted-foreground">
              {feedback.length === 0
                ? "No feedback messages yet."
                : "No feedback matches your search."}
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {filteredFeedback.map((entry) => (
                <li
                  key={entry.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-background p-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                      <span className="font-semibold text-foreground">
                        {entry.authorName}
                      </span>
                      <span className="text-muted-foreground">·</span>
                      <span className="text-muted-foreground">
                        {formatAdminDate(entry.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                      {entry.message}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({ kind: "feedback", item: entry })
                    }
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-destructive/30 bg-destructive/8 px-3 text-xs font-medium text-destructive transition hover:bg-destructive/15"
                  >
                    <Trash2 className="size-3" />
                    <span>Delete</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={
          deleteTarget?.kind === "comment"
            ? "Delete this comment?"
            : "Delete this feedback?"
        }
        description={
          deleteTarget?.kind === "comment"
            ? `Remove the comment by ${deleteTarget.item.authorName} from "${deleteTarget.item.imageTitle || "Untitled design"}"?`
            : deleteTarget
              ? `Remove the feedback message from ${deleteTarget.item.authorName}?`
              : ""
        }
        confirmLabel="Delete"
        pending={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
