import { warnAbout } from "#js/store.ts";

/** What an app does with an error. */
export type OnError =
  | ((error: Error) => Promise<void>)
  | ((error: Error) => void);

/**
 * Gives errors to the app.
 *
 * @param place - Where the flags come from.
 * @param onError - The function of the app. Without it, or if it fails, errors become warnings in the console.
 * @returns The function that reports an error. It never fails.
 */
export const reportTo =
  (place: string, onError: OnError = warnAbout(place)) =>
  async (failure: Error) => {
    try {
      await onError(failure);
    } catch (error) {
      warnAbout(place)(new Error("`onError` failed", { cause: error }));
    }
  };
