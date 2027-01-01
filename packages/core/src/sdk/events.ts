import {
  evaluateClientSide,
  updateClientSide,
} from "#core/evaluate/evaluate.ts";
import type { ServedUpdate } from "#core/evaluate/evaluation.ts";
import type { EvaluationContext } from "#core/ruleset/context.ts";
import type { Ruleset } from "#core/ruleset/ruleset.ts";
import type { RulesetUpdate } from "#core/ruleset/update.ts";
import { updateBetween } from "#core/ruleset/update.ts";

/** What to send to an SDK when nothing happened for the time `after`, in milliseconds. Otherwise a proxy can end the connection. */
export const signOfLife = { after: 8000, event: ": keepalive\n\n" };

const eventsWith = (
  updateFor: (
    before: Ruleset | undefined,
    after: Ruleset
  ) => RulesetUpdate | ServedUpdate | undefined
) => {
  let sent: Ruleset | undefined;

  return (ruleset: Ruleset) => {
    const before = sent;

    sent = ruleset;

    const update = ruleset === before ? undefined : updateFor(before, ruleset);

    return update === undefined
      ? undefined
      : `data: ${JSON.stringify(update)}\n\n`;
  };
};

/**
 * Makes the server-sent events for a service that reads all rules.
 *
 * @returns A function for one connection. It takes the newest rules, and returns the next event, or `undefined` if nothing is different. The first event has everything, and each later one only what is different.
 */
export const eventsOfRules = () =>
  eventsWith((before, after) =>
    before === undefined ? after : updateBetween(before, after)
  );

/**
 * Like `eventsOfRules`, for a browser.
 *
 * @param context - The user of the browser. The events have only the values of this user.
 * @returns A function for one connection.
 */
export const eventsOfFlags = (context: EvaluationContext) =>
  eventsWith((before, after) =>
    before === undefined
      ? evaluateClientSide(after, context)
      : updateClientSide(before, after, context)
  );
