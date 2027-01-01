import { apply } from "@louver/core/change/apply";
import { changeFlag } from "@louver/core/change/flag-steps";
import type { ServeOptions } from "@louver/core/change/serve";
import { serve } from "@louver/core/change/serve";
import type { Step } from "@louver/core/change/step";
import type { FlagDefinition } from "@louver/core/definition";
import { simpleFlags } from "@louver/core/definition";
import { evaluate } from "@louver/core/evaluate";
import type { ContextEntry } from "@louver/core/ruleset/context";
import type { SavedFlag, SavedFlags } from "@louver/core/saved";
import { nothingSaved, rulesetOf } from "@louver/core/saved";

export const checkout = simpleFlags.boolean("checkout");

export const color = simpleFlags.string("color", { default: "grey" });

export const at = new Date("2027-01-01T09:30:00.000Z");

export const editor = { id: "17", role: "editor" } as const;

const admin = { id: "1", role: "admin" } as const;

/** The flags after an admin made these changes, one after the other. */
export const savedAfter = (...steps: readonly Step[]) => {
  let saved: SavedFlags = nothingSaved;

  for (const step of steps) {
    saved = apply(saved, step, { at, person: admin })?.next ?? saved;
  }

  return saved;
};

export const serveColor = (value: string, options: ServeOptions = {}) =>
  serve(color, { options, value, salt: "color" });

export const turnOn = (options: ServeOptions = {}) =>
  serve(checkout, { options, salt: "checkout", value: true });

/** Changes parts of the checkout flag as an app does it with `changeFlag`. */
export const changeCheckout = (part: Partial<SavedFlag>) =>
  changeFlag(checkout, "salt", (flag) => ({ ...flag, ...part }));

/** What the app gets for a user. */
export const servedTo = <Value>(
  saved: SavedFlags,
  flag: FlagDefinition<Value>,
  user: ContextEntry
) => {
  const evaluation = evaluate(rulesetOf(saved), flag.key, { user });

  return evaluation.type === "served"
    ? flag.parse(evaluation.value)
    : flag.default;
};
