import type { Step } from "./step.ts";

/** The role of the person is too low for this change. */
export class ForbiddenError extends Error {
  override readonly name = "ForbiddenError";
  /** The lowest role that may do it. */
  readonly needs: Step["needs"];

  constructor(needs: Step["needs"]) {
    super(`This change needs the role "${needs}"`);

    this.needs = needs;
  }
}
