import type { Check } from "#core/check/check.ts";
import { refuse } from "#core/check/check.ts";
import { byKey, isFilledText, list, object } from "#core/check/structures.ts";
import { isNatural, oneOf, text } from "#core/check/values.ts";
import { flagFields, segmentFields } from "#core/ruleset/fields.ts";

import type {
  SavedFlag,
  SavedFlags,
  SavedSdkKey,
  SavedSegment,
} from "./flags.ts";

const isAnyText = text("a text", () => true);

const isTag = text(
  "a text without spaces at the start or the end",
  (value) => value !== "" && value.trim() === value
);

const isSha256 = text("a SHA-256 hash", (value) =>
  /^[\da-f]{64}$/u.test(value)
);

const isDate = text("a date in the form of `toISOString()`", (value) => {
  const time = Date.parse(value);

  return !Number.isNaN(time) && new Date(time).toISOString() === value;
});

const isSavedFlag = object<SavedFlag>({
  ...flagFields,
  description: isAnyText,
  maintainer: isAnyText,
  name: isFilledText,
  tags: list(isTag),
});

const isSavedSegment = object<SavedSegment>({
  ...segmentFields,
  description: isAnyText,
  name: isFilledText,
});

const shownCharacters = 4;

const isSavedSdkKey = object<SavedSdkKey>({
  createdAt: isDate,
  hash: isSha256,
  kind: oneOf("client", "server"),
  lastCharacters: text(
    `a text of ${shownCharacters} characters`,
    (value) => value.length === shownCharacters
  ),
  name: isFilledText,
});

const isFormat1: Check<1> = (value, place): value is 1 =>
  value === 1 || refuse(place, "is not 1");

/** Checks each part alone. `findBrokenRules` checks what one part says about another one. */
export const hasSavedFields = object<SavedFlags>({
  format: isFormat1,
  flags: byKey(isSavedFlag),
  sdkKeys: byKey(isSavedSdkKey),
  segments: byKey(isSavedSegment),
  version: isNatural,
});
