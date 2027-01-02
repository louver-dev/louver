import { AccessTokenSchema } from "@louver/contracts/user/access-token";
import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { ChangeLimits } from "#dashboard/assistants/limits/change-limits.ts";
import {
  ChangingSchema,
  LastSavedSchema,
  LimitedSchema,
  SavedSchema,
  changingFor,
  withSaved,
} from "#dashboard/assistants/limits/last-saved.ts";
import { CreateToken } from "#dashboard/assistants/new-token/create-token.ts";
import { RemovalQuestion } from "#dashboard/assistants/removal/removal-question.ts";
import { Subject } from "#dashboard/assistants/subject.ts";
import { focusRow } from "#dashboard/projects/components/paged-rows.ts";
import { PagedSection } from "#dashboard/projects/components/paged-section.ts";
import {
  afterAnswer,
  newestSchema,
} from "#dashboard/projects/queries/paged/newest.ts";
import {
  AccessKindSchema,
  ListAccess,
} from "#dashboard/projects/queries/project/list-access.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { AccessList } from "./list.ts";
import { hasRow, loadedAt, pagedAccess } from "./paged.ts";

const found = { isAsking: Schema.Boolean, subject: Subject };

const Message = UiSchema.TaggedEnum({
  ArrivedRows: {},
  ChangedSearch: {},
  ClosedLimits: {},
  ClosedQuestion: {},
  CreatedToken: { token: AccessTokenSchema },
  FocusedRow: { place: Schema.Natural },
  FoundGone: found,
  LostAnswer: { subject: Subject },
  PressedChange: LimitedSchema.fields,
  PressedRemove: { subject: Subject },
  PressedRetry: {},
  SavedLimits: {
    ...SavedSchema.fields,
    isAsking: Schema.Boolean,
  },
  WantedMore: {},
});

const Title = Html.ref("AccessTitle", "h2");

const focusTitle = HtmlCommand.focus(Title, () => Component.noop);

const quiet = {
  dialog: "none" as const,
  newest: Option.none(),
  news: Option.none(),
};

type Access = Parameters<typeof hasRow>;

const focusIfGone = (opener: Option.Option<Access[1]>, queries: Access[0]) =>
  Option.exists(opener, (subject) => !hasRow(queries, subject))
    ? [focusTitle]
    : [];

const changedIn = ({
  changing,
}: {
  readonly changing: Option.Option<typeof ChangingSchema.Type>;
}) => Option.map(changing, ({ subject }) => subject);

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    ...pagedAccess.model,
    asked: Schema.Option(Subject),
    changing: Schema.Option(ChangingSchema),
    dialog: Schema.Literals(["limits", "none", "question"]),
    firstNew: Schema.optional(Schema.Natural),
    lastSaved: LastSavedSchema,
    newest: newestSchema(AccessTokenSchema),
    news: Schema.Option(
      Schema.Struct({ isGone: Schema.Boolean, name: Schema.String })
    ),
  }),
  name: "AccessPart",
  props: Schema.Struct({
    kind: AccessKindSchema,
    route: AppRoute.subset(["Assistants"]),
  }),
  queries: pagedAccess.queries(() => Message.ArrivedRows()),
  reads: { i18n: Texts },
  restore: (model) => ({
    ...pagedAccess.restore(model),
    ...quiet,
  }),
});

