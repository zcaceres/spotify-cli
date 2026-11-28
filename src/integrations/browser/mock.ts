import type { OpenBrowser } from "../../auth/ports.ts";
import { err, ok, type Result } from "../../shared/types.ts";

/** In-memory mock of the OS browser launcher. */
export type BrowserMock = {
  /** Attempt to launch the browser for `url`. */
  readonly open: OpenBrowser;
  /** Make the next browser launch fail (e.g. headless Linux missing `xdg-open`). */
  readonly failNext: () => void;
  /** URLs successfully opened so far. */
  readonly openedUrls: () => readonly string[];
};

/**
 * Create an in-memory {@link BrowserMock}.
 *
 * @returns Fresh {@link BrowserMock}.
 */
export function createBrowserMock(): BrowserMock {
  let shouldFailNext = false;
  const opened: string[] = [];

  return {
    open: async (url): Promise<Result<void, string>> => {
      if (shouldFailNext) {
        shouldFailNext = false;
        return err("Failed to launch browser opener");
      }
      opened.push(url);
      return ok(undefined);
    },
    failNext: () => {
      shouldFailNext = true;
    },
    openedUrls: () => [...opened],
  };
}
