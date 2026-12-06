import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          "expired-callback"?: () => void;
          "error-callback"?: () => void;
          theme?: "light" | "dark" | "auto";
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

const SITE_KEY: string = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";
const SCRIPT_ID = "cf-turnstile-script";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** True once a site key is set. Until then the form works without the "are you a person" check. */
export const turnstileEnabled = Boolean(SITE_KEY);

/** Loads Cloudflare's script once, only on pages that show the widget. */
function loadScript() {
  if (document.getElementById(SCRIPT_ID)) return;
  const s = document.createElement("script");
  s.id = SCRIPT_ID;
  s.src = SCRIPT_SRC;
  s.async = true;
  s.defer = true;
  document.head.appendChild(s);
}

export type TurnstileHandle = { reset: () => void };

/**
 * Cloudflare Turnstile widget for the contact form. Renders nothing when no site key is set.
 * Reports a fresh token through onToken, and null when it expires or fails, so the form can
 * hold the submit button until a person check has passed.
 */
export const Turnstile = forwardRef<TurnstileHandle, { onToken: (token: string | null) => void }>(
  function Turnstile({ onToken }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const widgetIdRef = useRef<string | null>(null);
    // Keep the latest callback without re-rendering the widget when the parent re-renders.
    const onTokenRef = useRef(onToken);
    onTokenRef.current = onToken;

    useImperativeHandle(ref, () => ({
      reset() {
        if (widgetIdRef.current && window.turnstile) window.turnstile.reset(widgetIdRef.current);
        onTokenRef.current(null);
      },
    }));

    useEffect(() => {
      if (!turnstileEnabled) return;
      let cancelled = false;
      let pollId: ReturnType<typeof setInterval> | null = null;

      function render() {
        if (cancelled || !containerRef.current || !window.turnstile || widgetIdRef.current) return;
        widgetIdRef.current = window.turnstile.render(containerRef.current, {
          sitekey: SITE_KEY,
          theme: "dark",
          callback: (token) => onTokenRef.current(token),
          "expired-callback": () => onTokenRef.current(null),
          "error-callback": () => onTokenRef.current(null),
        });
      }

      loadScript();
      if (window.turnstile) {
        render();
      } else {
        pollId = setInterval(() => {
          if (window.turnstile) {
            if (pollId) clearInterval(pollId);
            render();
          }
        }, 100);
      }

      return () => {
        cancelled = true;
        if (pollId) clearInterval(pollId);
        if (widgetIdRef.current && window.turnstile) {
          window.turnstile.remove(widgetIdRef.current);
          widgetIdRef.current = null;
        }
      };
    }, []);

    if (!turnstileEnabled) return null;
    return <div ref={containerRef} data-testid="turnstile-widget" />;
  },
);
