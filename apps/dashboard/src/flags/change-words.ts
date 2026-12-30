import type { WithVariants } from "@louver/contracts/flag/variants";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Order from "effect/Order";

import { ConfigChange } from "#dashboard/flag-config/config-changes.ts";
import { wordsOf } from "#dashboard/flag-config/drafts/owner.ts";
import type { Owner } from "#dashboard/flag-config/drafts/owner.ts";
import { editCondition } from "#dashboard/flag-config/editable/condition.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";
import { namedValues, shorten } from "#dashboard/texts/short-list.ts";

import { conditionsText } from "./condition-words.ts";
import { serveWords, variantName } from "./variant-words.ts";

export interface ChangeWordsOptions {
  readonly flag: Pick<Owner, "words"> & WithVariants;
  readonly i18n: Translator;
  readonly segmentName: (key: string) => string;
}

type Rule = Pick<FlagConfig["rules"][number], "conditions" | "serve">;

type Targets = Extract<
  typeof ConfigChange.Type,
  { readonly _tag: "ChangedTargets" }
>;

const conditionsOf = (
  conditions: Rule["conditions"],
  options: ChangeWordsOptions
) =>
  Arr.isReadonlyArrayEmpty(conditions)
    ? options.i18n.text("rules.everyone")
    : conditionsText(
        Arr.map(conditions, (condition) => editCondition(condition)),
        options
      );

const ruleText = ({ conditions, serve }: Rule, options: ChangeWordsOptions) => {
  const { flag, i18n } = options;
  const served = serveWords(i18n, { flag, serve });

  return Arr.isReadonlyArrayEmpty(conditions)
    ? i18n.text("rule.everyone", { serve: served })
    : i18n.text("rule.sentence", {
        conditions: conditionsOf(conditions, options),
        serve: served,
      });
};

const withoutNote = { note: Option.none<string>() };

const fromTo = (title: string, before: string, after: string) => ({
  ...withoutNote,
  title,
  after: Option.some(after),
  before: Option.some(before),
});

const added = (title: string, after: string) => ({
  ...withoutNote,
  title,
  after: Option.some(after),
  before: Option.none<string>(),
});

const removed = (title: string, before: string) => ({
  ...withoutNote,
  title,
  after: Option.none<string>(),
  before: Option.some(before),
});

const servesText = (
  title: string,
  { after, before }: Record<"after" | "before", Rule["serve"]>,
  { flag, i18n }: ChangeWordsOptions
) => {
  const showsKind =
    before.type === "rollout" &&
    after.type === "rollout" &&
    before.kind !== after.kind;

  return fromTo(
    title,
    serveWords(i18n, { flag, showsKind, serve: before }),
    serveWords(i18n, { flag, showsKind, serve: after })
  );
};

const targetText = (
  { keys, kind, variant }: FlagConfig["targets"][number],
  { flag, i18n }: ChangeWordsOptions
) => {
  const names = i18n.list(shorten(keys, { i18n, limit: namedValues }));

  return i18n.text("rule.target", {
    keys: kind === "user" ? names : `${kind} ${names}`,
    variant: variantName(i18n, flag, variant),
  });
};

const listText = (
  targets: FlagConfig["targets"],
  options: ChangeWordsOptions
) =>
  Arr.join(
    Arr.map(targets, (target) => targetText(target, options)),
    ", "
  );

const targetsText = (
  { after, before, firstKinds, keys, kind }: Targets,
  options: ChangeWordsOptions
) => {
  const { flag, i18n } = options;
  const words = wordsOf(i18n, flag);

  const servedTo = (variant: string) =>
    targetText({ keys, kind, variant }, options);

  const texts = {
    after: Option.map(after, servedTo),
    before: Option.map(before, servedTo),
    note: Option.map(
      Option.liftPredicate(
        flag.words === undefined ? firstKinds : [],
        Arr.isReadonlyArrayNonEmpty
      ),
      (kinds) => i18n.text("change.firstKinds", { kinds: i18n.either(kinds) })
    ),
  };

  if (Option.isNone(before)) {
    return { ...texts, title: words.added };
  }

  return {
    ...texts,
    title: Option.isNone(after) ? words.removed : words.changed,
  };
};

/**
 * A change to a configuration in words: what changed, and how it was before and is after it. What
 * is new has no `before`, and what is gone has no `after`. A `note` says for whom that is different.
 */
export const changeWords = (
  change: typeof ConfigChange.Type,
  options: ChangeWordsOptions
) => {
  const { flag, i18n } = options;

  return ConfigChange.match(change, {
    AddedRule: ({ place, rule }) =>
      added(
        i18n.text("change.addedRule", { place: `${place}` }),
        ruleText(rule, options)
      ),
    ChangedConditions: ({ after, before, place }) =>
      fromTo(
        i18n.text("change.changedConditions", { place: `${place}` }),
        conditionsOf(before, options),
        conditionsOf(after, options)
      ),
    ChangedFallthrough: ({ isAlone, ...serves }) =>
      servesText(
        i18n.text(isAlone ? "rules.everyone" : "rules.everyoneElse"),
        serves,
        options
      ),
    ChangedOffVariant: ({ after, before }) =>
      fromTo(
        i18n.text("change.offVariant"),
        variantName(i18n, flag, before),
        variantName(i18n, flag, after)
      ),
    ChangedServe: ({ place, ...serves }) =>
      servesText(
        i18n.text("change.changedServe", { place: `${place}` }),
        serves,
        options
      ),
    ChangedTargets: (targets) => targetsText(targets, options),
    MovedRule: ({ after, before, rule }) =>
      added(
        i18n.text("change.movedRule", {
          after: `${after}`,
          before: `${before}`,
        }),
        ruleText(rule, options)
      ),
    RemovedRule: ({ place, rule }) =>
      removed(
        i18n.text("change.removedRule", { place: `${place}` }),
        ruleText(rule, options)
      ),
    ReorderedRules: ({ places }) =>
      fromTo(
        i18n.text("change.reorderedRules"),
        Arr.join(Arr.map(Arr.sort(places, Order.Number), String), ", "),
        Arr.join(Arr.map(places, String), ", ")
      ),
    ReorderedTargets: ({ after, before }) =>
      fromTo(
        i18n.text("change.reorderedTargets"),
        listText(before, options),
        listText(after, options)
      ),
    Switched: ({ isOn }) => ({
      ...withoutNote,
      after: Option.none<string>(),
      before: Option.none<string>(),
      title: i18n.text(isOn ? "change.switchedOn" : "change.switchedOff"),
    }),
  });
};
