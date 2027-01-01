import type { ServedFlags, ServedUpdate } from "@louver/core/evaluation";
import type { Ruleset } from "@louver/core/ruleset/ruleset";
import type { RulesetUpdate } from "@louver/core/ruleset/update";
import { applyUpdate } from "@louver/core/ruleset/update";

import { passTime } from "#test/setup/database.ts";

import { eventsOf } from "./shop.ts";

const isRulesetUpdate = (value: unknown): value is RulesetUpdate =>
  JSON.stringify(value).includes('"segments":');

const isServedUpdate = (value: unknown): value is ServedUpdate =>
  JSON.stringify(value).startsWith('{"flags":');

const follow = <State>(
  response: Response,
  first: State,
  apply: (state: State, data: string) => State
) => {
  const events = eventsOf(response);
  let state = first;

  return {
    catchUp: async () => {
      const next = events.next();

      await passTime(8);

      const event = await next;

      if (event.startsWith("data: ")) {
        state = apply(state, event.slice("data: ".length));
      }
    },
    state: () => state,
  };
};

const applyValues = (
  before: ServedFlags,
  { flags, removed = Object.keys(before.flags) }: ServedUpdate
) => ({
  flags: {
    ...Object.fromEntries(
      Object.entries(before.flags).filter(([key]) => !removed.includes(key))
    ),
    ...flags,
  },
});

/** A service that applies each update to the rules that it has. `catchUp` reads one event, or a sign of life if there is none, and needs fake time. */
export const followRules = (response: Response) =>
  follow<Ruleset>(
    response,
    { flags: {}, segments: {}, version: 0 },
    (before, data) => {
      const update: unknown = JSON.parse(data);

      return isRulesetUpdate(update) ? applyUpdate(before, update) : before;
    }
  );

/** Like `followRules`, for a page with the values of one user. */
export const followFlags = (response: Response) =>
  follow<ServedFlags>(response, { flags: {} }, (before, data) => {
    const update: unknown = JSON.parse(data);

    return isServedUpdate(update) ? applyValues(before, update) : before;
  });
