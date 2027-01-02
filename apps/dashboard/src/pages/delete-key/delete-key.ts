import {
  PlacesSchema,
  UnwantedKeySchema,
} from "@louver/contracts/ruleset/key-places";
import { TextLink } from "@louver/ui/text-link";
import * as Arr from "effect/Array";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { hasEmail } from "#dashboard/domain/has-email.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { contextKeysTexts } from "#dashboard/texts/areas/context-keys/context-keys-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { countsOf, inWords } from "./counts.ts";
import { DeleteButton } from "./delete-button.ts";
import { KeyFields } from "./key-fields.ts";
import { KeyForm } from "./key-form.ts";
import { News, failedDelete, newsText } from "./news.ts";
import { PlacesFound, hasRest } from "./places-found.ts";
import { RunDelete } from "./run-delete.ts";
import { RunSearch } from "./run-search.ts";
import { SearchProblemSchema, searchProblem } from "./search-problem.ts";

type Unwanted = typeof UnwantedKeySchema.Type;

const FoundSchema = Schema.Struct({
  places: PlacesSchema,
  unwanted: UnwantedKeySchema,
});

const { key, kind } = UnwantedKeySchema.fields;

const Message = UiSchema.TaggedEnum({
  ChangedField: {
    field: Schema.Literals(["key", "kind"]),
    value: Schema.String,
  },
  ConfirmedDelete: {},
  FailedRunDelete: { news: News, unwanted: UnwantedKeySchema },
  FailedRunSearch: { problem: SearchProblemSchema },
  PickedAttributes: { attributes: PlacesSchema.fields.attributes },
  PickedKey: { key, kind },
  SubmittedForm: {},
  SucceededRunDelete: { found: FoundSchema, isGone: Schema.Boolean },
  SucceededRunSearch: { found: FoundSchema },
  ToggledQuestion: { isOpen: Schema.Boolean },
});

const Result = Html.ref("DeleteKeyResult", "div");
const focusResult = HtmlCommand.focus(Result, () => Component.noop);

const saysDeleted = News.isAnyOf(["Deleted", "SavedAgain"]);

const start = () => ({
  form: KeyForm.init({ key: "", kind: "user" }),
  found: Option.none(),
  isAsking: false,
  news: Option.none(),
  problem: Option.none(),
  wanted: Option.none(),
});

const searching = (unwanted: Unwanted) => ({
  ...start(),
  form: KeyForm.init(unwanted),
  wanted: Option.some(unwanted),
});

const searchFor = (unwanted: Unwanted) =>
  RunSearch.make(unwanted).pipe(
    Command.match({
      onFailure: (error) =>
        Message.FailedRunSearch({ problem: searchProblem(error) }),
      onSuccess: (places) =>
        Message.SucceededRunSearch({ found: { places, unwanted } }),
    })
  );

const firstSearch = (written: Omit<Unwanted, "attributes">) => ({
  ...written,
  attributes: hasEmail(written.key) ? ("all" as const) : [],
});

const Definition = Html.component({
  message: Message,
  model: Schema.Struct({
    form: KeyForm.State,
    found: Schema.Option(FoundSchema),
    isAsking: Schema.Boolean,
    news: Schema.Option(News),
    problem: Schema.Option(SearchProblemSchema),
    wanted: Schema.Option(UnwantedKeySchema),
  }),
  name: "DeleteKey",
  reads: { i18n: Texts },
  restore: false,
});

