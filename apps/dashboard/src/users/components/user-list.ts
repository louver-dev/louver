import { UserRowSchema } from "@louver/contracts/list/users/answer";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { oneOpen } from "#dashboard/components/page-state/one-open.ts";
import { ListWithSearch } from "#dashboard/projects/components/list-with-search.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { ShownUsersSchema } from "#dashboard/projects/queries/project/list-users.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { UserActionSchema, UserTable, focusNextUser } from "./user-table.ts";

const pickedAction = { action: UserActionSchema, user: UserRowSchema };

const Events = UiSchema.TaggedEnum({
  PickedAction: pickedAction,
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  FocusedUser: { place: Schema.Natural },
  PickedAction: pickedAction,
  ToggledMenu: { isOpen: Schema.Boolean, userId: UserIdSchema },
  WantedMore: {},
});

/**
 * The search that the address has, and the users that it finds. `page` is what the server answered
 * last, and `answer` says whether that is for this address. `PickedAction` comes from the menu of a
 * user, and `WantedMore` asks for more rows and can come several times.
 */
export const UserList = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    firstNew: Schema.optional(Schema.Natural),
    openMenu: Schema.Option(UserIdSchema),
  }),
  name: "UserList",
  props: Schema.Struct({
    answer: AnswerSchema,
    /** The id of the heading that names the list. */
    labelledBy: Schema.String,
    ownId: UserIdSchema,
    page: ShownUsersSchema,
    route: AppRoute.subset(["Users"]),
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ openMenu: Option.none() }),
  update: {
    FocusedUser: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusNextUser),
    PickedAction: (state, picked) => state.emit(Events.PickedAction(picked)),
    WantedMore: (state) => state.emit(Events.WantedMore()),
    ToggledMenu: (state, { isOpen, userId }) =>
      state.evolve({ openMenu: oneOpen(userId, isOpen) }),
  },
  view: (html, { firstNew, openMenu }) => {
    const { answer, labelledBy, ownId, page, route } = html.props;
    const { i18n } = html.reads;
    const { text } = usersTexts(i18n);

    return ListWithSearch(html, {
      props: {
        answer,
        page,
        hasAlways: true,
        place: { field: "query", route },
        texts: {
          countOf: text("list.countOf", {
            count: page.total,
            shown: i18n.number(page.count),
          }),
          noHits: text("list.noHits", { query: page.question.query }),
          noHitsTitle: text("list.noHitsTitle"),
          search: text("list.search"),
        },
      },
      slots: {
        rows: UserTable(html, {
          firstNew,
          i18n,
          labelledBy,
          ownId,
          page,
          onFocus: (place) => Message.FocusedUser({ place }),
          onMore: Message.WantedMore(),
          onPick: (action, user) => Message.PickedAction({ action, user }),
          onToggle: (userId, isOpen) => Message.ToggledMenu({ isOpen, userId }),
          openId: Option.getOrUndefined(openMenu),
        }),
      },
    });
  },
});
