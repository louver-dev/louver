import type { EntityKey } from "@louver/contracts/key";
import { ProjectSchema } from "@louver/contracts/project/project";
import { UserSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ConnectionNotice } from "#dashboard/components/connection-notice.ts";
import {
  guardedPage,
  nextAttempt,
} from "#dashboard/components/page-state/guarded-page.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { NoEnvironment } from "#dashboard/flags/components/no-environment.ts";
import { CheckedDrafts } from "#dashboard/flags/drafts/checked-drafts.ts";
import { InEnvironment } from "#dashboard/projects/components/in-environment.ts";
import {
  KeptCurrent,
  KeptEnvironments,
} from "#dashboard/projects/components/kept-current.ts";
import { RefreshEnvironments } from "#dashboard/projects/queries/project/list-environments.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { itemAt } from "./item-at.ts";
import type { ItemParts, ItemWithId } from "./item-at.ts";
import { loadedItem } from "./loaded-item.ts";
import type {
  ItemAnswer,
  ItemArgs,
  ItemFailure,
  ItemSource,
  Placed,
} from "./loaded-item.ts";

const Events = UiSchema.TaggedEnum({ LoadedItem: {} });

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  CrashedPage: { key: Schema.String },
  DeletedItem: {},
  FoundOtherEnvironments: {},
  FoundOutdated: {},
  PressedRetry: {},
});

/**
 * The page of one thing of a project that has a place in each environment, such as a flag. Its key is
 * in the address. `LoadedItem` says that the page has the thing, or an error to show.
 *
 * The page keeps itself current. After a problem it loads again by itself from time to time, also
 * without the live connection.
 */
export const itemPage = <
  Self,
  Name extends string,
  Args extends ItemArgs,
  Answer extends ItemAnswer,
  Failure extends ItemFailure,
  Item extends ItemWithId & Placed,
  ItemText,
  Route extends { readonly search: { readonly env?: EntityKey } },
  R,
  R2,
  R3,
>(
  options: ItemParts<Item, ItemText, Route, R, R2, R3> &
    ItemSource<Self, Name, Args, Answer, Failure, Item, Route> & {
      /** The address of the same thing in another environment. */
      readonly hrefOf: (route: Route, env: EntityKey) => string;
      readonly name: string;
      /** The `title` of the page while it loads. The other two are for a project without an environment. */
      readonly texts: (i18n: Translator) => {
        readonly lead: string;
        readonly listTitle: string;
        readonly title: string;
      };
    }
) => {
  const { hrefOf, name, texts } = options;
  const loaded = loadedItem(options);
  const ItemAt = itemAt(`${name}Item`, options);

  return Html.component({
    name,
    events: Events,
    message: Message,
    model: Schema.Struct({
      ...loaded.model,
      attempt: Schema.Natural,
      crashedKey: Schema.String,
    }),
    props: Schema.Struct({
      project: ProjectSchema,
      route: options.route,
      user: UserSchema,
    }),
    queries: loaded.queries(() => Message.ArrivedAnswer()),
    reads: { i18n: Texts },
  }).make({
    head: ({ reads: { i18n } }) => [Head.title(texts(i18n).title)],
    init: () => ({ ...loaded.init, attempt: 0, crashedKey: "" }),
    update: {
      ArrivedAnswer: (state) => {
        const kept = loaded.heard(state);
        const next = state.evolve(kept);

        return loaded.read({ model: kept, queries: state.queries }).status ===
          "loading"
          ? next
          : next.emit(Events.LoadedItem());
      },
      CrashedPage: (state, { key }) => state.evolve({ crashedKey: key }),
      DeletedItem: (state) => state.evolve(loaded.init),
      PressedRetry: (state) =>
        state.evolve({ attempt: nextAttempt(state.model) }).run(loaded.retry()),
      FoundOtherEnvironments: (state) => state.run(RefreshEnvironments.make()),
      FoundOutdated: (state) => state.run(loaded.refresh()),
    },
    view: (html, { attempt, crashedKey, own }) => {
      const { i18n } = html.reads;
      const { project, route, user } = html.props;
      const { environments, item, now, version } = html.queries;
      const shown = loaded.read({ model: { own }, queries: html.queries });

      const onEmit = {
        DeletedItem: () => Message.DeletedItem(),
        PressedLoad: () => Message.FoundOutdated(),
      };

      const key = `${attempt}`;
      const hasCrashed = key === crashedKey;

      const content = Option.all({
        environments: AsyncResult.value(environments),
        now: AsyncResult.value(now),
      }).pipe(
        Option.filter(() => shown.isKnown),
        Option.map((around) =>
          InEnvironment(html, {
            env: route.search.env,
            environments: around.environments,
            hrefOf: (env) => hrefOf(route, env),
            none: () => {
              const { lead, listTitle } = texts(i18n);

              return NoEnvironment(html, {
                i18n,
                lead,
                project,
                title: listTitle,
              });
            },
            page: (environment) =>
              guardedPage(
                html,
                ItemAt(html, {
                  onEmit,
                  props: {
                    ...around,
                    environment,
                    item: Option.getOrUndefined(shown.item),
                    people: shown.people,
                    route,
                    status: shown.itemStatus,
                    user,
                  },
                }),
                { hasCrashed, key, onCrash: Message.CrashedPage({ key }) }
              ),
          })
        ),
        Option.getOrUndefined
      );

      const page = [
        content,
        ConnectionNotice(html, { i18n, isLost: shown.isOld }),
        KeptCurrent(html, {
          newest: version,
          onOutdated: Message.FoundOutdated(),
          shown: item,
        }),
        KeptEnvironments(html, {
          environments,
          onOutdated: Message.FoundOtherEnvironments(),
          places: Option.map(shown.item, (known) => known.environments).pipe(
            Option.getOrUndefined
          ),
        }),
        CheckedDrafts(html, { projectId: project.id, version }),
      ];

      return PageState(html, {
        onEmit: { Retried: () => Message.PressedRetry() },
        props: {
          size: "page",
          status: hasCrashed ? "unknown" : shown.status,
        },
        slots: { page },
      });
    },
  });
};
