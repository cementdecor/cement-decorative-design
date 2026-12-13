"use client";

import { useCallback, useEffect, useRef } from "react";
import { DesignDetailContent } from "@/components/DesignDetailContent";
import type { FeedImageItem } from "@/lib/feed";

interface DetailModalProps {
  design: FeedImageItem | null;
  onClose: () => void;
  onSelectDesign: (design: FeedImageItem) => void;
}

export function DetailModal({
  design,
  onClose,
  onSelectDesign,
}: DetailModalProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const hasPushedHistoryRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const isOpen = design !== null;

  const handleManualClose = useCallback(() => {
    if (hasPushedHistoryRef.current) {
      hasPushedHistoryRef.current = false;
      onCloseRef.current();
      window.history.back();
      return;
    }
    onCloseRef.current();
  }, []);

  const handleNavigateAway = useCallback(() => {
    hasPushedHistoryRef.current = false;
    onCloseRef.current();
  }, []);

  // Push one lightweight history state when opening so Browser Back closes the modal.
  useEffect(() => {
    if (!isOpen) return;

    window.history.pushState(
      { ...(window.history.state ?? {}), cddDetailModal: true },
      ""
    );
    hasPushedHistoryRef.current = true;

    function onPopState() {
      if (hasPushedHistoryRef.current) {
        hasPushedHistoryRef.current = false;
        onCloseRef.current();
      }
    }

    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        handleManualClose();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, handleManualClose]);

  useEffect(() => {
    if (design && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [design]);

  if (!design) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2.5 backdrop-blur-[2px] sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-modal-title"
      onClick={handleManualClose}
    >
      <div
        ref={scrollContainerRef}
        onClick={(e) => e.stopPropagation()}
        className="relative max-h-[92dvh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-border bg-card shadow-soft"
      >
        <DesignDetailContent
          key={design.id}
          design={design}
          mode="modal"
          onSelectDesign={onSelectDesign}
          onNavigateAway={handleNavigateAway}
          onClose={handleManualClose}
        />
      </div>
    </div>
  );
}
