"use client";

const SCROLL_LOCK_STORE_KEY = "__cddBackgroundScrollLock";

interface StyleSnapshot {
  overflow: string;
  overflowX: string;
  overflowY: string;
  overscrollBehaviorY: string;
}

interface HtmlStyleSnapshot extends StyleSnapshot {
  scrollBehavior: string;
  scrollbarGutter: string;
}

interface BodyStyleSnapshot extends StyleSnapshot {
  position: string;
  top: string;
  left: string;
  right: string;
  width: string;
  paddingRight: string;
}

interface ScrollLockRecord {
  tokens: Set<symbol>;
  scrollX: number;
  scrollY: number;
  htmlSnapshot: HtmlStyleSnapshot;
  bodySnapshot: BodyStyleSnapshot;
}

type WindowWithScrollLock = Window & {
  [SCROLL_LOCK_STORE_KEY]?: ScrollLockRecord | null;
};

/**
 * Ref-counted background scroll lock shared on window so stacked modals
 * never overwrite saved scroll offsets or unlock prematurely.
 */
export function acquireBackgroundScrollLock(token: symbol): () => void {
  const win = window as WindowWithScrollLock;
  let record = win[SCROLL_LOCK_STORE_KEY];

  if (record && record.tokens.size > 0) {
    record.tokens.add(token);
  } else {
    const rootEl = document.documentElement;
    const bodyEl = document.body;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;

    const htmlSnapshot: HtmlStyleSnapshot = {
      overflow: rootEl.style.overflow,
      overflowX: rootEl.style.overflowX,
      overflowY: rootEl.style.overflowY,
      overscrollBehaviorY: rootEl.style.overscrollBehaviorY,
      scrollBehavior: rootEl.style.scrollBehavior,
      scrollbarGutter: rootEl.style.scrollbarGutter,
    };

    const bodySnapshot: BodyStyleSnapshot = {
      position: bodyEl.style.position,
      top: bodyEl.style.top,
      left: bodyEl.style.left,
      right: bodyEl.style.right,
      width: bodyEl.style.width,
      overflow: bodyEl.style.overflow,
      overflowX: bodyEl.style.overflowX,
      overflowY: bodyEl.style.overflowY,
      overscrollBehaviorY: bodyEl.style.overscrollBehaviorY,
      paddingRight: bodyEl.style.paddingRight,
    };

    const beforeBodyWidth = bodyEl.getBoundingClientRect().width;
    const computedBody = window.getComputedStyle(bodyEl);
    const basePaddingRight = parseFloat(computedBody.paddingRight) || 0;
    const isBorderBox = computedBody.boxSizing === "border-box";

    rootEl.style.overflow = "hidden";
    rootEl.style.overscrollBehaviorY = "none";
    rootEl.style.scrollbarGutter = "auto";

    bodyEl.style.position = "fixed";
    bodyEl.style.top = `-${scrollY}px`;
    bodyEl.style.left = "0px";
    bodyEl.style.right = "0px";
    bodyEl.style.width = "100%";
    bodyEl.style.overflow = "hidden";
    bodyEl.style.overscrollBehaviorY = "none";

    const afterBodyWidth = bodyEl.getBoundingClientRect().width;
    const widthExpansion = afterBodyWidth - beforeBodyWidth;
    if (widthExpansion > 0.5) {
      if (!isBorderBox) {
        bodyEl.style.width = "";
      }
      bodyEl.style.paddingRight = `${basePaddingRight + widthExpansion}px`;
    }

    record = {
      tokens: new Set([token]),
      scrollX,
      scrollY,
      htmlSnapshot,
      bodySnapshot,
    };
    win[SCROLL_LOCK_STORE_KEY] = record;
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;

    const current = win[SCROLL_LOCK_STORE_KEY];
    if (!current) return;

    current.tokens.delete(token);
    if (current.tokens.size > 0) return;

    win[SCROLL_LOCK_STORE_KEY] = null;

    const rootEl = document.documentElement;
    const bodyEl = document.body;

    // Force instant scroll restoration by temporarily overriding css smooth-scroll.
    rootEl.style.scrollBehavior = "auto";
    rootEl.style.overflow = current.htmlSnapshot.overflow;
    rootEl.style.overflowX = current.htmlSnapshot.overflowX;
    rootEl.style.overflowY = current.htmlSnapshot.overflowY;
    rootEl.style.overscrollBehaviorY = current.htmlSnapshot.overscrollBehaviorY;
    rootEl.style.scrollbarGutter = current.htmlSnapshot.scrollbarGutter;

    bodyEl.style.position = current.bodySnapshot.position;
    bodyEl.style.top = current.bodySnapshot.top;
    bodyEl.style.left = current.bodySnapshot.left;
    bodyEl.style.right = current.bodySnapshot.right;
    bodyEl.style.width = current.bodySnapshot.width;
    bodyEl.style.overflow = current.bodySnapshot.overflow;
    bodyEl.style.overflowX = current.bodySnapshot.overflowX;
    bodyEl.style.overflowY = current.bodySnapshot.overflowY;
    bodyEl.style.overscrollBehaviorY = current.bodySnapshot.overscrollBehaviorY;
    bodyEl.style.paddingRight = current.bodySnapshot.paddingRight;

    // Flush document layout before jumping back to the saved scroll coordinates.
    void rootEl.offsetHeight;
    window.scrollTo({
      left: current.scrollX,
      top: current.scrollY,
      behavior: "instant",
    });

    rootEl.style.scrollBehavior = current.htmlSnapshot.scrollBehavior;
  };
}