const DeleteKeyNoDeps = Definition.make({
  init: start,
  update: {
    ChangedField: ({ model }, { field, value }) => ({
      ...start(),
      form: KeyForm.change(model.form, field, value),
    }),
    ConfirmedDelete: (state) =>
      Option.match(state.model.found, {
        onNone: () => state.model,
        onSome: (found) =>
          state
            .set({
              ...searching(found.unwanted),
              news: Option.some(News.Deleting()),
            })
            .run(
              RunDelete.make({
                ...found.unwanted,
                state: found.places.state,
              }).pipe(
                Command.match({
                  onFailure: (error) =>
                    Message.FailedRunDelete({
                      news: failedDelete(error),
                      unwanted: found.unwanted,
                    }),
                  onSuccess: ({ isGone }) =>
                    Message.SucceededRunDelete({ found, isGone }),
                })
              )
            )
            .run(focusResult),
      }),
    FailedRunDelete: (state, { news, unwanted }) =>
      News.guards.Changed(news)
        ? state
            .set({ ...searching(unwanted), news: Option.some(news) })
            .run(searchFor(unwanted))
        : state.evolve({ news: () => Option.some(news) }),
    FailedRunSearch: (state, { problem }) => {
      const { found, wanted } = state.model;

      if (Option.isNone(wanted)) {
        return state.model;
      }

      const next = state.evolve({
        found: Option.none,
        problem: () => Option.some(problem),
      });

      return Option.isSome(found) ? next.run(focusResult) : next;
    },
    PickedAttributes: (state, { attributes }) =>
      Option.match(state.model.wanted, {
        onNone: () => state.model,
        onSome: (wanted) => {
          const unwanted = { ...wanted, attributes };

          return state
            .evolve({ wanted: () => Option.some(unwanted) })
            .run(searchFor(unwanted));
        },
      }),
    PickedKey: (state, picked) => {
      const unwanted = firstSearch(picked);

      return state
        .set(searching(unwanted))
        .run(searchFor(unwanted))
        .run(focusResult);
    },
    SubmittedForm: (state) =>
      Option.match(KeyForm.value(state.model.form), {
        onNone: () => state.evolve({ form: KeyForm.submit }),
        onSome: (written) => {
          const unwanted = Option.getOrElse(state.model.wanted, () =>
            firstSearch(written)
          );

          return state.set(searching(unwanted)).run(searchFor(unwanted));
        },
      }),
    SucceededRunDelete: (state, { found, isGone }) => {
      const counts = countsOf(found.places);

      const news = Option.some(
        isGone ? News.Deleted({ counts }) : News.SavedAgain({ counts })
      );

      return isGone && !hasRest(found)
        ? { ...start(), news }
        : state
            .set({ ...searching(found.unwanted), news })
            .run(searchFor(found.unwanted));
    },
    SucceededRunSearch: ({ model }, { found }) => {
      const { news, wanted } = model;

      if (Option.isNone(wanted)) {
        return model;
      }

      const isNothingLeft =
        Arr.isReadonlyArrayEmpty(found.places.things) && !hasRest(found);

      return Option.filter(news, saysDeleted).pipe(
        Option.filter(() => isNothingLeft),
        Option.match({
          onNone: () => ({ ...model, found: Option.some(found) }),
          onSome: ({ counts }) => ({
            ...start(),
            news: Option.some(News.Deleted({ counts })),
          }),
        })
      );
    },
    ToggledQuestion: (state, { isOpen }) =>
      state.evolve({ isAsking: () => isOpen }),
  },
  view: (html, { form, found, isAsking, news, problem, wanted }) => {
    const { i18n } = html.reads;
    const { text } = contextKeysTexts(i18n);
    const isSearching = html.isRunning(RunSearch);
    const isDeleting = html.isRunning(RunDelete);

    const searchEnd = Option.match(found, {
      onNone: () => (Option.isSome(problem) ? "failed" : undefined),
      onSome: () => "found" as const,
    });

    const shown = Option.map(found, ({ places, unwanted }) => ({
      places,
      unwanted,
      words: inWords(i18n, countsOf(places)),
    }));

    return html.div.class("mt-6 grid gap-6").children(
      KeyFields(html, {
        form,
        i18n,
        isDeleting,
        isSearching,
        problem,
        onChange: (change) => Message.ChangedField(change),
        onSubmit: Message.SubmittedForm(),
      }),
      html.div
        .ref(Result)
        .attrs({
          "aria-label": text("result"),
          role: "status",
          tabindex: "-1",
        })
        .class("grid gap-1 outline-none empty:sr-only")
        .children(
          Option.match(news, {
            onNone: () => false,
            onSome: (one) =>
              html.p
                .class("text-pretty")
                .children(newsText(i18n, one, searchEnd)),
          }),
          Option.exists(news, saysDeleted) &&
            TextLink(html, { href: AppRoute.InstallationLog.href() }).children(
              text("auditLog")
            ),
          Option.match(shown, {
            onNone: () => false,
            onSome: ({ places, words }) =>
              html.h2
                .class("font-bold text-pretty")
                .children(
                  Arr.isReadonlyArrayEmpty(places.things)
                    ? text("notFound")
                    : text("found", { places: words })
                ),
          })
        ),
      Option.match(shown, {
        onNone: () => false,
        onSome: ({ places, unwanted, words }) => [
          PlacesFound(html, {
            i18n,
            places,
            unwanted: Option.getOrElse(wanted, () => unwanted),
            onPickAttributes: (attributes) =>
              Message.PickedAttributes({ attributes }),
            onPickKey: (picked) => Message.PickedKey(picked),
          }),
          Arr.isReadonlyArrayNonEmpty(places.things) &&
            DeleteButton(html, {
              i18n,
              isAsking,
              isSearching,
              key: unwanted.key,
              onConfirm: Message.ConfirmedDelete(),
              onToggle: (isOpen) => Message.ToggledQuestion({ isOpen }),
              places: words,
            }),
        ],
      })
    );
  },
});

/** Searches for the key of a person, shows every place with it, and deletes it from all of them. Neither the address nor the browser history gets the key. */
export const DeleteKey = DeleteKeyNoDeps.pipe(
  Component.provide(Layer.mergeAll(RunDelete.live, RunSearch.live))
);
