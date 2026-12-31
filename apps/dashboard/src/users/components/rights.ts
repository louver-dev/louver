import { ProjectRoleSchema } from "@louver/contracts/project/access";
import type { ListedUserSchema } from "@louver/contracts/user/listed-user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Query from "effect/ui/Query";

import { ListAllMembers } from "#dashboard/projects/queries/project/list-all-members.ts";
import { ListProjects } from "#dashboard/projects/queries/project/list-projects.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const mostShown = 3;

/** What `rightsOf` needs, for the `queries` of a component. */
export const rightsQueries = {
  members: { args: () => ({}), query: ListAllMembers },
  projects: { args: () => ({}), query: ListProjects },
};

const rolesIn = (
  i18n: Translator,
  projects: Query.Success<typeof ListProjects>,
  own: Query.Success<typeof ListAllMembers>
) =>
  Arr.flatMap(Arr.reverse(ProjectRoleSchema.literals), (role) => {
    const ids = Arr.flatMap(own, (member) =>
      member.role === role ? [member.projectId] : []
    );

    return Arr.flatMap(projects, ({ id, name }) =>
      Arr.contains(ids, id)
        ? [usersTexts(i18n).text(`roleIn.${role}`, { project: name })]
        : []
    );
  });

/** Says what each user may do, the strongest role first. A user with many roles gets the first ones and the number of the others. */
export const rightsOf = (
  i18n: Translator,
  loaded: {
    readonly members: Query.Result<typeof ListAllMembers>;
    readonly projects: Query.Result<typeof ListProjects>;
  }
) => {
  const texts = usersTexts(i18n);

  const known = Option.all({
    members: AsyncResult.value(loaded.members),
    projects: AsyncResult.value(loaded.projects),
  });

  return ({ id, owner }: typeof ListedUserSchema.Type) => {
    if (owner) {
      return texts.text("owner");
    }

    if (Option.isNone(known)) {
      return texts.text("perProject");
    }

    const { members, projects } = known.value;

    const roles = rolesIn(
      i18n,
      projects,
      Arr.filter(members, ({ userId }) => userId === id)
    );

    if (Arr.isArrayEmpty(roles)) {
      return texts.text("noProject");
    }

    const shown =
      roles.length > mostShown ? Arr.take(roles, mostShown - 1) : roles;

    const count = roles.length - shown.length;

    return Arr.join(
      count > 0 ? [...shown, texts.text("moreRoles", { count })] : shown,
      ", "
    );
  };
};
