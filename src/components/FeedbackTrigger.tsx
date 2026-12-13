"use client";

import { useViewer } from "@/components/ViewerProvider";

export function FeedbackTrigger() {
  const { openFeedbackModal } = useViewer();

  return (
    <button
      type="button"
      onClick={openFeedbackModal}
      className="mt-1 text-left text-sm text-muted-foreground underline underline-offset-4 transition hover:text-foreground"
    >
      Send us feedback
    </button>
  );
}
