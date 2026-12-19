"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Layers,
  MessageSquare,
  SlidersHorizontal,
  X,
  AlertCircle,
} from "lucide-react";
import { BeforeAfterPanel } from "./BeforeAfterPanel";
import { CategoriesPanel } from "./CategoriesPanel";
import { ImagesTablePanel } from "./ImagesTablePanel";
import { ModerationPanel } from "./ModerationPanel";
import { UploadDesignCard } from "./UploadDesignCard";
import type { AdminDashboardData } from "./types";

type AdminTab = "designs" | "categories" | "before-after" | "moderation";

interface AdminDashboardClientProps {
  data: AdminDashboardData;
}

export function AdminDashboardClient({ data }: AdminDashboardClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>("designs");
  const [banner, setBanner] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  function handleSuccess(text: string) {
    setBanner({ kind: "success", text });
    router.refresh();
  }

  function handleError(text: string, shouldRefresh = false) {
    setBanner({ kind: "error", text });
    if (shouldRefresh) {
      router.refresh();
    }
  }

  const moderationCount =
    data.stats.totalComments + data.stats.totalFeedback;
  const beforeAfterActive = Boolean(
    data.beforeAfter.beforePublicId && data.beforeAfter.afterImageId
  );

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
      id: "categories",
      label: "Categories & Covers",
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
            Upload designs, organize categories &amp; covers, manage Before &amp; After, and moderate community messages.
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex h-10 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-2xs transition hover:bg-accent"
        >
          <span>View public site</span>
          <ExternalLink className="size-3.5 text-muted-foreground" />
        </Link>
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
            {data.stats.totalComments} comments · {data.stats.totalFeedback} feedback
            {!data.commentsEnabled && " · Comments off"}
          </p>
        </div>
      </dl>

      {/* Status Banner */}
      {banner && (
        <div
          role={banner.kind === "error" ? "alert" : "status"}
          className={`mt-5 flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            banner.kind === "error"
              ? "border-destructive/30 bg-destructive/10 text-destructive"
              : "border-whatsapp/30 bg-whatsapp/10 text-foreground"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.kind === "error" ? (
              <AlertCircle className="size-4 shrink-0 text-destructive" />
            ) : (
              <CheckCircle2 className="size-4 shrink-0 text-whatsapp" />
            )}
            <span className="font-medium">{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="Dismiss message"
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-black/5 hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="mt-6 flex flex-wrap gap-2 border-b border-border pb-4"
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
              className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition ${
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
              cloudinaryConfigured={data.cloudinaryConfigured}
              onSuccess={handleSuccess}
              onError={handleError}
            />
            <ImagesTablePanel
              images={data.images}
              categories={data.categories}
              beforeAfterAfterId={data.beforeAfter.afterImageId}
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
    </main>
  );
}
