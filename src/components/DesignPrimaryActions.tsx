"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Heart, Link2, MessageCircle, Share2 } from "lucide-react";
import { useViewer } from "@/components/ViewerProvider";
import { isValidUuid } from "@/lib/admin-helpers";
import { SITE_CONFIG, getWhatsAppUrl } from "@/lib/config";
import { createClient } from "@/lib/supabase/client";

interface DesignPrimaryActionsProps {
  designId: string;
  designTitle: string;
  designDescription?: string;
  categoryName: string;
  clientOnly?: boolean;
}

export function DesignPrimaryActions({
  designId,
  designTitle,
  designDescription,
  categoryName,
  clientOnly = false,
}: DesignPrimaryActionsProps) {
  const { isFavorited, toggleFavorite } = useViewer();
  const favorited = isFavorited(designId);
  const designPath = `/design/${designId}`;

  const [origin, setOrigin] = useState(() =>
    clientOnly && typeof window !== "undefined"
      ? window.location.origin
      : SITE_CONFIG.siteUrl.replace(/\/+$/, "")
  );
  const [canWebShare, setCanWebShare] = useState(
    () =>
      clientOnly &&
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function"
  );
  const [copiedDesignId, setCopiedDesignId] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const shareUrl = `${origin}/design/${designId}`;
  const copied = copiedDesignId === designId;

  useEffect(() => {
    setCopiedDesignId(null);
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
      setCanWebShare(typeof navigator.share === "function");
    }
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, [designId]);

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `${designTitle} — ${SITE_CONFIG.studioName}\n${shareUrl}`
  )}`;

  async function copyLinkToClipboard() {
    const currentUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/design/${designId}`
        : shareUrl;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(currentUrl);
      } else {
        const tempInput = document.createElement("input");
        tempInput.value = currentUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        document.execCommand("copy");
        document.body.removeChild(tempInput);
      }
      setCopiedDesignId(designId);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedDesignId(null), 2000);
    } catch {
      // Clipboard may be blocked in restricted contexts.
    }
  }

  async function handleWebShare() {
    const currentUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/design/${designId}`
        : shareUrl;
    if (canWebShare && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${designTitle} — ${SITE_CONFIG.studioName}`,
          text:
            designDescription ||
            `Handcrafted ${categoryName.toLowerCase()} by ${SITE_CONFIG.studioName}`,
          url: currentUrl,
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
    await toggleFavorite(designId, designPath);
  }

  return (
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
  );
}

interface DesignInquiryCalloutProps {
  designId: string;
  designTitle: string;
  clientOnly?: boolean;
}

export function DesignInquiryCallout({
  designId,
  designTitle,
  clientOnly = false,
}: DesignInquiryCalloutProps) {
  const { user } = useViewer();
  const [origin, setOrigin] = useState(() =>
    clientOnly && typeof window !== "undefined"
      ? window.location.origin
      : SITE_CONFIG.siteUrl.replace(/\/+$/, "")
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, [designId]);

  const shareUrl = `${origin}/design/${designId}`;

  const studioInquiryUrl = getWhatsAppUrl(
    `Hello ${SITE_CONFIG.artisan.name}, I liked this cement design (${designTitle}) and would like to discuss a project: ${shareUrl}`
  );

  function handleInquiryClick() {
    // Fire-and-forget when signed in; never blocks opening WhatsApp.
    if (
      !user ||
      !isValidUuid(designId) ||
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ) {
      return;
    }

    const userId = user.id;
    const cleanId = designId.trim();
    void (async () => {
      try {
        const supabase = createClient();
        const { error } = await supabase
          .from("inquiries")
          .insert({ user_id: userId, image_id: cleanId });
        if (
          error &&
          error.code !== "23505" &&
          error.code !== "42P01" &&
          error.code !== "PGRST205"
        ) {
          console.error("Failed to record inquiry:", error.message);
        }
      } catch {
        // Never block or surface errors on fire-and-forget inquiry tracking.
      }
    })();
  }

  return (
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
  );
}
