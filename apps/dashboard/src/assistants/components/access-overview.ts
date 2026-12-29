import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";
import * as UiStruct from "effect/ui/UiStruct";

import { LouverClient } from "../../api/services/louver-client.ts";
import { ListSection } from "../../components/list-section.ts";
import { loadAgain } from "../../components/page-state/load.ts";
import { Question } from "../../components/question.ts";
import { assistantsTexts } from "../../texts/areas/assistants/assistants-texts.ts";
import { Texts } from "../../texts/i18n.ts";
import { CreateToken } from "../new-token/create-token.ts";
import { ListAccessTokens } from "../queries/list-access-tokens.ts";
import { ListAssistants } from "../queries/list-assistants.ts";
import { RemoveAccess } from "../removal/remove-access.ts";
import { Subject } from "../subject.ts";
import { AssistantTable } from "./assistant-table.ts";
import { ConnectAssistant } from "./connect-assistant.ts";
import { TokenTable } from "./token-table.ts";

const Message = UiSchema.TaggedEnum({
  CompletedRemoveAccess: { isGone: Schema.Boolean, subject: Subject },
  ConfirmedRemoval: {},
  PressedRemove: { subject: Subject },
  PressedRetry: {},
  ToggledQuestion: { isOpen: Schema.Boolean },
});

const RetryAccess = loadAgain(
  "assistants/RetryAccess",
  ListAccessTokens,
  ListAssistants
);

const AssistantsTitle = Html.ref("AssistantsTitle", "h2");
const TokensTitle = Html.ref("TokensTitle", "h2");

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    news: Schema.Option(
      Schema.Struct({ isGone: Schema.Boolean, subject: Subject })
    ),
    stage: Schema.Literals(["asking", "closed", "failed"]),
    subject: Schema.Option(Subject),
  }),
  name: "AccessOverview",
  queries: {
    assistants: { args: () => ({}), query: ListAssistants },
    tokens: { args: () => ({}), query: ListAccessTokens },
  },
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
    news: Option.none(),
    stage: "closed",
    subject: Option.none(),
  }),
  update: {
    CompletedRemoveAccess: (state, { isGone, subject }) => {
      const { stage, subject: asked } = state.model;

      const isAsking =
        stage !== "closed" &&
        Option.exists(asked, ({ id }) => id === subject.id);

      if (!isGone && isAsking) {
        return state.evolve({ stage: "failed" });
      }

      const informed = state.evolve({
        news: Option.some({ isGone, subject }),
        stage: isAsking ? "closed" : stage,
      });

      const title = Subject.guards.Token(subject)
        ? TokensTitle
        : AssistantsTitle;

      return isAsking
        ? informed.run(HtmlCommand.focus(title, () => Component.noop))
        : informed;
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
    PressedRemove: (state, { subject }) =>
      state.evolve({
        news: Option.none(),
        stage: "asking",
        subject: Option.some(subject),
      }),
    PressedRetry: (state) => state.run(RetryAccess.make()),
    ToggledQuestion: (state, { isOpen }) =>
      state.evolve({ stage: isOpen ? "asking" : "closed" }),
  },
  view: (html, { news, stage, subject }) => {
    const { i18n } = html.reads;
    const texts = assistantsTexts(i18n);
    const { assistants, tokens } = html.queries;

    const onAsk = (asked: typeof Subject.Type) =>
      Message.PressedRemove({ subject: asked });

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
            isOpen: stage !== "closed",
            subject: asked,
          }),
      })
    );
  },
});

/** What acts for the user without a password: the connected assistants, how to connect one, and the access tokens. */
export const AccessOverview = AccessOverviewNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(ListAccessTokens.layer, ListAssistants.layer).pipe(
      Layer.provide(LouverClient.layer),
      Layer.merge(RemoveAccess.layer)
    )
  )
);
