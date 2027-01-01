import { isSearch } from "@louver/contracts/list/search";
import { MemberRowSchema } from "@louver/contracts/list/users/members";
import type { MemberRow } from "@louver/contracts/list/users/members";
import { ProjectRoleSchema } from "@louver/contracts/project/access";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { typeSearch } from "#dashboard/components/filters/list-search.ts";
import {
  NoHits,
  SearchedRows,
} from "#dashboard/components/filters/searched-rows.ts";
import { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import { ShownMembersSchema } from "#dashboard/projects/queries/project/list-members.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { settingsTexts } from "#dashboard/texts/areas/settings/settings-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { MemberTable, focusMember, personName } from "./member-table.ts";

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
  TypedQuery: { query: Schema.String },
  WantedMore: {},
});

const SearchInput = Html.ref("MemberSearch", "input");

const pickedOf = (i18n: Translator, person: MemberRow) => ({
  name: personName(i18n, person),
  userId: person.id,
});

const mostWithoutSearch = 10;

/** Whether a list of so many members has a search and says how long it is. A person sees all of a shorter one at once. */
export const isLongList = (total: number) => total > mostWithoutSearch;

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
    hasSearched: Schema.Boolean,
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
  init: () => ({ hasSearched: false }),
  update: {
    FocusedMember: (state, { place }) =>
      state.evolve({ firstNew: place }).run(focusMember),
    PickedRole: (state, { person, role }) =>
      state.emit(
        Events.PickedRole({ ...pickedOf(state.reads.i18n, person), role })
      ),
    PressedRemove: (state, { person }) =>
      state.emit(Events.PressedRemove(pickedOf(state.reads.i18n, person))),
    TypedQuery: (state, { query }) =>
      state
        .evolve({ hasSearched: true })
        .run(...typeSearch(state.props.route, query, SearchInput)),
    WantedMore: (state) => state.emit(Events.WantedMore()),
  },
  view: (html, { firstNew, hasSearched }) => {
    const { answer, busyIds, canManage, labelledBy, page, route } = html.props;
    const { ownRole, userId } = html.props;
    const { i18n } = html.reads;
    const { text } = settingsTexts(i18n);
    const { count, question, total } = page;
    const { query } = route.search;

    const isSearchable = hasSearched || isLongList(total) || query !== "";

    return html.div.children(
      ...SearchedRows(html, {
        answer,
        rows:
          count === 0
            ? NoHits(html, {
                i18n,
                lead: text("members.noHits", { query: question.query }),
                onClear: Message.TypedQuery({ query: "" }),
                title: text("members.noHitsTitle"),
              })
            : MemberTable(html, {
                firstNew,
                i18n,
                labelledBy,
                ownRole,
                page,
                userId,
                controls: canManage
                  ? {
                      isBusy: ({ id }) => Arr.contains(busyIds, id),
                      onPick: (person, role) =>
                        Message.PickedRole({ person, role }),
                      onRemove: (person) => Message.PressedRemove({ person }),
                    }
                  : undefined,
                onFocus: (place) => Message.FocusedMember({ place }),
                onMore: Message.WantedMore(),
              }),
        search: isSearchable
          ? {
              i18n,
              label: text("members.search"),
              onUpdate: (typed) => Message.TypedQuery({ query: typed }),
              ref: SearchInput,
              value: query,
            }
          : undefined,
        status: isSearch(question.query)
          ? text("members.countOf", {
              count: total,
              shown: i18n.number(count),
            })
          : undefined,
      })
    );
  },
});
