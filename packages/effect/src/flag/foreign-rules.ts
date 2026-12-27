import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

/** The flag has rules or exceptions that `turnOn` did not set, so somebody else did. */
export class RulesWouldBeLost extends Schema.TaggedError<
  RulesWouldBeLost,
  { readonly brand: unique symbol }
>()("RulesWouldBeLost", { key: Schema.String }) {
  /**
   * Explains the error.
   *
   * @returns The text that appears in the log.
   */
  override get message() {
    return `Somebody set rules or exceptions for the flag ${this.key}, and turnOn would delete them. Change the flag where they set them, or pass \`replace: true\``;
  }
}

/**
 * Fails if the configuration holds something that `turnOn` cannot have written.
 *
 * @param key - The key of the flag.
 * @param config - The stored configuration of the flag.
 * @param on - The id of the variant `true`.
 * @returns An effect that finishes if `turnOn` can replace the configuration.
 */
export const requireNoForeignRules = (
  key: string,
  { fallthrough, rules, targets }: FlagConfig,
  on: string
) => {
  const isFromTurnOn =
    rules.length === 0 &&
    Arr.every(
      targets,
      ({ kind, variant }) => kind === "user" && variant === on
    ) &&
    (fallthrough.type === "variant" || fallthrough.kind === "user");

  return isFromTurnOn ? Effect.void : new RulesWouldBeLost({ key });
};
