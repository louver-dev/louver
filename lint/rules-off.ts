import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Console from "effect/Console";
import * as Effect from "effect/Effect";
import * as Runtime from "effect/Runtime";
import * as Schema from "effect/Schema";
import { createFilter } from "vite-plus";

import { ruleOptions, settings } from "./expected.ts";
import { reasons } from "./reasons.ts";
import { fallowOff } from "./rules-off/fallow.ts";
import { oxlintOff } from "./rules-off/oxlint.ts";
import { semguardOff } from "./rules-off/semguard.ts";
import { readTasks } from "./rules-off/tasks.ts";
import type { Reason } from "./zones.ts";
import { samples } from "./zones.ts";

interface OffRule {
  readonly name: string;
  readonly reason?: string | undefined;
  readonly tool: keyof typeof reasons | "expected";
  readonly zone: string;
}

class RulesWithoutReason extends Schema.TaggedError<
  RulesWithoutReason,
  { readonly brand: unique symbol }
>()("RulesWithoutReason", { count: Schema.Int }) {
  override readonly [Runtime.errorReported] = false;
}

const repository = "repository";
const noReason = "no reason recorded";

const recorded = Object.entries(reasons).flatMap(([tool, entries]) =>
  entries.map(({ reason, rules, zones }: Reason) => ({
    reason,
    tool,
    covers: createFilter(rules, null, { resolve: false }),
    zones: new Set<string>(zones ?? [...Object.keys(samples), repository]),
  }))
);

const reasonFor = (rule: OffRule) =>
  recorded.find(
    ({ covers, tool, zones }) =>
      tool === rule.tool && zones.has(rule.zone) && covers(rule.name)
  )?.reason ??
  rule.reason ??
  noReason;

const differences = (found: Readonly<Record<string, readonly string[]>>) =>
  Object.entries(settings).flatMap(([setting, values]) =>
    [...new Set(values).symmetricDifference(new Set(found[setting]))].map(
      (value) => `${setting}: ${value}`
    )
  );

const ofRepository = (tool: OffRule["tool"], names: Iterable<string>) =>
  Iterator.from(names).map((name) => ({ name, tool, zone: repository }));

const listRulesOff = Effect.gen(function* () {
  const tasks = yield* readTasks;

  const [oxlint, fallow, semguard] = yield* Effect.all(
    [oxlintOff(samples, ruleOptions), fallowOff(tasks.commands), semguardOff],
    { concurrency: "unbounded" }
  );

  const off: OffRule[] = [
    ...oxlint.off.map((rule) => ({ ...rule, tool: "oxlint" as const })),
    ...ofRepository("fallow", fallow),
    ...ofRepository("semguard", semguard.off),
    ...ofRepository("tasks", tasks.notInReady),
    ...ofRepository(
      "expected",
      differences({
        ...oxlint.settings,
        packs: semguard.packs,
        ready: tasks.commands,
      })
    ),
  ];

  const missing = off.filter((rule) => reasonFor(rule) === noReason);
  const explained = off.filter((rule) => reasonFor(rule) !== noReason);

  const byRule = Map.groupBy([...explained, ...missing], (rule) =>
    [rule.tool, rule.name, reasonFor(rule)].join("\n")
  );

  const byReason = Map.groupBy(byRule, ([key, found]) => {
    const [tool, , reason] = key.split("\n");
    const zones = found.map(({ zone }) => zone);

    return `${tool} [${zones.length === Object.keys(samples).length ? "every zone" : zones.join(", ")}] ${reason}`;
  });

  yield* Effect.forEach(
    byReason,
    ([title, rules]) =>
      Console.log(
        `${title}\n  ${rules.map(([, [rule]]) => rule?.name).join(", ")}\n`
      ),
    { concurrency: 1, discard: true }
  );

  return yield* missing.length === 0
    ? Effect.void
    : new RulesWithoutReason({ count: missing.length });
});

NodeRuntime.runMain(listRulesOff.pipe(Effect.provide(NodeServices.layer)));
