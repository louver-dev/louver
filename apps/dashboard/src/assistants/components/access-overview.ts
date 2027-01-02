import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";
import * as UiStruct from "effect/ui/UiStruct";

import { ChangeLimits } from "#dashboard/assistants/limits/change-limits.ts";
import {
  ChangingSchema,
  LastSavedSchema,
  LimitedSchema,
  changingFor,
  withSaved,
} from "#dashboard/assistants/limits/last-saved.ts";
import { CreateToken } from "#dashboard/assistants/new-token/create-token.ts";
import { RemoveAccess } from "#dashboard/assistants/removal/remove-access.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import { ListSection } from "#dashboard/components/list-section.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { Question } from "#dashboard/components/question.ts";
import {
  accessLayer,
  accessQueries,
  staleAccess,
} from "#dashboard/session/queries/access.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { LimitsButton } from "./access-table.ts";
import { AssistantTable } from "./assistant-table.ts";
import { ConnectAssistant } from "./connect-assistant.ts";
import { TokenTable } from "./token-table.ts";

const Message = UiSchema.TaggedEnum({
  CompletedRemoveAccess: { isGone: Schema.Boolean, subject: Subject },
  ConfirmedRemoval: {},
  FoundGone: { isAsking: Schema.Boolean, subject: Subject },
  MissedButton: { subject: Subject },
  PressedChange: LimitedSchema.fields,
  PressedRemove: { subject: Subject },
  PressedRetry: {},
  RequestedCloseChange: {},
  SavedLimits: { ...ChangingSchema.fields, isAsking: Schema.Boolean },
  ToggledQuestion: { isOpen: Schema.Boolean },
});

const RetryAccess = loadAgain("assistants/RetryAccess", ...staleAccess());

const AssistantsTitle = Html.ref("AssistantsTitle", "h2");
const TokensTitle = Html.ref("TokensTitle", "h2");

const StageSchema = Schema.Literals(["asking", "changing", "closed", "failed"]);

const isQuestion = Schema.is(StageSchema.pick(["asking", "failed"]));

const focusTitle = (subject: typeof Subject.Type) =>
  HtmlCommand.focus(
    Subject.guards.Token(subject) ? TokensTitle : AssistantsTitle,
    () => Component.noop
  );

type Listed = AsyncResult.AsyncResult<
  readonly { readonly id: (typeof Subject.Type)["id"] }[],
  unknown
>;

const listOf = (
  {
    assistants,
    tokens,
  }: { readonly assistants: Listed; readonly tokens: Listed },
  subject: typeof Subject.Type
) => (Subject.guards.Token(subject) ? tokens : assistants);

const focusButton = (subject: typeof Subject.Type) =>
  HtmlCommand.focus(
    LimitsButton.at(subject.id),
    ({ found }) => (found ? Component.noop : Message.MissedButton({ subject })),
    { preventScroll: true }
  );

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    changing: Schema.Option(ChangingSchema),
    lastSaved: LastSavedSchema,
    news: Schema.Option(
      Schema.Struct({ isGone: Schema.Boolean, subject: Subject })
    ),
    stage: StageSchema,
    subject: Schema.Option(Subject),
  }),
  name: "AccessOverview",
  queries: accessQueries,
  reads: { i18n: Texts },
  restore: (model) =>
    UiStruct.evolve(model, { news: Option.none(), stage: "closed" }),
});

const question = Definition.fragment(
  (
    html,
    options: {
      readonly isOpen: boolean;
      readonly subject: typeof Subject.Type;
      readonly hasFailed: boolean;
    }
  ) => {
    const { i18n } = html.reads;
    const { hasFailed, isOpen, subject } = options;
    const { name } = subject;

    const texts = assistantsTexts(i18n);

    const words = Subject.match(subject, {
      Assistant: () => ({
        confirm: texts.text("disconnect"),
        text: texts.text("question"),
        title: texts.text("questionTitle", { name }),
      }),
      Token: () => ({
        confirm: texts.text("tokens.delete"),
        text: texts.text("tokens.question"),
        title: texts.text("tokens.questionTitle", { name }),
      }),
    });

    return Question(html, {
      ...words,
      i18n,
      isOpen,
      isBusy: html.isRunning(RemoveAccess, { subject }),
      onConfirm: Message.ConfirmedRemoval(),
      onToggle: (isNextOpen) => Message.ToggledQuestion({ isOpen: isNextOpen }),
      problem: hasFailed ? i18n.text("form.unanswered") : undefined,
    });
  }
);

