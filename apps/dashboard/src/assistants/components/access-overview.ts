import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "../../api/services/louver-client.ts";
import { Question } from "../../components/question.ts";
import { Texts } from "../../i18n.ts";
import { loadedList } from "../loaded-list.ts";
import { CreateToken } from "../new-token/create-token.ts";
import { ListAccessTokens } from "../queries/list-access-tokens.ts";
import { ListAssistants } from "../queries/list-assistants.ts";
import { RemoveAccess } from "../removal/remove-access.ts";
import { Subject } from "../removal/subject.ts";
import { AccessSection, EmptyList } from "./access-section.ts";
import { AssistantTable } from "./assistant-table.ts";
import { ConnectAssistant } from "./connect-assistant.ts";
import { TokenTable } from "./token-table.ts";

const Message = UiSchema.TaggedEnum({
  Answered: { isGone: Schema.Boolean },
  Asked: { subject: Subject },
  Confirmed: {},
  PressedRetry: {},
  Toggled: { isOpen: Schema.Boolean },
});

const Retry = Command.make("Retry", {}, () =>
  Query.invalidate(ListAccessTokens, ListAssistants).pipe(
    Effect.as(Component.noop)
  )
);

const AssistantsTitle = Html.ref("AssistantsTitle", "h2");
const TokensTitle = Html.ref("TokensTitle", "h2");

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    stage: Schema.Literals(["asking", "failed", "gone", "idle"]),
    subject: Schema.Option(Subject),
  }),
  name: "AccessOverview",
  queries: {
    assistants: { args: () => ({}), query: ListAssistants },
    tokens: { args: () => ({}), query: ListAccessTokens },
  },
  reads: { i18n: Texts },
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

    const texts = Subject.match(subject, {
      Assistant: () => ({
        confirm: i18n.text("assistants.disconnect"),
        text: i18n.text("assistants.question"),
        title: i18n.text("assistants.questionTitle", { name }),
      }),
      Token: () => ({
        confirm: i18n.text("tokens.delete"),
        text: i18n.text("tokens.question"),
        title: i18n.text("tokens.questionTitle", { name }),
      }),
    });

    return Question(html, {
      ...texts,
      hasFailed,
      i18n,
      isOpen,
      isBusy: html.isRunning(RemoveAccess),
      onConfirm: Message.Confirmed(),
      onToggle: (isNextOpen) => Message.Toggled({ isOpen: isNextOpen }),
    });
  }
);

const AccessOverviewNoDeps = Definition.make({
  init: () => ({ stage: "idle", subject: Option.none() }),
  update: {
    Answered: (state, { isGone }) => {
      if (!isGone) {
        return state.evolve({ stage: "failed" });
      }

      const title = Option.exists(state.model.subject, Subject.is("Token"))
        ? TokensTitle
        : AssistantsTitle;

      return state
        .evolve({ stage: "gone" })
        .run(HtmlCommand.focus(title, () => Component.noop));
    },
    Asked: (state, { subject }) =>
      state.evolve({ stage: "asking", subject: Option.some(subject) }),
    Confirmed: (state) =>
      Option.match(state.model.subject, {
        onNone: () => state.model,
        onSome: (subject) =>
          state
            .evolve({ stage: "asking" })
            .run(
              RemoveAccess.make({ subject }).pipe(
                Command.map((isGone) => Message.Answered({ isGone }))
              )
            ),
      }),
    PressedRetry: (state) => state.run(Retry.make()),
    Toggled: (state, { isOpen }) =>
      state.evolve({ stage: isOpen ? "asking" : "idle" }),
  },
  view: (html, { stage, subject }) => {
    const { i18n } = html.reads;
    const { assistants, tokens } = html.queries;

    const connected = loadedList(assistants);
    const created = loadedList(tokens);
    const gone = Option.filter(subject, () => stage === "gone");

    const onAsk = (asked: typeof Subject.Type) =>
      Message.Asked({ subject: asked });

    return html.div.children(
      AccessSection(html, {
        i18n,
        count: Option.map(connected, ({ items }) =>
          i18n.number(items.length)
        ).pipe(Option.getOrUndefined),
        hasFailed: AsyncResult.isFailure(assistants),
        id: "connected-assistants",
        list: Option.map(connected, (list) =>
          Arr.isReadonlyArrayNonEmpty(list.items)
            ? AssistantTable(html, {
                ...list,
                i18n,
                labelledBy: "connected-assistants",
                onAsk,
              })
            : EmptyList(html, i18n.text("assistants.none"))
        ).pipe(Option.getOrUndefined),
        news: gone.pipe(
          Option.filter(Subject.is("Assistant")),
          Option.map(({ name }) => i18n.text("assistants.gone", { name })),
          Option.getOrUndefined
        ),
        onRetry: Message.PressedRetry(),
        title: i18n.text("assistants.connected"),
        titleRef: AssistantsTitle,
      }),
      ConnectAssistant(html, {}),
      AccessSection(html, {
        i18n,
        action: [CreateToken(html, {})],
        hasFailed: AsyncResult.isFailure(tokens),
        id: "access-tokens",
        lead: i18n.text("tokens.lead"),
        list: Option.map(created, (list) =>
          Arr.isReadonlyArrayNonEmpty(list.items)
            ? TokenTable(html, {
                ...list,
                i18n,
                labelledBy: "access-tokens",
                onAsk,
              })
            : EmptyList(html, i18n.text("tokens.none"))
        ).pipe(Option.getOrUndefined),
        news: gone.pipe(
          Option.filter(Subject.is("Token")),
          Option.map(({ name }) => i18n.text("tokens.gone", { name })),
          Option.getOrUndefined
        ),
        onRetry: Message.PressedRetry(),
        title: i18n.text("tokens.title"),
        titleRef: TokensTitle,
      }),
      Option.match(subject, {
        onNone: () => false,
        onSome: (asked) =>
          question(html, {
            hasFailed: stage === "failed",
            isOpen: stage === "asking" || stage === "failed",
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
