import { MemberRowSchema } from "@louver/contracts/list/users/members";
import type { MemberRow } from "@louver/contracts/list/users/members";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { ListWithSearch } from "#dashboard/projects/components/list-with-search.ts";
import { focusRow } from "#dashboard/projects/components/paged-rows.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { ShownMembersSchema } from "#dashboard/projects/queries/project/list-members.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { MemberTable, personName } from "./member-table.ts";

/** Whose role somebody wants to change, with the name that the list shows. */
export const PickedSchema = Schema.Struct({
  name: Schema.String,
  userId: UserIdSchema,
});

const Events = UiSchema.TaggedEnum({
  PickedRole: { ...PickedSchema.fields, role: ProjectRoleSchema },
  PressedRemove: PickedSchema.fields,
  WantedMore: {},
});

const Message = UiSchema.TaggedEnum({
  FocusedMember: { place: Schema.Natural },
  PickedRole: { person: MemberRowSchema, role: ProjectRoleSchema },
  PressedRemove: { person: MemberRowSchema },
  WantedMore: {},
});

const pickedOf = (i18n: Translator, person: MemberRow) => ({
  name: personName(i18n, person),
  userId: person.id,
});

/**
 * The people who can open a project, and the search that the address has. `page` is what the server
 * answered last, and `answer` says whether that is for this address. `PickedRole` and
 * `PressedRemove` come only with `canManage`, and `WantedMore` asks for more rows and can come
 * several times.
 */
export const MemberList = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    firstNew: Schema.optional(Schema.Natural),
  }),
  name: "MemberList",
  props: Schema.Struct({
    answer: AnswerSchema,
    /** Whose role changes at the moment. */
    busyIds: Schema.Array(UserIdSchema),
    canManage: Schema.Boolean,
    /** The id of the heading that names the list. */
    labelledBy: Schema.String,
    /** The role that the person who looks at the list picked for themselves, while they are asked if they mean it. */
    ownRole: Schema.Option(ProjectRoleSchema),
    page: ShownMembersSchema,
    route: AppRoute.subset(["Settings"]),
    /** The person who looks at the list. */
    userId: UserIdSchema,
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    FocusedMember: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusRow),
    PickedRole: (state, { person, role }) =>
      state.emit(
        Events.PickedRole({ ...pickedOf(state.reads.i18n, person), role })
      ),
    PressedRemove: (state, { person }) =>
      state.emit(Events.PressedRemove(pickedOf(state.reads.i18n, person))),
    WantedMore: (state) => state.emit(Events.WantedMore()),
  },
  view: (html, { firstNew }) => {
    const { answer, busyIds, canManage, labelledBy, page, route } = html.props;
    const { ownRole, userId } = html.props;
    const { i18n } = html.reads;
    const { text } = settingsTexts(i18n);

    return ListWithSearch(html, {
      props: {
        answer,
        page,
        hasAlways: false,
        place: { field: "query", route },
        texts: {
          countOf: text("members.countOf", {
            count: page.total,
            shown: i18n.number(page.count),
          }),
          noHits: text("members.noHits", { query: page.question.query }),
          noHitsTitle: text("members.noHitsTitle"),
          search: text("members.search"),
        },
      },
      slots: {
        rows: MemberTable(html, {
          firstNew,
          i18n,
          labelledBy,
          ownRole,
          page,
          userId,
          controls: canManage
            ? {
                isBusy: ({ id }) => Arr.contains(busyIds, id),
                onPick: (person, role) => Message.PickedRole({ person, role }),
                onRemove: (person) => Message.PressedRemove({ person }),
              }
            : undefined,
          onFocus: (place) => Message.FocusedMember({ place }),
          onMore: Message.WantedMore(),
        }),
      },
    });
  },
});
