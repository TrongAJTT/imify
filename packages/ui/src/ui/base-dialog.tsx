import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "./utils";

export type BaseDialogSize =
  | "sm"
  | "md"
  | "lg"
  | "xl"
  | "2xl"
  | "3xl"
  | "4xl"
  | "5xl"
  | "6xl"
  | "7xl"
  | "full"
  | "none";

const SIZE_CLASSES: Record<BaseDialogSize, string> = {
  sm: "max-w-sm",
  md: "max-w-md",
  lg: "max-w-lg",
  xl: "max-w-xl",
  "2xl": "max-w-2xl",
  "3xl": "max-w-3xl",
  "4xl": "max-w-4xl",
  "5xl": "max-w-5xl",
  "6xl": "max-w-6xl",
  "7xl": "max-w-7xl",
  full: "max-w-full",
  none: "",
};

export interface BaseDialogProps {
  isOpen: boolean;
  onClose: () => void;
  isDirty?: boolean;
  /** Optional callback when a close attempt is made while isDirty is true */
  onDirtyCloseAttempt?: () => void;
  /** Optional guard to block a close attempt for specific event types */
  shouldBlockCloseAttempt?: (eventType: string) => boolean;
  children: React.ReactNode;
  className?: string;
  /** The container class for the inner content wrapper */
  contentClassName?: string;
  /** Dialog size variant on desktop (width + max-height). Defaults to "3xl" for backward compatibility. */
  size?: BaseDialogSize;
  /**
   * Whether the dialog should be full screen on mobile devices (<= 599px).
   * Overrides borders, margins, and border radius on mobile viewports.
   * @default false
   */
  mobileFullscreen?: boolean;
  /**
   * Whether to automatically render a close [X] button at the top-right corner.
   * Clicking the button safely triggers `handleCloseAttempt()`.
   * @default true
   */
  showCloseButton?: boolean;
  /** Custom class for the close button */
  closeButtonClassName?: string;
  /** Custom aria-label for the close button. Defaults to "Close dialog". */
  closeButtonAriaLabel?: string;
  /** Optional header node */
  header?: React.ReactNode;
  /** Optional footer node */
  footer?: React.ReactNode;
  /** Whether the header should be sticky at the top when content scrolls */
  stickyHeader?: boolean;
  /** Whether the footer should be sticky at the bottom when content scrolls */
  stickyFooter?: boolean;
  headerClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
}

/**
 * BaseDialog
 * A reusable modal dialog component using the native HTML <dialog> element.
 * Features:
 * 1. Native backdrop support (::backdrop) with Tailwind CSS styling
 * 2. Proper ESC key handling and click-outside (backdrop click) detection
 * 3. Mobile safe-area / viewport boundary handling & mobileFullscreen support
 * 4. Built-in close button with isDirty verification
 * 5. Scroll lock on underlying page content when open
 * 6. Responsive desktop size presets (sm -> 7xl, full, none)
 */