const AccessPartNoDeps = Definition.make({
  init: () => ({
    ...pagedAccess.init,
    asked: Option.none(),
    changing: Option.none(),
    lastSaved: {},
    ...quiet,
  }),
  onPropsChange: ({ kind, route }, previous) =>
    route.search[kind] === previous.route.search[kind]
      ? undefined
      : Message.ChangedSearch(),
  subscriptions: (page) => [pagedAccess.isReturning(page) && Router.unsettled],
  update: {
    ArrivedRows: (state) =>
      state.evolve({
        ...pagedAccess.heard(state),
        newest: (newest) => afterAnswer(newest, state.queries.current),
      }),
    ChangedSearch: (state) => state.evolve({ newest: Option.none() }),
    ClosedLimits: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(...focusIfGone(changedIn(state.model), state.queries)),
    ClosedQuestion: (state) =>
      state
        .evolve({ dialog: "none" })
        .run(...focusIfGone(state.model.asked, state.queries)),
    CreatedToken: (state, { token }) =>
      state.evolve({
        newest: Option.some({ isMissed: false, item: token }),
      }),
    FocusedRow: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusRow),
    FoundGone: (state, { isAsking, subject: { name } }) => {
      const informed = state.evolve({
        dialog: (dialog) => (isAsking ? "none" : dialog),
        news: Option.some({ isGone: true, name }),
      });

      return isAsking ? informed.run(focusTitle) : informed;
    },
    LostAnswer: (state, { subject: { name } }) =>
      state.evolve({ news: Option.some({ isGone: false, name }) }),
    PressedChange: (state, pressed) =>
      state.evolve({
        changing: Option.some(
          changingFor(pressed, state.model.lastSaved, loadedAt(state.queries))
        ),
        dialog: "limits",
      }),
    PressedRemove: (state, { subject }) =>
      state.evolve({
        asked: Option.some(subject),
        dialog: "question",
        newest: Option.none(),
        news: Option.none(),
      }),
    PressedRetry: (state) => state.run(pagedAccess.repeat(state)),
    SavedLimits: (state, { isAsking, ...answered }) => {
      const { changing, lastSaved } = withSaved(
        state.model,
        answered,
        loadedAt(state.queries)
      );

      const saved = state.evolve({
        changing,
        dialog: (dialog) => (isAsking ? "none" : dialog),
        lastSaved: () => lastSaved,
      });

      return isAsking
        ? saved.run(...focusIfGone(changedIn(state.model), state.queries))
        : saved;
    },
    WantedMore: (state) => state.evolve(pagedAccess.more(state)),
  },
  view: (html, { asked, changing, dialog, firstNew, newest, news }) => {
    const { kind, route } = html.props;
    const { i18n } = html.reads;
    const { text } = assistantsTexts(i18n);
    const shown = pagedAccess.read(html);
    const id = `access-${kind}`;

    const added = newest.pipe(
      Option.filter(({ isMissed }) => isMissed),
      Option.map(({ item: { lastCharacters, name } }) =>
        text("tokens.added", { characters: lastCharacters, name })
      )
    );

    const removed = Option.map(news, ({ isGone, name }) =>
      text(`${kind}.${isGone ? "gone" : "unanswered"}`, { name })
    );

    const [section, notice, retries] = PagedSection(html, {
      i18n,
      id,
      shown,
      action:
        kind === "tokens"
          ? [
              CreateToken(html, {
                onEmit: {
                  CreatedToken: (created) => Message.CreatedToken(created),
                },
              }),
            ]
          : undefined,
      lead: kind === "tokens" ? text("tokens.lead") : undefined,
      list: (page) =>
        AccessList(html, {
          firstNew,
          i18n,
          kind,
          page,
          route,
          answer: shown.answer,
          labelledBy: id,
          loadedAt: loadedAt(html.queries),
          onChange: (pressed) => Message.PressedChange(pressed),
          onFocus: (place) => Message.FocusedRow({ place }),
          onMore: Message.WantedMore(),
          onRemove: (subject) => Message.PressedRemove({ subject }),
        }),
      news: Arr.join(Arr.getSomes([removed, added]), " "),
      onRetry: Message.PressedRetry(),
      result: html.queries.current,
      title: text(`${kind}.title`),
      titleRef: Title,
    });

    return html.div.children(
      section,
      html.div
        .attr("data-notice", kind)
        .class(
          kind === "assistants" &&
            "group-has-[[data-notice=tokens]_p]/access:hidden"
        )
        .children(notice),
      retries,
      Option.match(asked, {
        onNone: () => false,
        onSome: (subject) =>
          RemovalQuestion(html, {
            onEmit: {
              FoundGone: (gone) => Message.FoundGone(gone),
              LostAnswer: (lost) => Message.LostAnswer(lost),
              RequestedClose: () => Message.ClosedQuestion(),
            },
            props: { kind, subject, isOpen: dialog === "question" },
          }),
      }),
      Option.match(changing, {
        onNone: () => false,
        onSome: (pressed) =>
          ChangeLimits(html, {
            onEmit: {
              FoundGone: (gone) => Message.FoundGone(gone),
              RequestedClose: () => Message.ClosedLimits(),
              SavedLimits: (saved) => Message.SavedLimits(saved),
            },
            props: { ...pressed, isOpen: dialog === "limits" },
          }),
      })
    );
  },
});

/** The assistants or the access tokens of the user, with a search, and everything that the user can change about them. Two of them stand on one page, in an element with the class `group/access`: then only one says that the connection is lost. */
export const AccessPart = AccessPartNoDeps.pipe(
  Component.provide(ListAccess.layer.pipe(Layer.provide(LouverClient.layer)))
);
