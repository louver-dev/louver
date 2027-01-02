import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { WhenChanged } from "#dashboard/components/page-state/when-changed.ts";
import { checkFields } from "#dashboard/flag-config/check-fields.ts";
import { Drafts, hasDraft } from "#dashboard/flag-config/drafts/drafts.ts";
import { QuestionSchema } from "#dashboard/flags/queries/evaluate-flag.ts";
import { usedSegmentConfigs } from "#dashboard/flags/queries/used-segments.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { ConfigParts, ConfigPropsSchema } from "./config-parts.ts";
import { FlagFacts } from "./flag-facts.ts";
import { partOf } from "./flag-part.ts";
import { PersonCheck } from "./person-check.ts";

const Message = UiSchema.TaggedEnum({
  AskedQuestion: { context: EvaluationContextSchema },
  ChangedCheck: {},
  FoundDecidingRow: { row: Schema.Option(Schema.String) },
  PressedRetry: {},
});

/** What a flag serves in an environment, with the check for one person beside it, which lights up the rule that decided. The browser history gets nothing of it, because the question has the key of a user. */
export const ConfigView = Html.component({
  message: Message,
  model: Schema.Struct({
    attempts: Schema.Natural,
    decidingRow: Schema.Option(Schema.String),
    question: Schema.Option(QuestionSchema),
    retries: Schema.Natural,
  }),
  name: "ConfigView",
  props: Schema.Struct({
    ...ConfigPropsSchema.fields,
    /** The people that the flag mentions. */
    people: MentionedPeopleSchema,
  }),
  queries: { segmentConfigs: usedSegmentConfigs },
  reads: { drafts: Drafts, i18n: Texts },
  restore: false,
}).make({
  init: () => ({
    attempts: 0,
    decidingRow: Option.none(),
    question: Option.none(),
    retries: 0,
  }),
  update: {
    AskedQuestion: (state, { context }) => {
      const attempt = state.model.attempts + 1;

      return state.evolve({
        attempts: attempt,
        question: Option.some({ attempt, context }),
      });
    },
    ChangedCheck: (state) =>
      state.evolve({ decidingRow: Option.none(), question: Option.none() }),
    FoundDecidingRow: (state, { row }) => state.evolve({ decidingRow: row }),
    PressedRetry: (state) =>
      state.evolve({
        decidingRow: Option.none(),
        question: Option.none(),
        retries: Num.increment,
      }),
  },
  view: (html, { decidingRow, question, retries }) => {
    const { people, ...parts } = html.props;
    const { current, flag, place, route, segments, segmentsFailed } = parts;
    const { drafts, i18n } = html.reads;

    return ConfigParts(html, {
      props: {
        ...parts,
        decidingRow,
        used: checkFields(
          current.config,
          AsyncResult.value(html.queries.segmentConfigs).pipe(
            Option.getOrElse(() => []),
            Arr.map((segment) => segment.current.config)
          )
        ),
      },
      slots: {
        aside: html.div.class("grid gap-6").children(
          WhenChanged(html, {
            onEmit: { ChangedValue: () => Message.ChangedCheck() },
            props: { value: place.environmentId },
          }),
          html.div
            .class(partOf(route.search) !== "rules" && "max-wide:hidden")
            .children(
              guardedSection(
                html,
                PersonCheck(html, {
                  onEmit: {
                    AskedQuestion: ({ context }) =>
                      Message.AskedQuestion({ context }),
                    ChangedField: () => Message.ChangedCheck(),
                    FoundDecidingRow: ({ row }) =>
                      Message.FoundDecidingRow({ row }),
                  },
                  props: {
                    current,
                    flag,
                    place,
                    question,
                    segments,
                    segmentsFailed,
                    hasDraft: hasDraft(drafts, place),
                  },
                }),
                { attempt: retries, onRetry: Message.PressedRetry() }
              )
            ),
          FlagFacts(html, { flag, i18n, personOf: nameOf(people, i18n) })
        ),
      },
    });
  },
});