export function BaseDialog({
  isOpen,
  onClose,
  isDirty = false,
  onDirtyCloseAttempt,
  shouldBlockCloseAttempt,
  children,
  className = "",
  contentClassName = "",
  size = "3xl",
  mobileFullscreen = false,
  showCloseButton = true,
  closeButtonClassName = "",
  closeButtonAriaLabel = "Close dialog",
  header,
  footer,
  stickyHeader,
  stickyFooter,
  headerClassName = "",
  bodyClassName = "",
  footerClassName = "",
}: BaseDialogProps): React.ReactElement | null {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const mouseDownOnBackdropRef = useRef(false);
  const [mounted, setMounted] = React.useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Sync React's isOpen state with Native Dialog API
  useEffect(() => {
    if (!mounted) return;
    const dialogNode = dialogRef.current;
    if (!dialogNode) return;

    if (isOpen) {
      if (!dialogNode.open) {
        dialogNode.showModal();
        if (!dialogNode.querySelector("[autofocus]")) {
          dialogNode.focus({ preventScroll: true });
        }
      }
    } else {
      if (dialogNode.open) {
        dialogNode.close();
      }
    }
  }, [isOpen, mounted]);

  // Lock body scroll when dialog is open
  useEffect(() => {
    if (isOpen && mounted) {
      const originalStyle = window.getComputedStyle(document.body).overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalStyle;
      };
    }
  }, [isOpen, mounted]);

  // Cleanup on unmount (ensure dialog is closed and not orphaned)
  useEffect(() => {
    return () => {
      const dialogNode = dialogRef.current;
      if (dialogNode?.open) {
        dialogNode.close();
      }
    };
  }, []);

  const handleCloseAttempt = (e?: React.SyntheticEvent) => {
    const eventType = e?.type ?? "manual";

    if (shouldBlockCloseAttempt?.(eventType)) {
      if (eventType === "cancel") {
        e?.preventDefault();
      }
      return;
    }

    // If it's a native cancel (Esc key), prevent the default behavior
    // to let our React state handle the closing (so we can check isDirty)
    if (eventType === "cancel") {
      e?.preventDefault();
    }

    if (isDirty && onDirtyCloseAttempt) {
      onDirtyCloseAttempt();
      return;
    }

    onClose();
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    // In native <dialog>, the dialog element itself is the backdrop.
    // Only close when both mousedown and click target the backdrop itself,
    // so dragging controls (like sliders) out of the dialog bounds won't dismiss it.
    const startedOnBackdrop = mouseDownOnBackdropRef.current;
    mouseDownOnBackdropRef.current = false;
    if (e.target === e.currentTarget && startedOnBackdrop) {
      handleCloseAttempt();
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDialogElement>) => {
    // Prevent dragging/swiping on the backdrop overlay from scrolling the underlying page
    if (e.target === e.currentTarget) {
      e.preventDefault();
    }
  };

  // Keep SSR output and first client render identical to avoid hydration mismatch.
  // When closed, don't mount to prevent phantom DOM elements and style overrides.
  if (!mounted || !isOpen) return null;

  const hasStructuredLayout = Boolean(
    header || footer || stickyHeader !== undefined || stickyFooter !== undefined,
  );

  const mobileFullscreenDialogClasses = mobileFullscreen
    ? "max-[599px]:w-full max-[599px]:h-full max-[599px]:max-w-none max-[599px]:max-h-none max-[599px]:m-0 max-[599px]:rounded-none"
    : "";

  const mobileFullscreenContentClasses = mobileFullscreen
    ? "max-[599px]:h-[100dvh] max-[599px]:max-h-[100dvh] max-[599px]:rounded-none max-[599px]:border-none max-[599px]:shadow-none"
    : "";

  const sizeClass = SIZE_CLASSES[size] ?? SIZE_CLASSES["3xl"];

  return createPortal(
    <dialog
      ref={dialogRef}
      tabIndex={-1}
      onCancel={handleCloseAttempt}
      onClick={handleBackdropClick}
      onTouchMove={handleTouchMove}
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget;
        e.stopPropagation();
      }}
      onMouseUp={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      className={cn(
        // m-auto centers it; adding w/max-w for mobile safety
        "m-auto p-0 rounded-none border-none select-none bg-transparent backdrop:bg-slate-900/60 backdrop:backdrop-blur-sm open:animate-in open:fade-in open:zoom-in-95 duration-200 outline-none overflow-hidden overscroll-contain max-h-[calc(100dvh-2rem)]",
        "w-[calc(100%-2rem)]",
        sizeClass,
        mobileFullscreenDialogClasses,
        className,
      )}
    >
      {hasStructuredLayout ? (
        <div
          className={cn(
            "relative flex flex-col max-h-full h-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden rounded-none",
            mobileFullscreenContentClasses,
            contentClassName,
          )}
        >
          {showCloseButton && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCloseAttempt(e);
              }}
              aria-label={closeButtonAriaLabel}
              className={cn(
                "absolute top-3.5 right-3.5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
                closeButtonClassName,
              )}
            >
              <X size={18} />
            </button>
          )}

          {header && (
            <div
              className={cn(
                "shrink-0 z-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800",
                stickyHeader !== false && "sticky top-0",
                headerClassName,
              )}
            >
              {header}
            </div>
          )}

          <div
            className={cn(
              "flex-1 overflow-y-auto overscroll-contain min-h-0",
              bodyClassName,
            )}
          >
            {children}
          </div>

          {footer && (
            <div
              className={cn(
                "shrink-0 z-10 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800",
                stickyFooter !== false && "sticky bottom-0",
                footerClassName,
              )}
            >
              {footer}
            </div>
          )}
        </div>
      ) : (
        <div
          className={cn(
            // inner container handles scrolling when content is tall
            // use dvh (dynamic viewport height) for better mobile browser support
            "relative rounded-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-y-auto overscroll-contain max-h-[calc(100dvh-2rem)]",
            mobileFullscreenContentClasses,
            contentClassName,
          )}
        >
          {showCloseButton && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleCloseAttempt(e);
              }}
              aria-label={closeButtonAriaLabel}
              className={cn(
                "absolute top-3.5 right-3.5 z-20 inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500",
                closeButtonClassName,
              )}
            >
              <X size={18} />
            </button>
          )}

          {children}
        </div>
      )}
    </dialog>,
    document.body,
  ) as unknown as React.ReactElement;
}
