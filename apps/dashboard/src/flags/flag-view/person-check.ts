import {
  CurrentConfigSchema,
  FlagConfigRefSchema,
} from "@louver/contracts/flag/config";
import { ServedVariantSchema } from "@louver/contracts/flag/evaluation";
import { FlagOverviewSchema } from "@louver/contracts/flag/overview";
import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import { SegmentOverviewSchema } from "@louver/contracts/segment/overview";
import { Button } from "@louver/ui/button";
import { TextField } from "@louver/ui/field";
import { Form } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Rec from "effect/Record";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { revisionIn } from "../../domain/serving.ts";
import {
  TypedFieldSchema,
  contextOf,
  kindsWithoutKey,
  textIn,
} from "../../flag-config/check-context.ts";
import {
  CheckFieldSchema,
  checkFields,
  keyAttribute,
  segmentsIn,
} from "../../flag-config/check-fields.ts";
import { withoutNobody } from "../../flag-config/editable/config.ts";
import { segmentNameOf } from "../../projects/name-of.ts";
import { GetSegmentConfigs } from "../../projects/queries/get-segment-configs.ts";
import { Texts } from "../../texts/i18n.ts";
import type { Translator } from "../../texts/i18n.ts";
import {
  EvaluateFlag,
  QuestionSchema,
  questionTo,
} from "../queries/evaluate-flag.ts";
import { CheckAnswer, decidingRow } from "./check-answer.ts";

type CheckField = typeof CheckFieldSchema.Type;

const Events = UiSchema.TaggedEnum({
  Asked: { context: EvaluationContextSchema },
  Changed: {},
  Decided: { row: Schema.Option(Schema.String) },
});

const Message = UiSchema.TaggedEnum({
  Answered: { served: Schema.Option(ServedVariantSchema) },
  Submitted: { typed: Schema.Array(TypedFieldSchema) },
  Typed: { field: CheckFieldSchema, text: Schema.String },
});

const PropsSchema = Schema.Struct({
  current: CurrentConfigSchema,
  flag: FlagOverviewSchema,
  hasDraft: Schema.Boolean,
  place: FlagConfigRefSchema,
  question: Schema.Option(QuestionSchema),
  segments: Schema.Array(SegmentOverviewSchema),
});

const labelOf = (i18n: Translator, { attribute, kind }: CheckField) => {
  const isUser = kind === "user";

  if (attribute === keyAttribute) {
    return isUser ? i18n.text("rules.person") : kind;
  }

  return isUser ? attribute : `${kind}.${attribute}`;
};

const usedSegments = ({
  current,
  place: { environmentId },
  segments,
}: Pick<typeof PropsSchema.Type, "current" | "place" | "segments">) => {
  const used = segmentsIn(current.config);

  return Arr.flatMap(segments, (segment) =>
    Arr.contains(used, segment.key)
      ? [
          {
            revision: revisionIn(segment, environmentId),
            segmentId: segment.id,
          },
        ]
      : []
  );
};

const segmentsByKey = (
  segments: readonly (typeof SegmentOverviewSchema.Type)[],
  known: typeof GetSegmentConfigs.success.Type
) =>
  Rec.fromEntries(
    Arr.flatMap(segments, ({ id, key }) =>
      Arr.flatMap(known, ({ current, segmentId }) =>
        segmentId === id ? [[key, current.config] as const] : []
      )
    )
  );

const missingText = (i18n: Translator, kind: string) =>
  kind === "user"
    ? i18n.text("check.missingUser")
    : i18n.text("check.missing", { kind });

/**
 * Asks what a flag serves to one person, and why. It offers every attribute that the rules use.
 *
 * The caller keeps the `question`: `Asked` has the context for the next one, and after `Changed`
 * the answer does not fit the fields any more. `Decided` has the row of the rules that the answer
 * comes from.
 */
