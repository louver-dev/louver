import type { ProjectId } from "@louver/contracts/id";
import { SameSchema } from "@louver/contracts/list/answer";
import type { SearchQuestionSchema } from "@louver/contracts/list/question";
import { UserPageSchema } from "@louver/contracts/list/users/answer";
import {
  canBeFound,
  peopleFor,
  userRowOf,
  usersFor,
} from "@louver/contracts/list/users/page";
import {
  PeoplePageSchema,
  PeoplePurposeSchema,
} from "@louver/contracts/list/users/people";
import type { PeopleQuestionSchema } from "@louver/contracts/list/users/people";
import type { Forbidden } from "@louver/contracts/project/access";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { UserIdSchema } from "@louver/contracts/user/user";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import {
  requireOwner,
  requireRole,
  requireVisible,
} from "@louver/server/access";
import { digestMaker } from "@louver/server/digest";
import { shareReads } from "@louver/server/share-reads";
import { and, eq, exists, inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import { UserWrites, userColumns } from "#auth/user/writes.ts";

const mostIdsInQuery = 100;

const isLogOfProject = PeoplePurposeSchema.guards.LogOfProject;

const ShownSchema = Schema.Struct(
  Struct.omit(UserPageSchema.fields, ["_tag", "digest"])
);

const FoundSchema = Schema.Struct(
  Struct.omit(PeoplePageSchema.fields, ["_tag", "digest"])
);

const requireAccess = (purpose: typeof PeoplePurposeSchema.Type) =>
  Match.value(purpose).pipe(
    Match.tag("LogOfInstallation", () => requireOwner),
    Match.tag("LogOfProject", "Maintainer", ({ projectId }) =>
      requireVisible(projectId)
    ),
    Match.tag("NewMember", ({ projectId }) => requireRole(projectId, "admin")),
    Match.exhaustive
  );

/** Searches in all users. */
export class UserList extends Context.Service<
  UserList,
  {
    /** The first `rows` of the users that answer the question, with their roles. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: typeof SearchQuestionSchema.Type & {
        readonly known?: string;
        readonly rows: number;
      }
    ) => Effect.Effect<
      typeof SameSchema.Type | typeof UserPageSchema.Type,
      Forbidden
    >;
    /** The first `rows` of the people who fit the purpose and the text of the question. The purpose decides who may ask, and what the answer has. `known` works as in `page`. */
    readonly find: (
      question: typeof PeopleQuestionSchema.Type & {
        readonly known?: string;
        readonly rows: number;
      }
    ) => Effect.Effect<
      typeof PeoplePageSchema.Type | typeof SameSchema.Type,
      Forbidden | ProjectNotFound
    >;
    /** The names of these people. Whoever `find` cannot find for the same purpose is missing. */
    readonly names: (question: {
      readonly ids: readonly string[];
      readonly purpose: typeof PeoplePurposeSchema.Type;
    }) => Effect.Effect<
      typeof MentionedPeopleSchema.Type,
      Forbidden | ProjectNotFound
    >;
  }
>()("@louver/auth/user-list/user-list/UserList") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { users } = yield* AuthTables;
      const { canSignIn } = yield* UserWrites;
      const { auditEvents, members, projects } = db.tables;

      const makeDigest = yield* digestMaker;
      const digestOf = makeDigest(ShownSchema);
      const digestOfFound = makeDigest(FoundSchema);

      const { latest: everybody } = yield* shareReads(
        db.select({ ...userColumns({ users }), canSignIn }).from(users)
      );

      const rolesOf = Effect.fnUntraced(function* (ids: readonly UserId[]) {
        const found = yield* db
          .select({
            project: projects.name,
            role: members.role,
            userId: members.userId,
          })
          .from(members)
          .innerJoin(projects, eq(projects.id, members.projectId))
          .where(
            ids.length > mostIdsInQuery
              ? undefined
              : inArray(members.userId, ids)
          )
          .orderBy(projects.id);

        return Map.groupBy(found, ({ userId }) => userId);
      });

      const membersOf = (projectId: ProjectId) =>
        db
          .select({ id: members.userId })
          .from(members)
          .where(eq(members.projectId, projectId));

      const actorsOf = (projectId: ProjectId) =>
        db
          .select({ id: users.id })
          .from(users)
          .where(
            exists(
              db
                .select({ id: auditEvents.id })
                .from(auditEvents)
                .where(
                  and(
                    eq(auditEvents.projectId, projectId),
                    eq(auditEvents.actorId, users.id)
                  )
                )
            )
          );

      const peopleIn = Effect.fnUntraced(function* (
        purpose: typeof PeoplePurposeSchema.Type
      ) {
        if (!("projectId" in purpose)) {
          return new Set<string>();
        }

        const { projectId } = purpose;

        const found = yield* Effect.all(
          [
            membersOf(projectId),
            isLogOfProject(purpose) ? actorsOf(projectId) : Effect.succeed([]),
          ],
          { concurrency: "unbounded" }
        );

        return new Set<string>(Arr.map(found.flat(), ({ id }) => id));
      });

      return UserList.of({
        find: Effect.fn("UserList.find")(function* (question) {
          const { purpose } = question;

          yield* requireAccess(purpose);

          const [all, inProject] = yield* Effect.orDie(
            Effect.all([everybody, peopleIn(purpose)], {
              concurrency: "unbounded",
            })
          );

          const found = peopleFor(all, inProject, question);
          const digest = yield* digestOfFound(found);

          return digest === question.known
            ? SameSchema.make({})
            : PeoplePageSchema.make({ ...found, digest });
        }),

        names: Effect.fn("UserList.names")(function* ({ ids, purpose }) {
          yield* requireAccess(purpose);

          const [some, inProject] = yield* Effect.orDie(
            Effect.all(
              [
                db
                  .select(Struct.pick(users, ["id", "name", "owner"]))
                  .from(users)
                  .where(
                    inArray(
                      users.id,
                      Arr.getSomes(
                        Arr.map(ids, (id) => UserIdSchema.makeOption(id))
                      )
                    )
                  ),
                peopleIn(purpose),
              ],
              { concurrency: "unbounded" }
            )
          );

          return Arr.map(
            Arr.filter(some, canBeFound(purpose, inProject)),
            Struct.pick(["id", "name"])
          );
        }),

        page: Effect.fn("UserList.page")(function* (question) {
          yield* requireOwner;

          const all = yield* Effect.orDie(everybody);
          const { people, ...about } = usersFor(all, question);

          const roles = yield* Effect.orDie(
            rolesOf(Arr.map(people, ({ id }) => id))
          );

          const shown = {
            ...about,
            rows: Arr.map(people, (person) =>
              userRowOf(
                person,
                Arr.map(
                  roles.get(person.id) ?? [],
                  Struct.pick(["project", "role"])
                )
              )
            ),
          };

          const digest = yield* digestOf(shown);

          return digest === question.known
            ? SameSchema.make({})
            : UserPageSchema.make({ ...shown, digest });
        }),
      });
    })
  ).pipe(
    Layer.provide(UserWrites.layer),
    Layer.provide([AuthTables.layer, Digest.layerWebCrypto])
  );
}
