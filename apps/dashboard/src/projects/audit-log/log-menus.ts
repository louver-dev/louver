import { queryOf } from "@louver/contracts/list/question";
import { PeoplePurposeSchema } from "@louver/contracts/list/users/people";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import {
  FilterMenusSchema,
  MenuChangeSchema,
  changedMenus,
  closedMenus,
} from "#dashboard/components/filters/filter-menus.ts";
import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { firstRows } from "#dashboard/projects/queries/paged/rows.ts";
import { FindNames } from "#dashboard/projects/queries/project/find-names.ts";
import { FindPeople } from "#dashboard/projects/queries/project/find-people.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { logSearchOf } from "./log-filters.ts";
import type { LogRoute } from "./log-filters.ts";
import { pickedPeople } from "./person-options.ts";
import type { PersonSearch } from "./person-options.ts";

/** A page of the log. */
export interface LogPage {
  readonly props: {
    readonly project: Pick<typeof ProjectSchema.Type, "id"> | undefined;
    readonly route: typeof LogRoute.Type;
    readonly user: Pick<typeof UserSchema.Type, "owner">;
  };
}

const { LogOfInstallation, LogOfProject } = PeoplePurposeSchema.cases;

const isLogOfProject = PeoplePurposeSchema.guards.LogOfProject;

const wholeLog = LogOfInstallation.make({});

const purposeAt = ({ project, route }: Omit<LogPage["props"], "user">) =>
  AppRoute.guards.AuditLog(route) && project !== undefined
    ? LogOfProject.make({ projectId: project.id })
    : wholeLog;

const purposeOfNames = (props: LogPage["props"]) =>
  props.user.owner ? wholeLog : purposeAt(props);

const ModelSchema = Schema.Struct({
  ...FilterMenusSchema.fields,
  chosen: MentionedPeopleSchema,
  gone: Schema.Array(
    Schema.Struct({ id: Schema.String, purpose: PeoplePurposeSchema })
  ),
});

const { ToggledMenu, WentBack } = MenuChangeSchema.guards;

const isClosingMenu = (change: typeof MenuChangeSchema.Type) =>
  WentBack(change) || (ToggledMenu(change) && !change.isOpen);

/** Loads the names of the picked people and the people that the filter found again. */
export const RefreshPeople = loadAgain(
  "audit-log/RefreshPeople",
  FindNames,
  FindPeople
);

/**
 * The menus of the filters of the log, for the component of its page. The filter for people asks for the
 * first ones once it opens, and for others as the person types. The address has only the ids of the
 * picked people, so their names load with the page. Use `heard` after every answer with names. `goneFrom`
 * has the people whom an answer did not know, because what loaded before can still have their names.
 */
export const logMenus = {
  change: (
    state: LogPage & {
      readonly model: typeof ModelSchema.Type;
      readonly queries: Pick<PersonSearch, "names" | "people">;
    },
    change: typeof MenuChangeSchema.Type
  ) => {
    const { chosen, gone } = state.model;
    const { names, people } = state.queries;
    const { person } = logSearchOf(state.props.route);

    return {
      ...changedMenus(state.model, change),
      gone,
      chosen: isClosingMenu(change)
        ? chosen
        : pickedPeople(person, { chosen, names, people }),
    };
  },
  goneFrom: (
    { gone }: Pick<typeof ModelSchema.Type, "gone">,
    props: LogPage["props"]
  ) =>
    Arr.flatMap(gone, ({ id, purpose }) =>
      Equal.equals(purpose, purposeOfNames(props)) ? [id] : []
    ),
  heard: ({
    model: { gone },
    props,
    queries: { names },
  }: LogPage & {
    readonly model: Pick<typeof ModelSchema.Type, "gone">;
    readonly queries: Pick<PersonSearch, "names">;
  }) => {
    if (!AsyncResult.isSuccess(names)) {
      return { gone };
    }

    const known = Arr.map(names.value, ({ id }) => id);
    const purpose = purposeOfNames(props);

    const missing = Arr.map(
      Arr.difference(logSearchOf(props.route).person, known),
      (id) => ({ id, purpose })
    );

    return { gone: Arr.union(gone, missing) };
  },
  init: { ...closedMenus, chosen: [], gone: [] },
  model: ModelSchema,
  queries: <M>(onNames: () => M) => ({
    insiders: {
      args: ({
        model: { chosen },
        props,
      }: LogPage & { readonly model: typeof ModelSchema.Type }) => {
        const purpose = purposeAt(props);

        return props.user.owner &&
          isLogOfProject(purpose) &&
          Arr.isReadonlyArrayNonEmpty(chosen)
          ? { ids: Arr.map(chosen, ({ id }) => id), purpose }
          : undefined;
      },
      query: FindNames,
    },
    names: {
      args: ({ props }: LogPage) => {
        const { person } = logSearchOf(props.route);

        return Arr.isReadonlyArrayEmpty(person)
          ? undefined
          : {
              ids: person,
              purpose: purposeOfNames(props),
            };
      },
      onChange: onNames,
      query: FindNames,
    },
    people: {
      args: ({
        model: { isSheetOpen, looks },
        props,
        reads: { i18n },
      }: LogPage & {
        readonly model: typeof ModelSchema.Type;
        readonly reads: { readonly i18n: Pick<Translator, "language"> };
      }) => {
        const { person: typed } = looks;

        return isSheetOpen || typed !== undefined
          ? {
              question: {
                language: i18n.language,
                purpose: purposeAt(props),
                query: queryOf(typed ?? ""),
              },
              rows: firstRows,
            }
          : undefined;
      },
      query: FindPeople,
    },
  }),
};