const AccessOverviewNoDeps = Definition.make({
  init: () => ({
    changing: Option.none(),
    lastSaved: {},
    news: Option.none(),
    stage: "closed",
    subject: Option.none(),
  }),
  update: {
    CompletedRemoveAccess: (state, { isGone, subject }) => {
      const { stage, subject: asked } = state.model;

      const isAsking =
        isQuestion(stage) &&
        Option.exists(asked, ({ id }) => id === subject.id);

      if (!isGone && isAsking) {
        return state.evolve({ stage: "failed" });
      }

      const informed = state.evolve({
        news: Option.some({ isGone, subject }),
        stage: isAsking ? "closed" : stage,
      });

      return isAsking ? informed.run(focusTitle(subject)) : informed;
    },
    ConfirmedRemoval: (state) =>
      Option.match(state.model.subject, {
        onNone: () => state.model,
        onSome: (subject) =>
          state
            .evolve({ stage: "asking" })
            .run(
              RemoveAccess.make({ subject }).pipe(
                Command.map((isGone) =>
                  Message.CompletedRemoveAccess({ isGone, subject })
                )
              )
            ),
      }),
    FoundGone: (state, { isAsking, subject }) => {
      const informed = state.evolve({
        news: Option.some({ isGone: true, subject }),
        stage: (stage) => (isAsking ? "closed" : stage),
      });

      return isAsking ? informed.run(focusTitle(subject)) : informed;
    },
    MissedButton: (state, { subject }) => state.run(focusTitle(subject)),
    PressedChange: (state, pressed) =>
      state.evolve({
        changing: Option.some(
          changingFor(
            pressed,
            state.model.lastSaved,
            listOf(state.queries, pressed.subject)
          )
        ),
        stage: "changing",
      }),
    PressedRemove: (state, { subject }) =>
      state.evolve({
        news: Option.none(),
        stage: "asking",
        subject: Option.some(subject),
      }),
    PressedRetry: (state) => state.run(RetryAccess.make()),
    RequestedCloseChange: (state) => {
      const closed = state.evolve({ stage: "closed" });

      return Option.match(state.model.changing, {
        onNone: () => closed,
        onSome: ({ subject }) => closed.run(focusButton(subject)),
      });
    },
    SavedLimits: (state, { isAsking, ...changed }) => {
      const { subject } = changed;

      const saved = state.evolve({
        lastSaved: (lastSaved) =>
          withSaved(lastSaved, changed, listOf(state.queries, subject)),
        stage: (stage) => (isAsking ? "closed" : stage),
      });

      return isAsking ? saved.run(focusButton(subject)) : saved;
    },
    ToggledQuestion: (state, { isOpen }) =>
      state.evolve({ stage: isOpen ? "asking" : "closed" }),
  },
  view: (html, { changing, news, stage, subject }) => {
    const { i18n } = html.reads;
    const texts = assistantsTexts(i18n);
    const { assistants, tokens } = html.queries;

    const onAsk = (asked: typeof Subject.Type) =>
      Message.PressedRemove({ subject: asked });

    const onChange = (pressed: typeof LimitedSchema.Type) =>
      Message.PressedChange(pressed);

    return html.div.children(
      ListSection(html, {
        i18n,
        empty: texts.text("none"),
        hasCount: true,
        id: "connected-assistants",
        list: (loaded) =>
          AssistantTable(html, {
            ...loaded,
            i18n,
            labelledBy: "connected-assistants",
            onAsk,
            onChange,
          }),
        news: news.pipe(
          Option.filter(({ subject: { _tag } }) => _tag === "Assistant"),
          Option.map(({ isGone, subject: { name } }) =>
            texts.text(isGone ? "gone" : "unanswered", { name })
          ),
          Option.getOrUndefined
        ),
        onRetry: Message.PressedRetry(),
        result: assistants,
        title: texts.text("connected"),
        titleRef: AssistantsTitle,
      }),
      ConnectAssistant(html, {}),
      ListSection(html, {
        i18n,
        action: [CreateToken(html, {})],
        empty: texts.text("tokens.none"),
        id: "access-tokens",
        lead: texts.text("tokens.lead"),
        list: (loaded) =>
          TokenTable(html, {
            ...loaded,
            i18n,
            labelledBy: "access-tokens",
            onAsk,
            onChange,
          }),
        news: news.pipe(
          Option.filter(({ subject: { _tag } }) => _tag === "Token"),
          Option.map(({ isGone, subject: { name } }) =>
            texts.text(isGone ? "tokens.gone" : "tokens.unanswered", { name })
          ),
          Option.getOrUndefined
        ),
        onRetry: Message.PressedRetry(),
        result: tokens,
        title: texts.text("tokens.title"),
        titleRef: TokensTitle,
      }),
      Option.match(subject, {
        onNone: () => false,
        onSome: (asked) =>
          question(html, {
            hasFailed: stage === "failed",
            isOpen: isQuestion(stage),
            subject: asked,
          }),
      }),
      Option.match(changing, {
        onNone: () => false,
        onSome: (pressed) =>
          ChangeLimits(html, {
            onEmit: {
              FoundGone: (found) => Message.FoundGone(found),
              RequestedClose: () => Message.RequestedCloseChange(),
              SavedLimits: (saved) => Message.SavedLimits(saved),
            },
            props: { ...pressed, isOpen: stage === "changing" },
          }),
      })
    );
  },
});

/** What acts for the user without a password: the connected assistants, how to connect one, and the access tokens. */
export const AccessOverview = AccessOverviewNoDeps.pipe(
  Component.provide(Layer.merge(accessLayer, RemoveAccess.layer))
);
