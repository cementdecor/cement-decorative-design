"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import {
  ExternalLink,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { refreshPublicCacheAction } from "@/app/admin/actions";
import { AdminToast, type AdminToastMessage } from "./AdminToast";
import { BeforeAfterPanel } from "./BeforeAfterPanel";
import { CategoriesPanel } from "./CategoriesPanel";
import { HeroShowcasePanel } from "./HeroShowcasePanel";
import { ImagesTablePanel } from "./ImagesTablePanel";
import { ModerationPanel } from "./ModerationPanel";
import { UploadDesignCard } from "./UploadDesignCard";
import type { AdminDashboardData } from "./types";

type AdminTab =
  | "designs"
  | "hero"
  | "categories"
  | "before-after"
  | "moderation";

interface AdminDashboardClientProps {
  data: AdminDashboardData;
}

export function AdminDashboardClient({ data }: AdminDashboardClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>("designs");
  const [refreshingCache, setRefreshingCache] = useState(false);
  const [toast, setToast] = useState<AdminToastMessage | null>(null);
  const toastSeqRef = useRef(0);

  const showToast = useCallback((kind: "success" | "error", text: string) => {
    toastSeqRef.current += 1;
    setToast({ id: toastSeqRef.current, kind, text });
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToast((current) => (current?.id === id ? null : current));
  }, []);

  function handleSuccess(text: string) {
    showToast("success", text);
    router.refresh();
  }

  function handleError(text: string, shouldRefresh = false) {
    showToast("error", text);
    if (shouldRefresh) {
      router.refresh();
    }
  }

  async function handleRefreshPublicSite() {
    if (refreshingCache) return;
    setRefreshingCache(true);
    try {
      const result = await refreshPublicCacheAction();
      if (!result.ok) {
        handleError(result.error);
        return;
      }
      handleSuccess(
        "Public site cache refreshed. Updates may take up to ~60s to appear globally."
      );
    } catch {
      handleError("Could not refresh public site cache. Please try again.");
    } finally {
      setRefreshingCache(false);
    }
  }

  const moderationCount =
    data.stats.totalComments + data.stats.totalFeedback;
  const beforeAfterActive = Boolean(
    data.beforeAfter.beforePublicId && data.beforeAfter.afterImageId
  );
  const heroPinnedCount = [
    data.heroShowcase.slot1Id,
    data.heroShowcase.slot2Id,
    data.heroShowcase.slot3Id,
  ].filter(Boolean).length;

  const tabs: Array<{
    id: AdminTab;
    label: string;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "designs",
      label: "Designs & Upload",
      badge: String(data.images.length),
      icon: ImageIcon,
    },
    {
      id: "hero",
      label: "Hero Showcase",
      badge: `${heroPinnedCount}/3 pinned`,
      icon: Sparkles,
    },
    {
      id: "categories",
      label: "Categories",
      badge: String(data.categories.length),
      icon: FolderOpen,
    },
    {
      id: "before-after",
      label: "Before & After",
      badge: beforeAfterActive ? "Active" : "Unset",
      icon: SlidersHorizontal,
    },
    {
      id: "moderation",
      label: "Feedback & Comments",
      badge: String(moderationCount),
      icon: MessageSquare,
    },
  ];

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Studio CMS
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-foreground sm:text-4xl">
            Admin dashboard
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Upload designs, organize categories, manage Before &amp; After, and moderate community messages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefreshPublicSite}
            disabled={refreshingCache}
            title="Refresh the public gallery cache so newly uploaded or edited designs show right away"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-65"
          >
            <RefreshCw
              className={`size-3.5 ${refreshingCache ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            <span>{refreshingCache ? "Refreshing…" : "Refresh public site"}</span>
          </button>

          <Link
            href="/"
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
          >
            <span>View public site</span>
            <ExternalLink className="size-3.5 text-muted-foreground" />
          </Link>
        </div>
      </div>

      {/* Live Stats Strip */}
      <dl className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <ImageIcon className="size-3.5" />
            <span>Total designs</span>
          </dt>
          <dd className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">
            {data.stats.totalDesigns}
          </dd>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Layers className="size-3.5" />
            <span>Categories</span>
          </dt>
          <dd className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">
            {data.stats.totalCategories}
          </dd>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Heart className="size-3.5" />
            <span>Appreciations</span>
          </dt>
          <dd className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">
            {data.stats.totalAppreciations}
          </dd>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
          <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <MessageSquare className="size-3.5" />
            <span>Moderation</span>
          </dt>
          <dd className="mt-2 font-display text-2xl font-semibold text-foreground sm:text-3xl">
            {moderationCount}
          </dd>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {data.stats.totalComments} {data.stats.totalComments === 1 ? "comment" : "comments"} · {data.stats.totalFeedback} feedback
            {!data.commentsEnabled && " · Comments off"}
          </p>
        </div>
      </dl>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="no-scrollbar mt-6 flex flex-nowrap gap-2 overflow-x-auto border-b border-border pb-4 sm:flex-wrap"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`admin-tab-${tab.id}`}
              aria-selected={active}
              aria-controls={`admin-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium transition ${
                active
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "border border-border bg-card text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <Icon className="size-4" />
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  active
                    ? "bg-primary-foreground/18 text-primary-foreground"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                {tab.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Tab Panel */}
      <div className="mt-6">
        {activeTab === "designs" && (
          <div
            role="tabpanel"
            id="admin-panel-designs"
            aria-labelledby="admin-tab-designs"
            className="grid items-start gap-6 lg:grid-cols-[380px_1fr]"
          >
            <UploadDesignCard
              categories={data.categories}
              existingImages={data.images}
              cloudinaryConfigured={data.cloudinaryConfigured}
              onSuccess={handleSuccess}
              onError={handleError}
            />
            <ImagesTablePanel
              images={data.images}
              categories={data.categories}
              beforeAfterAfterId={data.beforeAfter.afterImageId}
              heroShowcase={data.heroShowcase}
              cloudinaryConfigured={data.cloudinaryConfigured}
              onSuccess={handleSuccess}
              onError={handleError}
            />
          </div>
        )}

        {activeTab === "hero" && (
          <div
            role="tabpanel"
            id="admin-panel-hero"
            aria-labelledby="admin-tab-hero"
          >
            <HeroShowcasePanel
              heroShowcase={data.heroShowcase}
              images={data.images}
              categories={data.categories}
              onSuccess={handleSuccess}
              onError={handleError}
            />
          </div>
        )}

        {activeTab === "categories" && (
          <div
            role="tabpanel"
            id="admin-panel-categories"
            aria-labelledby="admin-tab-categories"
          >
            <CategoriesPanel
              categories={data.categories}
              images={data.images}
              onSuccess={handleSuccess}
              onError={handleError}
            />
          </div>
        )}

        {activeTab === "before-after" && (
          <div
            role="tabpanel"
            id="admin-panel-before-after"
            aria-labelledby="admin-tab-before-after"
          >
            <BeforeAfterPanel
              beforeAfter={data.beforeAfter}
              images={data.images}
              categories={data.categories}
              cloudinaryConfigured={data.cloudinaryConfigured}
              onSuccess={handleSuccess}
              onError={handleError}
            />
          </div>
        )}

        {activeTab === "moderation" && (
          <div
            role="tabpanel"
            id="admin-panel-moderation"
            aria-labelledby="admin-tab-moderation"
          >
            <ModerationPanel
              comments={data.comments}
              feedback={data.feedback}
              commentsEnabled={data.commentsEnabled}
              onSuccess={handleSuccess}
              onError={handleError}
            />
          </div>
        )}
      </div>

      <AdminToast toast={toast} onDismiss={dismissToast} />
    </main>
  );
}
