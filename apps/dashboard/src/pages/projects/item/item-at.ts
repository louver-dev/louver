import { FlagIdSchema } from "@louver/contracts/id";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import { SegmentIdSchema } from "@louver/contracts/segment/id";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";
import type * as View from "effect/ui/View";

import { guardedSection } from "#dashboard/components/page-state/guarded-section.ts";
import { LoadStatusSchema } from "#dashboard/components/page-state/load.ts";
import { Drafts, DraftsMessage } from "#dashboard/flag-config/drafts/drafts.ts";
import { ItemRoute } from "#dashboard/flag-config/page-address.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { MissingItem } from "./missing-item.ts";
import { NotFound } from "./not-found.ts";

const ItemIdSchema = Schema.Union([FlagIdSchema, SegmentIdSchema]);

const AroundSchema = Schema.Struct({
  environment: EnvironmentSchema,
  environments: Schema.Array(EnvironmentSchema),
  now: Schema.Date,
  people: MentionedPeopleSchema,
  user: UserSchema,
});

/** Something that a person can delete, such as a flag. */
export interface ItemWithId {
  readonly id: typeof ItemIdSchema.Type;
}

/** What only one kind of thing has on its page, such as a flag. */
export interface ItemParts<Item, ItemText, Route, R, R2> {
  /** What the button says that asks before the deletion. */
  readonly deleteText: (i18n: Translator) => string;
  readonly item: Schema.Codec<Item, ItemText>;
  /** The question before the deletion. It stays on the page while the thing goes, because a component that goes away cannot say how its request ended. */
  readonly question: <M>(
    html: Html.H<M>,
    options: {
      readonly onEmit: {
        readonly DeletedItem: (event: ItemWithId) => M;
        readonly RequestedClose: () => M;
      };
      readonly props: {
        readonly environments: readonly (typeof EnvironmentSchema.Type)[];
        readonly isOpen: boolean;
        readonly item: Item;
        readonly route: Route;
      };
    }
  ) => View.Child<M, R>;
  readonly route: Schema.Codec<Route, unknown>;
  /** Shows the thing. The slot `deletion` is for the button that asks before the deletion. */
  readonly view: <M>(
    html: Html.H<M>,
    options: {
      readonly props: typeof AroundSchema.Type & {
        readonly item: Item;
        readonly route: Route;
      };
      readonly slots: { readonly deletion: View.Content<M> };
    }
  ) => View.Child<M, R2>;
}

const listOf = (route: typeof ItemRoute.Type) =>
  ItemRoute.match(route, {
    Flag: ({ params, search }) =>
      AppRoute.Flags({
        params: Struct.pick(params, ["projectKey"]),
        search: Struct.pick(search, ["env"]),
      }),
    Segment: ({ params, search }) =>
      AppRoute.Segments({
        params: Struct.pick(params, ["projectKey"]),
        search: { ...Struct.pick(search, ["env"]), query: "" },
      }),
  });

const Events = UiSchema.TaggedEnum({ DeletedItem: {}, PressedLoad: {} });

/**
 * The thing that the address names, or a page that says that it does not exist. A person who deletes
 * it gets back to the list. The question stays when somebody else is faster, and meanwhile the page
 * does not say that the thing is missing.
 *
 * `PressedLoad` asks for the thing again. `DeletedItem` says that the person deleted it, and that no
 * other one has its key.
 */
export const itemAt = <
  Item extends ItemWithId,
  ItemText,
  Route extends typeof ItemRoute.Type,
  R,
  R2,
>(
  name: string,
  parts: ItemParts<Item, ItemText, Route, R, R2>
) => {
  const { deleteText, item: ItemSchema, question } = parts;

  const Message = UiSchema.TaggedEnum({
    DeletedItem: { id: ItemIdSchema },
    PressedDelete: {},
    PressedLoad: {},
    PressedRetry: {},
    RequestedCloseQuestion: {},
  });

  const start = {
    attempt: 0,
    isAsking: false,
    toDelete: Option.none<Item>(),
  };

  return Html.component({
    name,
    events: Events,
    message: Message,
    model: Schema.Struct({
      attempt: Schema.Natural,
      isAsking: Schema.Boolean,
      toDelete: Schema.Option(ItemSchema),
    }),
    props: Schema.Struct({
      ...AroundSchema.fields,
      item: Schema.optional(ItemSchema),
      route: parts.route,
      status: LoadStatusSchema,
    }),
    reads: { i18n: Texts },
    restore: () => start,
  }).make({
    init: () => start,
    update: {
      DeletedItem: (state, { id }) => {
        const { isAsking, toDelete } = state.model;
        const { item, route } = state.props;
        const next = state.send(Drafts, DraftsMessage.LostSubject({ id }));

        if (item !== undefined && item.id !== id) {
          return next.evolve({
            isAsking:
              isAsking && !Option.exists(toDelete, (asked) => asked.id === id),
          });
        }

        return next
          .emit(Events.DeletedItem())
          .run(Router.push(AppRoute, listOf(route)).pipe(Command.asNoop));
      },
      PressedDelete: (state) =>
        state.evolve({
          isAsking: true,
          toDelete: Option.fromUndefinedOr(state.props.item),
        }),
      PressedLoad: (state) => state.emit(Events.PressedLoad()),
      PressedRetry: (state) => state.evolve({ attempt: Num.increment }),
      RequestedCloseQuestion: (state) => state.evolve({ isAsking: false }),
    },
    view: (html, { attempt, isAsking, toDelete }) => {
      const { item, status, ...props } = html.props;
      const { environment, environments, route } = props;

      const page =
        item === undefined
          ? MissingItem(html, {
              onEmit: { PressedRetry: () => Message.PressedLoad() },
              props: { status },
              slots: {
                missing: NotFound(html, {
                  props: { projectId: environment.projectId, route },
                }),
              },
            })
          : guardedSection(
              html,
              parts.view(html, {
                props: { ...props, item },
                slots: {
                  deletion: Button(html, {
                    isDanger: true,
                    onPress: Message.PressedDelete(),
                    variant: "quiet",
                  }).children(deleteText(html.reads.i18n)),
                },
              }),
              { attempt, onRetry: Message.PressedRetry() }
            );

      return html.div.children(
        isAsking && item === undefined ? false : page,
        Option.match(toDelete, {
          onNone: () => false,
          onSome: (asked) =>
            question(html, {
              onEmit: {
                DeletedItem: ({ id }) => Message.DeletedItem({ id }),
                RequestedClose: () => Message.RequestedCloseQuestion(),
              },
              props: {
                environments,
                route,
                isOpen: isAsking,
                item: item?.id === asked.id ? item : asked,
              },
            }),
        })
      );
    },
  });
};
