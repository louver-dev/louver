import type { ErrorFields } from "@louver/core/describe-error";

const messages = new WeakMap<ErrorFields, string>();

/**
 * Remembers that the message of an error is from Louver, also if the app changes it later.
 *
 * @param error - The error. Its message must not contain data of users.
 * @returns The same error.
 */
export const markOwn = <Failure extends Error>(error: Failure) => {
  messages.set(error, error.message);

  return error;
};

/**
 * Makes an error with a message from Louver.
 *
 * @param message - The message. It must not contain data of users.
 * @param options - The cause, for example an error from the code of the app.
 * @returns An error that `ownMessageOf` knows.
 */
export const ownError = (message: string, options?: Readonly<ErrorOptions>) =>
  markOwn(new Error(message, options));

/**
 * Finds the message that Louver gave to an error.
 *
 * @param error - What a function of the app or of Louver threw.
 * @returns The message, or nothing if the error is not from Louver.
 */
export const ownMessageOf = (error: ErrorFields) => messages.get(error);
