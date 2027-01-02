import type { Check, Problem } from "#core/check/check.ts";
import { listOf } from "#core/check/list-of.ts";
import { byKey, isFilledText, list, object } from "#core/check/structures.ts";
import { isNatural } from "#core/check/values.ts";

import { flagFields, segmentFields } from "./fields.ts";
import type { Flag } from "./flag.ts";
import type { Segment } from "./segment.ts";
import type { RulesetUpdate } from "./update.ts";

type Removed = RulesetUpdate["removed"];

const isRemoved = object<NonNullable<Removed>>({
  flags: list(isFilledText),
  segments: list(isFilledText),
});

const isUpdate = object<RulesetUpdate>({
  flags: byKey(object<Flag>(flagFields)),
  problem: (value, place): value is RulesetUpdate["problem"] =>
    value === undefined || isFilledText(value, place),
  removed: (value, place): value is Removed =>
    value === undefined || isRemoved(value, place),
  segments: byKey(object<Segment>(segmentFields)),
  version: isNatural,
} satisfies {
  readonly [Name in keyof RulesetUpdate]-?: Check<RulesetUpdate[Name]>;
});

const readRules = (text: string) => {
  const problems: Problem[] = [];
  const update: unknown = JSON.parse(text);

  const isFine = isUpdate(update, {
    at: "",
    allowsUnknownFields: true,
    report: (problem) => {
      problems.push(problem);
    },
  });

  if (!isFine) {
    throw new Error(
      `Louver cannot read the rules from the server. Check the address, and update Louver in this app:\n${listOf(problems)}`
    );
  }

  return update;
};

/**
 * Reads the rules that a server sent.
 *
 * @param text - The update as JSON.
 * @returns The update. Fields that Louver does not know stay in it and change nothing, because they come from a newer server. It throws an error if Louver cannot read a part of it, such as a condition with a new `type`, because a rule that it does not understand could give a user the wrong value.
 */
export const readUpdate = (text: string) => {
  try {
    return readRules(text);
  } catch (error) {
    throw error instanceof SyntaxError
      ? new Error(
          "Louver cannot read the rules from the server, because they are not JSON. Check the address"
        )
      : error;
  }
};
