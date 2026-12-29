export const BOARDING_READY_MESSAGE_TYPE = "atpassport:boarding-ready";
export const BOARDING_TICKET_MESSAGE_TYPE = "atpassport:boarding-ticket";
export const DEFAULT_LAUNCHER_TIMEOUT_MS = 15_000;

export type BoardingLaunchOutcome =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "invalid_url"
        | "popup_blocked"
        | "create_failed"
        | "timeout"
        | "window_closed";
      errorCode?: string;
    };

export interface PostMessageBoardingOptions {
  domain: string;
  did: string;
  boardingUrl: string;
  fetchImpl?: typeof globalThis.fetch;
  openWindow?: (url: string, target: string) => Window | null;
  timeoutMs?: number;
  pollIntervalMs?: number;
}

/**
 * Builds the RP boarding launch URL while preserving any existing query parameters.
 */
export function buildBoardingLaunchUrl(boardingUrl: string): URL {
  const url = new URL(boardingUrl);
  url.searchParams.set("atpboarding", "1");
  return url;
}

/**
 * Launches a cross-origin `postMessage` Boarding Gate flow without async races:
 * 1. Registers the `message` listener BEFORE opening the popup.
 * 2. Calls `window.open` synchronously (required by Safari / iOS popup blockers).
 * 3. Fetches a one-time ticket from `/api/boarding/create` concurrently.
 * 4. Sends the ticket ONLY after both `ready` (verified source + origin) and
 *    ticket creation have completed, and always cleans up listeners/timers.
 */
export function launchPostMessageBoarding(
  options: PostMessageBoardingOptions,
): Promise<BoardingLaunchOutcome> {
  let launchUrl: URL;
  try {
    launchUrl = buildBoardingLaunchUrl(options.boardingUrl);
  } catch {
    return Promise.resolve({ ok: false, reason: "invalid_url" });
  }

  const targetOrigin = launchUrl.origin;
  const doFetch = options.fetchImpl ?? globalThis.fetch;
  const doOpen = options.openWindow ?? ((url: string, target: string) => window.open(url, target));
  const timeoutMs = options.timeoutMs ?? DEFAULT_LAUNCHER_TIMEOUT_MS;
  const pollIntervalMs = options.pollIntervalMs ?? 250;

  return new Promise<BoardingLaunchOutcome>((resolve) => {
    let settled = false;
    let rpWin: Window | null = null;
    let pendingReadyNonce: string | null = null;
    let ticket: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closePoll: ReturnType<typeof setInterval> | undefined;

    const cleanup = () => {
      window.removeEventListener("message", onMessage);
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (closePoll !== undefined) {
        clearInterval(closePoll);
        closePoll = undefined;
      }
    };

    const finish = (outcome: BoardingLaunchOutcome) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(outcome);
    };

    const tryDeliver = () => {
      if (settled || !rpWin || !pendingReadyNonce || !ticket) return;
      if (rpWin.closed) {
        finish({ ok: false, reason: "window_closed" });
        return;
      }
      try {
        rpWin.postMessage(
          {
            type: BOARDING_TICKET_MESSAGE_TYPE,
            ticket,
            nonce: pendingReadyNonce,
          },
          targetOrigin,
        );
        finish({ ok: true });
      } catch {
        finish({ ok: false, reason: "window_closed" });
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (settled || !rpWin) return;
      if (event.source !== rpWin || event.origin !== targetOrigin) return;
      const data: unknown = event.data;
      if (
        typeof data !== "object" ||
        data === null ||
        !("type" in data) ||
        data.type !== BOARDING_READY_MESSAGE_TYPE ||
        !("nonce" in data) ||
        typeof data.nonce !== "string" ||
        data.nonce.trim() === ""
      ) {
        return;
      }
      pendingReadyNonce = data.nonce;
      tryDeliver();
    };

    // Register listener BEFORE calling window.open so early ready events are never lost.
    window.addEventListener("message", onMessage);

    // Open synchronously in the user-gesture call stack for Safari / iOS compatibility.
    try {
      rpWin = doOpen(launchUrl.toString(), "_blank");
    } catch {
      rpWin = null;
    }

    if (!rpWin) {
      finish({ ok: false, reason: "popup_blocked" });
      return;
    }

    timer = setTimeout(() => {
      finish({ ok: false, reason: "timeout" });
    }, timeoutMs);

    closePoll = setInterval(() => {
      if (rpWin?.closed) {
        finish({ ok: false, reason: "window_closed" });
      }
    }, pollIntervalMs);

    void (async () => {
      try {
        const res = await doFetch("/api/boarding/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ domain: options.domain, did: options.did }),
        });

        let payload: { ticket?: unknown; error?: unknown } | null = null;
        try {
          payload = (await res.json()) as { ticket?: unknown; error?: unknown };
        } catch {
          payload = null;
        }

        if (!res.ok || !payload || typeof payload.ticket !== "string" || !payload.ticket.trim()) {
          const errorCode = payload && typeof payload.error === "string" ? payload.error : undefined;
          if (!rpWin.closed) {
            try {
              rpWin.close();
            } catch {
              // ignore cross-origin close restrictions
            }
          }
          finish({ ok: false, reason: "create_failed", errorCode });
          return;
        }

        ticket = payload.ticket;
        tryDeliver();
      } catch {
        finish({ ok: false, reason: "create_failed" });
      }
    })();
  });
}

/**
 * Submits a same-origin hidden POST form to `/api/boarding/post` so the ticket
 * is never placed in any URL.
 */
export function submitPostBoardingForm(params: { domain: string; did: string; target?: string }): void {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/api/boarding/post";
  form.target = params.target ?? "_blank";
  form.style.display = "none";

  const domainInput = document.createElement("input");
  domainInput.type = "hidden";
  domainInput.name = "domain";
  domainInput.value = params.domain;
  form.appendChild(domainInput);

  const didInput = document.createElement("input");
  didInput.type = "hidden";
  didInput.name = "did";
  didInput.value = params.did;
  form.appendChild(didInput);

  document.body.appendChild(form);
  form.submit();
  form.remove();
}
