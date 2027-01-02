import { FlagConfigRefSchema } from "@louver/contracts/flag/config";
import * as Arr from "effect/Array";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { guardedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { checkFields } from "#dashboard/flag-config/attributes/check-fields.ts";
import { Drafts, hasDraft } from "#dashboard/flag-config/drafts/drafts.ts";
import { EditorPropsSchema } from "#dashboard/flags/editor/editor-message.ts";
import { QuestionSchema } from "#dashboard/flags/queries/evaluate-flag.ts";
import { usedSegmentConfigs } from "#dashboard/flags/queries/used-segments.ts";
import { RightsSchema } from "#dashboard/projects/can-edit.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { ConfigParts } from "./config-parts.ts";
import { FlagFacts } from "./flag-facts.ts";
import { partOf } from "./flag-part.ts";
import { FlagPropsSchema } from "./flag-props.ts";
import { PersonCheck } from "./person-check.ts";
import { VariantsTable } from "./variants-table.ts";

const Message = UiSchema.TaggedEnum({
  AskedQuestion: { context: QuestionSchema.fields.context },
  ChangedCheck: {},
  FoundDecidingRow: { row: Schema.Option(Schema.String) },
  PressedRetry: {},
});

/** What a flag serves in an environment, with the check for one person beside it, which lights up the rule that decided. */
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
    ...Struct.pick(EditorPropsSchema.fields, [
      "current",
      "isOwner",
      "segments",
    ]),
    ...Struct.omit(FlagPropsSchema.fields, ["now", "user"]),
    /** The keys in its rules that belong to no segment any more. */
    goneSegments: Schema.Array(Schema.String),
    /** Whether the project has segments, or nobody knows yet. */
    hasSegments: Schema.Boolean,
    place: FlagConfigRefSchema,
    rights: RightsSchema,
    /** Whether a segment of the saved rules is missing in `segments` because it did not load. */
    segmentsFailed: Schema.Boolean,
  }),
  queries: { segmentConfigs: usedSegmentConfigs },
  reads: { drafts: Drafts, i18n: Texts },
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
    const { current, environment, environments, flag, people } = html.props;
    const { goneSegments, hasSegments, isOwner, place } = html.props;
    const { rights, route, segments, segmentsFailed } = html.props;
    const { drafts, i18n } = html.reads;
    const isDrafted = hasDraft(drafts, place);

    return ConfigParts(html, {
      props: {
        current,
        decidingRow,
        environment,
        flag,
        isOwner,
        place,
        rights,
        route,
        segments,
        extra: {
          environments: Arr.filter(
            environments,
            ({ id }) => id !== environment.id
          ),
          flagId: flag.id,
        },
        scope: {
          goneSegments,
          hasSegments,
          env: environment.key,
          environmentId: environment.id,
          projectKey: route.params.projectKey,
        },
        used: checkFields(
          current.config,
          AsyncResult.value(html.queries.segmentConfigs).pipe(
            Option.getOrElse(() => []),
            Arr.map((segment) => segment.current.config)
          )
        ),
      },
      slots: {
        other:
          route.search.view === "variants" &&
          VariantsTable(html, {
            flag,
            i18n,
            offVariant: current.config.offVariant,
          }),
        aside: html.aside
          .class(
            "grid gap-6 wide:sticky wide:top-20 max-wide:max-w-140 max-wide:border-t max-wide:border-line max-wide:pt-5"
          )
          .children(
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
                      hasDraft: isDrafted,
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
