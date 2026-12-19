"use client";

import { MessageSquare } from "lucide-react";
import { useViewer } from "@/components/ViewerProvider";

export function FeedbackTrigger() {
  const { openFeedbackModal } = useViewer();

  return (
    <button
      type="button"
      onClick={openFeedbackModal}
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground transition hover:bg-accent hover:text-foreground sm:mt-0.5 sm:h-10 sm:px-4 sm:text-sm"
    >
      <MessageSquare className="size-3.5 shrink-0 sm:size-4" />
      <span>Send us feedback</span>
    </button>
  );
}
