import { queryOf } from "@louver/contracts/list/question";
import { PeoplePurposeSchema } from "@louver/contracts/list/users/people";
import type { ProjectSchema } from "@louver/contracts/project/project";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as HashMap from "effect/HashMap";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";

import {
  FilterMenusSchema,
  MenuChangeSchema,
  changedMenus,
  closedMenus,
} from "#dashboard/components/filters/filter-menus.ts";
import {
  loadAgain,
  withoutValue,
} from "#dashboard/components/page-state/load.ts";
import { firstRows } from "#dashboard/projects/queries/paged/rows.ts";
import { FindNames } from "#dashboard/projects/queries/project/find-names.ts";
import { FindPeople } from "#dashboard/projects/queries/project/find-people.ts";
import { AppRoute } from "#dashboard/routes.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { logSearchOf } from "./log-filters.ts";
import type { LogRoute } from "./log-filters.ts";
import { HeardNameSchema, newestNames } from "./person-options.ts";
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
  chosen: Schema.Array(Schema.String),
  gone: Schema.Array(
    Schema.Struct({ id: Schema.String, purpose: PeoplePurposeSchema })
  ),
  known: Schema.Array(
    Schema.Struct({ ...HeardNameSchema.fields, purpose: PeoplePurposeSchema })
  ),
});

const { ToggledMenu, WentBack } = MenuChangeSchema.guards;

const isClosingMenu = (change: typeof MenuChangeSchema.Type) =>
  WentBack(change) || (ToggledMenu(change) && !change.isOpen);

const isOfPage = (
  { purpose }: { readonly purpose: typeof PeoplePurposeSchema.Type },
  props: LogPage["props"]
) => Equal.equals(purpose, purposeOfNames(props));

/** A page of the log with the names that it remembers and the ones that it loads. */
export interface NamedLog extends LogPage {
  readonly model: Pick<typeof ModelSchema.Type, "gone" | "known">;
  readonly queries: Pick<PersonSearch, "insiders" | "names" | "people">;
}

const ofPage = ({
  model: { gone, known },
  props,
  queries: { people },
}: NamedLog) => {
  const isForOther = people.pipe(
    AsyncResult.value,
    Option.exists(
      ({ question }) => !Equal.equals(question.purpose, purposeAt(props))
    )
  );

  return {
    gone: Arr.flatMap(gone, (one) => (isOfPage(one, props) ? [one.id] : [])),
    known: Arr.filter(known, (heard) => isOfPage(heard, props)),
    people: isForOther ? withoutValue(people) : people,
  };
};

const remembered = (state: NamedLog) => {
  const { insiders, names } = state.queries;
  const { known, people } = ofPage(state);
  const purpose = purposeOfNames(state.props);

  return newestNames({ insiders, known, names, people }).pipe(
    HashMap.toValues,
    Arr.map((person) => ({ ...person, purpose }))
  );
};

/** Loads the names of the picked people and the people that the filter found again. */
export const RefreshPeople = loadAgain(
  "audit-log/RefreshPeople",
  FindNames,
  FindPeople
);

/**
 * The menus of the filters of the log, for the component of its page. The filter for people asks for the
 * first ones once it opens, and for others as the person types. The address has only the ids of the
 * picked people, so their names load with the page. Use `heard` after every answer with names, so the
 * page remembers them. `ofPage` has what belongs to the log that the page shows: the names that are `known`,
 * who is `gone`, because an answer did not know them, and the `people` whom the search found.
 */
export const logMenus = {
  change: (
    {
      model,
      props,
    }: LogPage & {
      readonly model: typeof ModelSchema.Type;
    },
    change: typeof MenuChangeSchema.Type
  ) => ({
    ...model,
    ...changedMenus(model, change),
    chosen: isClosingMenu(change)
      ? model.chosen
      : logSearchOf(props.route).person,
  }),
  heard: (state: NamedLog) => {
    const { names } = state.queries;
    const { gone } = state.model;
    const known = remembered(state);

    if (!AsyncResult.isSuccess(names)) {
      return { gone, known };
    }

    const answered = Arr.map(names.value, ({ id }) => id);
    const purpose = purposeOfNames(state.props);

    const missing = Arr.map(
      Arr.difference(logSearchOf(state.props.route).person, answered),
      (id) => ({ id, purpose })
    );

    return { known, gone: Arr.union(gone, missing) };
  },
  init: { ...closedMenus, chosen: [], gone: [], known: [] },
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
          ? { ids: chosen, purpose }
          : undefined;
      },
      onChange: onNames,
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
      dropPrevious: true,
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
      onChange: onNames,
      query: FindPeople,
    },
  }),
  ofPage,
};