export const PersonCheck = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    hasTried: Schema.Boolean,
    typed: Schema.Array(TypedFieldSchema),
  }),
  name: "PersonCheck",
  props: PropsSchema,
  queries: {
    answer: {
      args: ({ props: { current, place, question, segments } }) =>
        questionTo(
          place,
          {
            revision: current.revision,
            segments: usedSegments({ current, place, segments }),
          },
          question
        ),
      onChange: (answer) =>
        Message.Answered({ served: AsyncResult.value(answer) }),
      query: EvaluateFlag,
    },
    segmentConfigs: {
      args: ({ props: { current, place, segments } }) => {
        const used = usedSegments({ current, place, segments });

        return Arr.isReadonlyArrayEmpty(used)
          ? undefined
          : {
              segments: used,
              environmentId: place.environmentId,
              projectId: place.projectId,
            };
      },
      query: GetSegmentConfigs,
    },
  },
  reads: { i18n: Texts },
}).make({
  init: () => ({ hasTried: false, typed: [] }),
  update: {
    Answered: (state, { served }) => {
      const { question } = state.props;

      return state.emit(
        Events.Decided({
          row: Option.all([question, served]).pipe(
            Option.flatMap(([{ context }, answer]) =>
              decidingRow({ context, served: answer })
            )
          ),
        })
      );
    },
    Submitted: (state, { typed }) => {
      const next = state.evolve({ hasTried: true });

      return Arr.isReadonlyArrayEmpty(kindsWithoutKey(typed))
        ? next.emit(Events.Asked({ context: contextOf(typed) }))
        : next;
    },
    Typed: (state, { field, text }) =>
      state
        .evolve({
          typed: (typed) => [
            ...Arr.filter(
              typed,
              ({ attribute, kind }) =>
                attribute !== field.attribute || kind !== field.kind
            ),
            { ...field, text },
          ],
        })
        .emit(Events.Changed()),
  },
  view: (html, { hasTried, typed }) => {
    const { current, flag, hasDraft, question, segments } = html.props;
    const { answer, segmentConfigs } = html.queries;
    const { i18n } = html.reads;
    const config = withoutNobody(current.config);

    const known = AsyncResult.value(segmentConfigs).pipe(
      Option.getOrElse(() => [])
    );

    const fields = Arr.map(
      checkFields(
        config,
        Arr.map(known, (segment) => segment.current.config)
      ),
      (field) => ({ ...field, text: textIn(typed, field) })
    );

    const missing = hasTried ? kindsWithoutKey(fields) : [];

    const plain = html.input.class("font-mono").attrs({
      autocapitalize: "none",
      autocomplete: "off",
      autocorrect: "off",
      spellcheck: "false",
    });

    const Field = ({ attribute, kind, text }: (typeof fields)[number]) => {
      const isKey = attribute === keyAttribute;

      return html.div
        .key(`${kind} ${attribute}`)
        .class("min-w-0", isKey && "col-span-2")
        .children(
          TextField(html, {
            element: plain,
            error:
              isKey && Arr.contains(missing, kind)
                ? missingText(i18n, kind)
                : undefined,
            hint: isKey ? i18n.text("check.key") : undefined,
            key: `${kind} ${attribute}`,
            label: labelOf(i18n, { attribute, kind }),
            onUpdate: (value) =>
              Message.Typed({ text: value, field: { attribute, kind } }),
            value: text,
          })
        );
    };

    const Answer = () =>
      Option.match(Option.all([question, AsyncResult.value(answer)]), {
        onNone: () =>
          AsyncResult.isFailure(answer) &&
          !answer.waiting &&
          html.p.class("mt-3 text-danger").children(i18n.text("check.failed")),
        onSome: ([{ context }, served]) =>
          CheckAnswer(html, {
            context,
            flag,
            hasDraft,
            i18n,
            served,
            config,
            segmentName: segmentNameOf(segments),
            segments: segmentsByKey(segments, known),
          }),
      });

    return html.section.attr("aria-labelledby", "check-title").children(
      html.h2
        .id("check-title")
        .class("font-bold")
        .children(i18n.text("check.title")),
      html.p
        .class("mt-0.5 text-pretty text-soft")
        .children(i18n.text("check.lead")),
      Form(html, {
        children: [
          ...Arr.map(fields, (field) => Field(field)),
          AsyncResult.isFailure(segmentConfigs) &&
            html.p
              .class("text-pretty text-soft")
              .children(i18n.text("check.segmentsFailed")),
          Button(html, {
            busy: AsyncResult.isWaiting(answer),
            type: "submit",
          }).children(i18n.text("check.submit")),
        ],
        element: html.form
          .attr("novalidate", "")
          .class(
            "mt-3 grid grid-cols-2 items-end gap-x-2 gap-y-3 wrap-anywhere"
          ),
        onSubmit: Message.Submitted({ typed: fields }),
      }),
      html.div.attr("role", "status").children(Answer())
    );
  },
});
