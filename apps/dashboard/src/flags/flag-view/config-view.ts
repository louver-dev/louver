import { EvaluationContextSchema } from "@louver/contracts/ruleset/context";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { Texts } from "../../i18n.ts";
import { nameOf } from "../../projects/name-of.ts";
import { Drafts, hasDraft } from "../drafts/drafts.ts";
import {
  EvaluateFlag,
  QuestionSchema,
  questionTo,
} from "../queries/evaluate-flag.ts";
import { decidingRow } from "./check-answer.ts";
import { ConfigParts, ConfigPropsSchema } from "./config-parts.ts";
import { FlagFacts } from "./flag-facts.ts";
import { partOf } from "./flag-part.ts";
import { PersonCheck } from "./person-check.ts";

const Message = UiSchema.TaggedEnum({
  Asked: { context: EvaluationContextSchema },
  ChangedCheck: {},
});

/** What a flag serves in an environment, with the check for one person beside it, which lights up the rule that decided. */
export const ConfigView = Html.component({
  message: Message,
  model: Schema.Struct({
    attempts: Schema.Natural,
    question: Schema.Option(QuestionSchema),
  }),
  name: "ConfigView",
  props: ConfigPropsSchema,
  queries: {
    answer: {
      args: ({ model, props: { current, place } }) =>
        questionTo(place, current.revision, model.question),
      query: EvaluateFlag,
    },
  },
  reads: { drafts: Drafts, i18n: Texts },
}).make({
  init: () => ({ attempts: 0, question: Option.none() }),
  onPropsChange: (props, previous) =>
    props.place.environmentId === previous.place.environmentId
      ? undefined
      : Message.ChangedCheck(),
  update: {
    Asked: (state, { context }) => {
      const attempt = state.model.attempts + 1;

      return state.set({
        attempts: attempt,
        question: Option.some({ attempt, context }),
      });
    },
    ChangedCheck: (state) => state.evolve({ question: Option.none() }),
  },
  view: (html, { question }) => {
    const { current, flag, people, place, route, segments } = html.props;
    const { drafts, i18n } = html.reads;

    return ConfigParts(html, {
      props: {
        ...html.props,
        decidingRow: Option.all({
          question,
          served: AsyncResult.value(html.queries.answer),
        }).pipe(
          Option.flatMap(({ question: { context }, served }) =>
            decidingRow({ context, served, config: current.config })
          )
        ),
      },
      slots: {
        aside: html.div.class("grid gap-6").children(
          html.div
            .class(partOf(route.search) !== "rules" && "max-wide:hidden")
            .children(
              PersonCheck(html, {
                onEmit: {
                  Asked: ({ context }) => Message.Asked({ context }),
                  Changed: () => Message.ChangedCheck(),
                },
                props: {
                  current,
                  flag,
                  place,
                  question,
                  segments,
                  hasDraft: hasDraft(drafts, place),
                },
              })
            ),
          FlagFacts(html, { flag, i18n, personOf: nameOf(people, i18n) })
        ),
      },
    });
  },
});
