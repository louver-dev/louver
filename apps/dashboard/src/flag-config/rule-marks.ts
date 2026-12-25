import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ConfigChange } from "./config-changes.ts";
import { changesIn } from "./draft.ts";
import type { Draft } from "./draft.ts";

/** What a draft did to a rule. An unfinished rule cannot be saved. */
export type RuleMark = "changed" | "moved" | "new" | "unfinished";

const marks = ["unfinished", "new", "changed", "moved"] as const;

const mark = (known: RuleMark, id: Option.Option<string>) => [
  { id, mark: known },
];

/** Finds what a draft did to the rule with this id, or nothing if the rule is as it was. Without an id it is about what everybody else gets, which has a mark only while it is unfinished. */
export const ruleMarks = (draft: Draft) => {
  const { changes, finished, unfinished } = changesIn(draft);

  const idAt = (place: number) =>
    Option.map(Arr.get(finished.rules, place - 1), ({ id }) => id);

  const known = [
    ...Arr.map(unfinished, ({ rule }) => ({
      id: Option.map(rule, ({ id }) => id),
      mark: "unfinished" as const,
    })),
    ...Arr.map(
      Arr.filter(
        draft.config.rules,
        ({ id }) => !Arr.some(draft.base.config.rules, (rule) => rule.id === id)
      ),
      ({ id }) => ({ id: Option.some(id), mark: "new" as const })
    ),
    ...Arr.flatMap(changes, (change) =>
      ConfigChange.matchOrElse(
        change,
        {
          ChangedConditions: ({ place }) => mark("changed", idAt(place)),
          ChangedServe: ({ place }) => mark("changed", idAt(place)),
          MovedRule: ({ rule }) => mark("moved", Option.some(rule.id)),
          ReorderedRules: ({ moved }) =>
            Arr.flatMap(moved, (id) => mark("moved", Option.some(id))),
        },
        () => []
      )
    ),
  ];

  return (id: Option.Option<string>) =>
    Arr.findFirst(marks, (possible) =>
      Arr.some(
        known,
        (found) =>
          found.mark === possible &&
          Option.getOrUndefined(found.id) === Option.getOrUndefined(id)
      )
    );
};
