import { isList } from "#core/check/plain.ts";
import { isNumber, isText } from "#core/scalar.ts";

import { placesIn } from "./places-in.ts";

const mostParts = 6;
const identifier = /^(?=.{1,60}$)(?:@?[\w-]+\/)*\w+$/u;

/** What Louver reads of an error. Anybody can throw anything, so each field can be anything. */
export interface ErrorFields {
  readonly cause?: unknown;
  readonly code?: unknown;
  readonly defect?: unknown;
  readonly error?: unknown;
  readonly errors?: unknown;
  readonly message?: unknown;
  readonly name?: unknown;
  readonly reasons?: unknown;
  readonly stack?: unknown;
}

interface EffectCause {
  readonly reasons: readonly unknown[];
}

const hasFields = (value: unknown): value is ErrorFields =>
  typeof value === "object" && value !== null;

const isEffectCause = (value: unknown): value is EffectCause =>
  hasFields(value) && "~effect/Cause" in value && isList(value.reasons);

const isIdentifier = (
  value: ErrorFields["code" | "name"]
): value is number | string =>
  isNumber(value) || (isText(value) && identifier.test(value));

const fewOf = (values: ErrorFields["errors"]) =>
  isList(values) ? values.slice(0, mostParts) : [];

const causesOf = ({ cause, errors }: ErrorFields) => {
  const wrapped = [cause, ...fewOf(errors)].flatMap((value) =>
    isEffectCause(value)
      ? fewOf(value.reasons).map((reason) =>
          hasFields(reason) ? (reason.error ?? reason.defect) : reason
        )
      : [value]
  );

  return wrapped.flatMap((value) => {
    if (value === undefined || value === null) {
      return [];
    }

    return hasFields(value) ? [value] : [{}];
  });
};

const withCauses = (error: ErrorFields) => {
  const parts = [error];

  for (const part of parts) {
    if (parts.length >= mostParts) {
      break;
    }

    parts.push(...causesOf(part).slice(0, mostParts - parts.length));
  }

  return parts;
};

const nameOf = (error: ErrorFields) => {
  const { name } = error;

  if (name === "Error" && error instanceof Error) {
    const ofClass = error.constructor.name;

    return isIdentifier(ofClass) ? ofClass : name;
  }

  if (isIdentifier(name)) {
    return name;
  }

  return isText(name)
    ? "an error with an unusual name"
    : "something that is not an error";
};

const withoutMessage = (error: ErrorFields) => {
  const { code, message, stack } = error;
  const suffix = isIdentifier(code) ? ` with the code ${code}` : "";

  const places =
    isText(message) && isText(stack) ? placesIn(stack, message) : [];

  return [`${nameOf(error)}${suffix}`, ...places].join("\n");
};

/**
 * Describes an error for a log that must not contain data of users. The message and the fields of an error from the code of an app, or from its database, can contain them.
 *
 * @param error - The error. Its causes are described too.
 * @param ownMessageOf - Returns the message of an error that Louver made. Only these messages are in the text.
 * @param advice - How the developer can see the whole error.
 * @returns The text. An error that is not from Louver has its name, its code and the places in the code.
 */
export const describeError = (
  error: ErrorFields,
  ownMessageOf: (error: ErrorFields) => string | undefined,
  advice: string
) => {
  try {
    const parts = withCauses(error);

    const texts = parts.map(
      (part) => ownMessageOf(part) ?? withoutMessage(part)
    );

    const hint = parts.every((part) => ownMessageOf(part) !== undefined)
      ? []
      : [
          `The message is missing here, because it can contain data of users. ${advice}`,
        ];

    return [texts.join("\nCaused by "), ...hint].join("\n");
  } catch {
    return `An error that Louver cannot read. ${advice}`;
  }
};
