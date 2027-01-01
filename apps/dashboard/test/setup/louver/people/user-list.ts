import { SameSchema } from "@louver/contracts/list/answer";
import type { SearchQuestionSchema } from "@louver/contracts/list/question";
import { UserPageSchema } from "@louver/contracts/list/users/answer";
import { MemberPageSchema } from "@louver/contracts/list/users/members";
import type { MembersQuestionSchema } from "@louver/contracts/list/users/members";
import {
  canBeFound,
  membersFor,
  peopleFor,
  userRowOf,
  usersFor,
} from "@louver/contracts/list/users/page";
import {
  PeoplePageSchema,
  PeoplePurposeSchema,
} from "@louver/contracts/list/users/people";
import type { PeopleQuestionSchema } from "@louver/contracts/list/users/people";
import { Forbidden } from "@louver/contracts/project/access";
import type { MemberSchema } from "@louver/contracts/project/member";
import { ProjectNotFound } from "@louver/contracts/project/project";
import type { ProjectSchema } from "@louver/contracts/project/project";
import { CurrentUser } from "@louver/rpc/current-user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";

import type { PeopleStart } from "./people.ts";

/** What a caller has of a list, and how much of it they want. */
export interface Asked {
  readonly known?: string | undefined;
  readonly rows: number;
}

/** The users, and which of them are members of a project. */
export interface Team {
  readonly start: Pick<PeopleStart, "outsider">;
  readonly everybody: Effect.Effect<Parameters<typeof usersFor>[0]>;
  readonly members: Effect.Effect<readonly (typeof MemberSchema.Type)[]>;
}

const { LogOfInstallation, LogOfProject } = PeoplePurposeSchema.guards;

const peopleIn = Effect.fnUntraced(function* (
  team: Team,
  purpose: typeof PeoplePurposeSchema.Type
) {
  const { owner } = yield* CurrentUser;
  const everybody = yield* team.everybody;
  const members = yield* team.members;

  if (LogOfInstallation(purpose)) {
    return yield* owner
      ? Effect.succeed({ everybody, inProject: new Set<string>() })
      : new Forbidden({ needs: "owner" });
  }

  const ids = LogOfProject(purpose)
    ? Arr.flatMap(everybody, ({ id }) =>
        id === team.start.outsider ? [] : [id]
      )
    : Arr.flatMap(members, ({ projectId, userId }) =>
        purpose.projectId === projectId ? [userId] : []
      );

  return { everybody, inProject: new Set<string>(ids) };
});

/** Answers the list of all users, for owners, and the search for people. Everybody but the `outsider` has changed something in every project. */
export const userListHandlers = <E, R>(
  options: Team & {
    readonly projects: Effect.Effect<
      readonly (typeof ProjectSchema.Type)[],
      E,
      R
    >;
  }
) => ({
  "users.find": Effect.fnUntraced(function* ({
    known,
    ...question
  }: typeof PeopleQuestionSchema.Type & Asked) {
    const team = yield* peopleIn(options, question.purpose);
    const found = peopleFor(team.everybody, team.inProject, question);
    const digest = String(Hash.hash(found));

    return digest === known
      ? SameSchema.make({})
      : PeoplePageSchema.make({ ...found, digest });
  }),
  "users.names": Effect.fnUntraced(function* ({
    ids,
    purpose,
  }: Pick<typeof PeopleQuestionSchema.Type, "purpose"> & {
    readonly ids: readonly string[];
  }) {
    const { everybody, inProject } = yield* peopleIn(options, purpose);

    return Arr.filter(
      Arr.filter(everybody, canBeFound(purpose, inProject)),
      ({ id }) => Arr.contains(ids, id)
    );
  }),
  "users.ofProject": Effect.fnUntraced(function* ({
    known,
    projectId,
    ...question
  }: typeof MembersQuestionSchema.Type & Asked) {
    const { id, owner } = yield* CurrentUser;
    const everybody = yield* options.everybody;
    const members = yield* options.members;

    const team = Arr.flatMap(members, (member) =>
      member.projectId === projectId
        ? [{ id: member.userId, role: member.role }]
        : []
    );

    const roles = new Map(Arr.map(team, (one) => [one.id, one.role]));
    const ownRole = owner ? "admin" : roles.get(id);

    if (ownRole === undefined) {
      return yield* new ProjectNotFound({ projectId });
    }

    const people = Arr.filter(
      Arr.map(everybody, (person) => ({
        ...person,
        role: roles.get(person.id) ?? null,
      })),
      (person) => person.owner || person.role !== null
    );

    const gone = Arr.filter(team, (one) =>
      Arr.every(everybody, (person) => person.id !== one.id)
    );

    const found = membersFor(people, gone, question);

    const shown =
      ownRole === "admin"
        ? { ...found, isEverybodyHere: people.length === everybody.length }
        : found;

    const digest = String(Hash.hash(shown));

    return digest === known
      ? SameSchema.make({})
      : MemberPageSchema.make({ ...shown, digest });
  }),
  "users.page": Effect.fnUntraced(function* ({
    known,
    ...question
  }: typeof SearchQuestionSchema.Type & Asked) {
    const { owner } = yield* CurrentUser;

    if (!owner) {
      return yield* new Forbidden({ needs: "owner" });
    }

    const everybody = yield* options.everybody;
    const members = yield* options.members;
    const projects = yield* options.projects;

    const { people, ...about } = usersFor(everybody, question);

    const roles = Arr.flatMap(projects, ({ id, name }) =>
      Arr.map(
        Arr.filter(members, ({ projectId }) => projectId === id),
        ({ role, userId }) => ({ project: name, role, userId })
      )
    );

    const rows = Arr.map(people, (person) =>
      userRowOf(
        person,
        Arr.filter(roles, ({ userId }) => userId === person.id)
      )
    );

    const digest = String(Hash.hash({ ...about, rows }));

    return digest === known
      ? SameSchema.make({})
      : UserPageSchema.make({ ...about, digest, rows });
  }),
});
