import * as Effect from "effect/Effect";
import * as Record from "effect/Record";

import { changeScenarios } from "#test/scenarios/changes.ts";
import { constraintScenarios } from "#test/scenarios/constraints.ts";
import { transactionScenarios } from "#test/scenarios/transactions.ts";
import { valueScenarios } from "#test/scenarios/values.ts";

export const scenarios = Record.map(
  {
    ...transactionScenarios,
    ...changeScenarios,
    ...valueScenarios,
    ...constraintScenarios,
  },
  Effect.fnUntraced(function* (scenario) {
    yield* scenario;
  }, Effect.orDie)
);
