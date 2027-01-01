import type { Problem } from "#core/check/check.ts";
import { listOf } from "#core/check/list-of.ts";

import { isSaved } from "./is-saved.ts";

/** The database returned something that Louver cannot read. The flags keep their last values. */
export class DamagedFlagsError extends Error {
  override readonly name = "DamagedFlagsError";
  readonly problems: readonly Problem[];

  constructor(problems: readonly Problem[]) {
    super(`Louver cannot read the saved flags:\n${listOf(problems)}`);

    this.problems = problems;
  }
}

/**
 * Reads what an app saved.
 *
 * @param text - The saved flags as JSON.
 * @returns The flags. It throws a `DamagedFlagsError` if Louver cannot read them.
 */
export const readSaved = (text: string) => {
  const problems: Problem[] = [];
  const saved: unknown = JSON.parse(text);

  const isFine = isSaved(saved, (problem) => {
    problems.push(problem);
  });

  if (!isFine) {
    throw new DamagedFlagsError(problems);
  }

  return saved;
};
