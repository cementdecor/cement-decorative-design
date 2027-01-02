"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle, X } from "lucide-react";
import { AuthModal } from "@/components/AuthModal";
import { FeedbackModal } from "@/components/FeedbackModal";
import { isValidUuid } from "@/lib/admin-helpers";
import { SITE_CONFIG } from "@/lib/config";
import { getSanitizedDisplayName } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/client";

export interface ViewerUser {
  id: string;
  displayName: string;
  isAdmin: boolean;
}

export interface AuthModalOptions {
  title?: string;
  description?: string;
  nextPath?: string;
}

interface ViewerContextValue {
  user: ViewerUser | null;
  authLoaded: boolean;
  commentsEnabled: boolean;
  setCommentsEnabled: (enabled: boolean) => void;
  favoriteIds: Set<string>;
  isFavorited: (imageId: string) => boolean;
  isFavoritePending: (imageId: string) => boolean;
  toggleFavorite: (imageId: string, nextPath?: string) => Promise<boolean>;
  openAuthModal: (options?: AuthModalOptions) => void;
  closeAuthModal: () => void;
  openFeedbackModal: () => void;
  signOut: () => Promise<void>;
}

const ViewerContext = createContext<ViewerContextValue | null>(null);

function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

export function ViewerProvider({
  children,
  initialCommentsEnabled = true,
}: {
  children: ReactNode;
  initialCommentsEnabled?: boolean;
}) {
  const router = useRouter();
  const [user, setUser] = useState<ViewerUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [commentsEnabled, setCommentsEnabled] = useState(initialCommentsEnabled);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(() => new Set());
  const [authModalState, setAuthModalState] = useState<
    (AuthModalOptions & { open: boolean })
  >({ open: false });
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [toast, setToast] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);

  const pendingFavoritesRef = useRef<Set<string>>(new Set());
  const pendingSignInToastRef = useRef(false);
  const syncedUserIdRef = useRef<string | null>(null);
  const favoriteIdsRef = useRef<Set<string>>(favoriteIds);
  favoriteIdsRef.current = favoriteIds;

  const userRef = useRef<ViewerUser | null>(user);
  userRef.current = user;

  useEffect(() => {
    setCommentsEnabled(initialCommentsEnabled);
  }, [initialCommentsEnabled]);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    const supabase = createClient();
    supabase
      .from("site_settings")
      .select("comments_enabled")
      .eq("id", 1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setCommentsEnabled(data.comments_enabled);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setAuthLoaded(true);
      return;
    }

    const supabase = createClient();
    let active = true;
    let syncSeq = 0;
    const pendingTimers = new Set<ReturnType<typeof setTimeout>>();

    async function loadUserFavorites(userId: string, seq: number) {
      const { data, error } = await supabase
        .from("favorites")
        .select("image_id")
        .eq("user_id", userId)
        .limit(1000);

      if (!active || seq !== syncSeq || error) return;
      setFavoriteIds(new Set((data ?? []).map((row) => row.image_id)));
    }

    async function syncUser(
      authUser: { id: string; user_metadata?: Record<string, unknown> } | null
    ) {
      if (!active) return;

      if (!authUser) {
        syncedUserIdRef.current = null;
        pendingSignInToastRef.current = false;
        setUser(null);
        setFavoriteIds(new Set());
        setAuthLoaded(true);
        return;
      }

      const hasSignInNotice =
        typeof document !== "undefined" &&
        document.cookie
          .split(";")
          .some((part) => part.trim() === "cdd_auth_notice=signed_in");

      // Supabase v2 re-fires onAuthStateChange on tab focus / token refresh;
      // avoid re-fetching profiles + favorites or emitting a new user reference.
      if (authUser.id === syncedUserIdRef.current && !hasSignInNotice) {
        return;
      }

      const seq = ++syncSeq;
      syncedUserIdRef.current = authUser.id;

      const fallbackName = getSanitizedDisplayName(
        authUser.user_metadata?.full_name
      );

      setUser((prev) =>
        prev?.id === authUser.id
          ? prev
          : { id: authUser.id, displayName: fallbackName, isAdmin: false }
      );
      setAuthModalState((prev) => (prev.open ? { open: false } : prev));

      if (hasSignInNotice && typeof document !== "undefined") {
        document.cookie =
          "cdd_auth_notice=; path=/; max-age=0; SameSite=Lax";
        pendingSignInToastRef.current = true;
      }

      const [{ data: profile }] = await Promise.all([
        supabase
          .from("profiles")
          .select("display_name, role")
          .eq("id", authUser.id)
          .maybeSingle(),
        loadUserFavorites(authUser.id, seq),
      ]);

      if (!active || seq !== syncSeq) return;
      const resolvedName = getSanitizedDisplayName(
        profile?.display_name ?? fallbackName
      );
      const isAdmin = profile?.role === "admin";
      setUser((prev) => {
        if (
          prev &&
          prev.id === authUser.id &&
          prev.displayName === resolvedName &&
          prev.isAdmin === isAdmin
        ) {
          return prev;
        }
        return {
          id: authUser.id,
          displayName: resolvedName,
          isAdmin,
        };
      });
      setAuthLoaded(true);

      if (pendingSignInToastRef.current) {
        pendingSignInToastRef.current = false;
        setToast({
          kind: "success",
          message:
            resolvedName && resolvedName !== "Guest"
              ? `Signed in successfully as ${resolvedName}.`
              : "Signed in successfully.",
        });
      }

      // Re-open feedback modal automatically after returning from OAuth ?feedback=1 flow.
      if (typeof window !== "undefined") {
        const currentUrl = new URL(window.location.href);
        if (currentUrl.searchParams.get("feedback") === "1") {
          currentUrl.searchParams.delete("feedback");
          window.history.replaceState(
            {},
            "",
            `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
          );
          setFeedbackOpen(true);
        }
      }
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const authUser = session?.user ?? null;
      // Defer Supabase queries outside the auth callback to avoid lock deadlocks.
      const timer = setTimeout(() => {
        pendingTimers.delete(timer);
        if (!active) return;
        void syncUser(authUser);
      }, 0);
      pendingTimers.add(timer);
    });

    return () => {
      active = false;
      for (const timer of pendingTimers) {
        clearTimeout(timer);
      }
      pendingTimers.clear();
      subscription.unsubscribe();
    };
  }, []);

  const openAuthModal = useCallback((options: AuthModalOptions = {}) => {
    setAuthModalState({ ...options, open: true });
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalState({ open: false });
  }, []);

  const openFeedbackModal = useCallback(() => {
    if (!userRef.current) {
      let nextPath = "/";
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("feedback", "1");
        nextPath = `${url.pathname}${url.search}${url.hash}`;
      }
      setAuthModalState({
        open: true,
        title: "Sign in to send feedback",
        description: `Sign in with Google to send private feedback to ${SITE_CONFIG.studioName}. Your email is never shown publicly.`,
        nextPath,
      });
      return;
    }

    setFeedbackOpen(true);
  }, []);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      setToast({
        kind: "error",
        message: "Could not sign out right now. Please try again.",
      });
      return;
    }
    if (typeof document !== "undefined") {
      document.cookie = "cdd_auth_notice=; path=/; max-age=0; SameSite=Lax";
    }
    syncedUserIdRef.current = null;
    setUser(null);
    setFavoriteIds(new Set());
    setFeedbackOpen(false);
    setToast({
      kind: "success",
      message: "Signed out successfully.",
    });
    router.refresh();
  }, [router]);

  const isFavorited = useCallback(
    (imageId: string) => favoriteIds.has(imageId),
    [favoriteIds]
  );

  const isFavoritePending = useCallback(
    (imageId: string) => pendingFavoritesRef.current.has(imageId),
    []
  );

  const toggleFavorite = useCallback(
    async (imageId: string, nextPath?: string): Promise<boolean> => {
      const currentUser = userRef.current;
      if (!currentUser) {
        openAuthModal({
          title: "Sign in to save favorites",
          description: `Sign in with Google to save your favorite ${SITE_CONFIG.studioName} designs and sync them across devices.`,
          nextPath,
        });
        return false;
      }

      if (!isSupabaseConfigured()) {
        setToast({
          kind: "error",
          message: "Authentication service is not configured.",
        });
        return false;
      }

      if (!isValidUuid(imageId)) {
        setToast({ kind: "error", message: "Invalid design ID." });
        return false;
      }

      if (pendingFavoritesRef.current.has(imageId)) {
        return false;
      }

      const cleanId = imageId.trim();
      const wasFavorited = favoriteIdsRef.current.has(imageId);
      const desiredState = !wasFavorited;

      pendingFavoritesRef.current.add(imageId);
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (desiredState) next.add(imageId);
        else next.delete(imageId);
        return next;
      });

      try {
        const supabase = createClient();
        let dbError: { code?: string; message?: string } | null = null;

        if (desiredState) {
          const { error } = await supabase
            .from("favorites")
            .insert({ user_id: currentUser.id, image_id: cleanId });
          if (error && error.code !== "23505") {
            dbError = error;
          }
        } else {
          const { error } = await supabase
            .from("favorites")
            .delete()
            .eq("user_id", currentUser.id)
            .eq("image_id", cleanId);
          if (error) {
            dbError = error;
          }
        }

        // Clear pending flag before updating favoriteIds so consumers (e.g. FavoritesGrid)
        // observe the settled state and refetch after the DB write has committed.
        pendingFavoritesRef.current.delete(imageId);

        if (dbError) {
          setFavoriteIds((prev) => {
            const reverted = new Set(prev);
            if (wasFavorited) reverted.add(imageId);
            else reverted.delete(imageId);
            return reverted;
          });

          const isAuthCode =
            dbError.code === "42501" || dbError.code === "PGRST301";
          if (isAuthCode) {
            const {
              data: { session },
            } = await supabase.auth.getSession();
            if (!session) {
              setUser(null);
              setFavoriteIds(new Set());
              openAuthModal({
                title: "Sign in to save favorites",
                description: "Please sign in with Google to continue.",
                nextPath,
              });
              return false;
            }
          }

          const message =
            dbError.code === "23503"
              ? "Design not found."
              : desiredState
                ? "Could not save favorite."
                : "Could not remove favorite.";
          setToast({ kind: "error", message });
          return false;
        }

        setFavoriteIds((prev) => {
          const synced = new Set(prev);
          if (desiredState) synced.add(imageId);
          else synced.delete(imageId);
          return synced;
        });

        return true;
      } catch {
        pendingFavoritesRef.current.delete(imageId);
        setFavoriteIds((prev) => {
          const reverted = new Set(prev);
          if (wasFavorited) reverted.add(imageId);
          else reverted.delete(imageId);
          return reverted;
        });
        setToast({
          kind: "error",
          message: "Could not update favorite right now.",
        });
        return false;
      } finally {
        pendingFavoritesRef.current.delete(imageId);
      }
    },
    [openAuthModal]
  );

  const value = useMemo<ViewerContextValue>(
    () => ({
      user,
      authLoaded,
      commentsEnabled,
      setCommentsEnabled,
      favoriteIds,
      isFavorited,
      isFavoritePending,
      toggleFavorite,
      openAuthModal,
      closeAuthModal,
      openFeedbackModal,
      signOut,
    }),
    [
      user,
      authLoaded,
      commentsEnabled,
      favoriteIds,
      isFavorited,
      isFavoritePending,
      toggleFavorite,
      openAuthModal,
      closeAuthModal,
      openFeedbackModal,
      signOut,
    ]
  );

  return (
    <ViewerContext.Provider value={value}>
      {children}

      <AuthModal
        open={authModalState.open}
        onClose={closeAuthModal}
        title={authModalState.title}
        description={authModalState.description}
        nextPath={authModalState.nextPath}
      />

      <FeedbackModal
        open={feedbackOpen}
        onClose={() => setFeedbackOpen(false)}
        onRequireAuth={() =>
          openAuthModal({
            title: "Sign in to send feedback",
            description: `Sign in with Google to send private feedback to ${SITE_CONFIG.studioName}.`,
          })
        }
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-5 left-1/2 z-[70] flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-full border bg-card py-2 pr-2.5 pl-3.5 text-xs font-medium shadow-soft ${
            toast.kind === "success"
              ? "border-border text-foreground"
              : "border-destructive/30 text-destructive"
          }`}
        >
          {toast.kind === "success" ? (
            <CheckCircle2 className="size-4 shrink-0 text-whatsapp" />
          ) : (
            <AlertCircle className="size-4 shrink-0 text-destructive" />
          )}
          <span className="truncate">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-accent hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        </div>
      )}
    </ViewerContext.Provider>
  );
}

export function useViewer(): ViewerContextValue {
  const ctx = useContext(ViewerContext);
  if (!ctx) {
    throw new Error("useViewer must be used within a ViewerProvider.");
  }
  return ctx;
}
