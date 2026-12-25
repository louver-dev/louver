import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";

import { ConfigChange } from "./config-changes.ts";
import { changesIn } from "./draft.ts";
import type { Draft } from "./draft.ts";
import { editable } from "./editable-config.ts";

/** What a draft did to a rule. An unfinished rule cannot be saved. */
export type RuleMark = "changed" | "moved" | "new" | "unfinished";

/** Finds what a draft did to the rule with this id, or nothing if the rule is as it was. */
export const ruleMarks = (draft: Draft) => {
  const { changes, unfinished } = changesIn(draft);
  const { rules } = editable(draft.base.config);

  const isMoved = (id: string) =>
    Arr.some(changes, (change) =>
      ConfigChange.matchOrElse(
        change,
        { MovedRule: ({ rule }) => rule.id === id },
        () => false
      )
    );

  return (id: string) => {
    if (Arr.some(unfinished, (rule) => rule.id === id)) {
      return Option.some<RuleMark>("unfinished");
    }

    const find = (known: Draft["config"]["rules"]) =>
      Arr.findFirst(known, (rule) => rule.id === id);

    const before = find(rules);

    if (Option.isNone(before)) {
      return Option.some<RuleMark>("new");
    }

    if (!Equal.equals(before, find(draft.config.rules))) {
      return Option.some<RuleMark>("changed");
    }

    return isMoved(id) ? Option.some<RuleMark>("moved") : Option.none();
  };
};
