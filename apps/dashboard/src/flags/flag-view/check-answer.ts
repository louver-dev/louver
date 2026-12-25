import type { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import type { EvaluationContext } from "@louver/core/ruleset/context";
import type { FlagConfig } from "@louver/core/ruleset/flag";
import { ShareSign } from "@louver/ui/share-bar";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Match from "effect/Match";
import * as Option from "effect/Option";
import * as Rec from "effect/Record";
import type * as Html from "effect/ui/html/Html";

import { isOnAndOff, tonedVariants } from "../../domain/variants.ts";
import type { WithVariants } from "../../domain/variants.ts";
import { editable } from "../../flag-config/editable/config.ts";
import {
  everybodyRow,
  hasOnlyFallthrough,
  ruleRow,
  targetRows,
} from "../../flag-config/rows.ts";
import type { Translator } from "../../i18n.ts";
import { conditionsText } from "../condition-words.ts";
import { valueText, variantName } from "../variant-words.ts";

const namedValues = 4;

/** What somebody asked, and the answer to it. */
export interface Answered {
  /** The saved configuration, which gave the answer. */
  readonly config: FlagConfig;
  readonly context: EvaluationContext;
  readonly served: typeof ServedVariantSchema.Type;
}

const keyIn = (context: EvaluationContext, kind: string) =>
  Rec.get(context, kind).pipe(
    Option.map(({ key }) => key),
    Option.getOrElse(() => "")
  );

const whoAsks = (context: EvaluationContext) =>
  Fn.pipe(
    ["user", ...Rec.keys(context)],
    Arr.map((kind) => keyIn(context, kind)),
    Arr.findFirst((key) => key !== ""),
    Option.getOrElse(() => "")
  );

/** The row in the list of rules that decided about an answer. When the flag is off, no row did. */
export const decidingRow = ({
  config: { targets },
  context,
  served: { reason },
}: Answered) =>
  Match.value(reason).pipe(
    Match.discriminators("type")({
      off: () => Option.none<string>(),
      rule: ({ rule }) => Option.some(ruleRow(rule)),
      target: ({ kind }) =>
        Fn.pipe(
          Arr.zip(targets, targetRows(targets)),
          Arr.findFirst(
            ([target]) =>
              target.kind === kind &&
              Arr.contains(target.keys, keyIn(context, kind))
          ),
          Option.map(([, row]) => row)
        ),
    }),
    Match.orElse(() => Option.some(everybodyRow))
  );

const passedOver = ({
  config: { rules },
  context,
  served: { reason },
}: Answered) => {
  if (reason.type === "off" || reason.type === "target") {
    return [];
  }

  const tried =
    reason.type === "rule"
      ? Arr.takeWhile(rules, ({ id }) => id !== reason.rule)
      : rules;

  return Arr.flatMap(tried, ({ serve }, index) =>
    serve.type === "rollout" && !Rec.has(context, serve.kind)
      ? [{ kind: serve.kind, place: index + 1 }]
      : []
  );
};

export interface CheckAnswerOptions extends Answered {
  readonly flag: WithVariants;
  readonly hasDraft: boolean;
  readonly i18n: Translator;
  readonly segmentName: (key: string) => string;
}

const Reason = <M>(html: Html.H<M>, options: CheckAnswerOptions) => {
  const { config, context, i18n, segmentName, served } = options;
  const isolate = (text: string) => html.bdi.children(text);

  const ruleReason = (id: string) =>
    Option.match(
      Arr.findFirstWithIndex(editable(config).rules, (rule) => rule.id === id),
      {
        onNone: () => [],
        onSome: ([{ conditions }, index]) => {
          const place = `${index + 1}`;

          return Arr.isReadonlyArrayEmpty(conditions)
            ? [i18n.text("check.reason.ruleForAll", { place })]
            : i18n.rich(
                "check.reason.rule",
                { conditions: isolate },
                {
                  conditions: conditionsText(conditions, {
                    i18n,
                    segmentName,
                    limit: namedValues,
                  }),
                  place,
                }
              );
        },
      }
    );

  const fallthroughReason = () => {
    if (!hasOnlyFallthrough(config)) {
      return Arr.isReadonlyArrayEmpty(passedOver(options))
        ? "fallthrough"
        : "undecided";
    }

    return config.fallthrough.type === "variant" ? "plain" : "plainDivided";
  };

  return Match.value(served.reason).pipe(
    Match.discriminatorsExhaustive("type")({
      fallthrough: () => [i18n.text(`check.reason.${fallthroughReason()}`)],
      missingContext: ({ kind }) => [
        i18n.text("check.reason.missingKind", { kind }),
      ],
      off: () => [i18n.text("check.reason.off")],
      rule: ({ rule }) => ruleReason(rule),
      target: ({ kind }) =>
        i18n.rich(
          "check.reason.target",
          { key: isolate },
          { key: keyIn(context, kind) }
        ),
    })
  );
};

const isDivided = ({ reason }: typeof ServedVariantSchema.Type) =>
  (reason.type === "rule" || reason.type === "fallthrough") && reason.rollout;

/** What somebody gets from the saved configuration, and why. */
export const CheckAnswer = <M>(
  html: Html.H<M>,
  options: CheckAnswerOptions
) => {
  const { config, context, flag, hasDraft, i18n, served } = options;

  const signs = Arr.flatMap(
    tonedVariants(flag, config.offVariant),
    ({ tone, variant }) =>
      variant === served.variant ? [ShareSign(html, tone)] : []
  );

  return html.div
    .class("mt-4 rounded-md border border-line bg-panel px-3 py-2.5")
    .children(
      html.p
        .class("flex flex-wrap items-center gap-x-1.5 wrap-anywhere")
        .children(
          html.span
            .class("min-w-0")
            .children(
              i18n.rich(
                "check.gets",
                { key: (text) => html.bdi.class("font-bold").children(text) },
                { key: whoAsks(context) }
              )
            ),
          html.span
            .class("inline-flex min-w-0 items-center gap-1.5 font-bold")
            .children(
              signs,
              html.bdi
                .class("min-w-0")
                .children(variantName(i18n, flag, served.variant))
            )
        ),
      !isOnAndOff(flag) &&
        html.code
          .attr("translate", "no")
          .class(
            "mt-1.5 block max-h-40 overflow-auto font-mono text-sm whitespace-pre-wrap wrap-anywhere"
          )
          .children(valueText(served.value)),
      html.p
        .class("mt-1.5 text-pretty text-soft wrap-anywhere")
        .children(Reason(html, options)),
      Arr.map(passedOver(options), ({ kind, place }) =>
        html.p
          .key(`passed over ${place}`)
          .class("mt-1 text-pretty text-soft wrap-anywhere")
          .children(
            i18n.text("check.reason.passedOver", { kind, place: `${place}` })
          )
      ),
      isDivided(served) &&
        html.p
          .class("mt-1 text-pretty text-soft")
          .children(i18n.text("check.reason.place")),
      hasDraft &&
        html.p
          .class("mt-1.5 text-pretty text-amber")
          .children(i18n.text("check.savedOnly"))
    );
};
