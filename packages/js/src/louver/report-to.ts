import { describeError } from "@louver/core/describe-error";

import { warnAbout } from "#js/store.ts";

import { ownError, ownMessageOf } from "./own-error.ts";

/** What an app does with an error. */
export type OnError =
  | ((error: Error) => Promise<void>)
  | ((error: Error) => void);

const warnWithoutData = (place: string, advice: string) => (error: Error) => {
  warnAbout(place)(describeError(error, ownMessageOf, advice));
};

/**
 * Gives errors to the app.
 *
 * @param place - Where the flags come from.
 * @param onError - The function of the app. Without it, or if it fails, errors become warnings in the console. These do not have the message of an error from the code of the app, because it can contain data of users.
 * @returns The function that reports an error. It never fails.
 */
export const reportTo =
  (
    place: string,
    onError: OnError = warnWithoutData(
      place,
      "To see the whole error, pass `onError`, and log it there."
    )
  ) =>
  async (failure: Error) => {
    try {
      await onError(failure);
    } catch (error) {
      warnWithoutData(
        place,
        "To see the whole error, catch it in your `onError`."
      )(ownError("`onError` failed", { cause: error }));
    }
  };
