import type { FlagConfig } from "@louver/core/ruleset/flag";
import type { KeyList } from "@louver/core/ruleset/segment";
import * as Arr from "effect/Array";

import { idOfTarget } from "#dashboard/flag-config/targets/targets.ts";

/** What has a row of its own, before the one for everybody else. */
export interface ListedRows {
  readonly rules: readonly { readonly id: string }[];
  readonly targets: FlagConfig["targets"];
}

/** The name of the row for everybody that no rule fits. */
export const everybodyRow = "everybody";

/** The name of the row of a rule. */
export const ruleRow = (id: string) => `rule ${id}`;

/** The names of a row with exceptions, one for each of them. So a row keeps a name while one is left, and no other row gets it. */
export const targetNames = ({ keys, kind }: KeyList) =>
  Arr.map(keys, (key) => `target ${idOfTarget({ key, kind })}`);

/** The names of all rows in the order of the page. */
export const rowsOf = ({ rules, targets }: ListedRows) => [
  ...Arr.flatMap(targets, (target) => Arr.take(targetNames(target), 1)),
  ...Arr.map(rules, ({ id }) => ruleRow(id)),
  everybodyRow,
];

/** Whether everybody is in the last row, because there are no rules and no exceptions. */
export const hasOnlyFallthrough = ({ rules, targets }: ListedRows) =>
  Arr.isReadonlyArrayEmpty(rules) && Arr.isReadonlyArrayEmpty(targets);
