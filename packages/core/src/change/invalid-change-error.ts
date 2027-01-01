import type { Problem } from "#core/check/check.ts";
import { listOf } from "#core/check/list-of.ts";

/** The change does not fit, for example because a rule uses a segment that does not exist. Louver saved nothing. */
export class InvalidChangeError extends Error {
  override readonly name = "InvalidChangeError";
  /** What is wrong, and where. It contains no keys of users and no values of their attributes. */
  readonly problems: readonly Problem[];

  constructor(problems: readonly Problem[]) {
    super(`Louver cannot save this change:\n${listOf(problems)}`);

    this.problems = problems;
  }
}
