import type { ProjectId } from "@louver/contracts/id";
import { SameSchema } from "@louver/contracts/list/answer";
import { MemberPageSchema } from "@louver/contracts/list/users/members";
import type { MembersQuestionSchema } from "@louver/contracts/list/users/members";
import { membersFor } from "@louver/contracts/list/users/page";
import type { ProjectRole } from "@louver/contracts/project/access";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { requireVisible } from "@louver/server/access";
import { digestMaker } from "@louver/server/digest";
import { and, eq, isNotNull, isNull, or } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";

const ShownSchema = Schema.Struct(
  Struct.omit(MemberPageSchema.fields, ["_tag", "digest"])
);

/** Knows who can open a project: its members and all owners. Everybody who can open it too may ask. */
export class ProjectPeople extends Context.Service<
  ProjectPeople,
  {
    /** The first `rows` of the people who fit the search. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: typeof MembersQuestionSchema.Type & {
        readonly known?: string;
        readonly rows: number;
      }
    ) => Effect.Effect<
      typeof MemberPageSchema.Type | typeof SameSchema.Type,
      ProjectNotFound
    >;
    /** All of them who have an account, from the oldest account to the newest. An owner has the role `owner`, because they can do everything. */
    readonly roles: (projectId: ProjectId) => Effect.Effect<
      readonly {
        readonly id: UserId;
        readonly name: string;
        readonly role: ProjectRole | "owner";
      }[],
      ProjectNotFound
    >;
  }
>()("@louver/auth/user-list/project-people/ProjectPeople") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { users } = yield* AuthTables;
      const { members } = db.tables;
      const makeDigest = yield* digestMaker;
      const digestOf = makeDigest(ShownSchema);

      const goneFrom = (projectId: ProjectId) =>
        db
          .select({ id: members.userId, role: members.role })
          .from(members)
          .leftJoin(users, eq(users.id, members.userId))
          .where(and(eq(members.projectId, projectId), isNull(users.id)));

      const peopleIn = (projectId: ProjectId) =>
        db
          .select({
            ...Struct.pick(users, ["email", "id", "name", "owner"]),
            role: members.role,
          })
          .from(users)
          .leftJoin(
            members,
            and(eq(members.userId, users.id), eq(members.projectId, projectId))
          )
          .where(or(users.owner, isNotNull(members.role)))
          .orderBy(users.createdAt, users.id);

      return ProjectPeople.of({
        page: Effect.fn("ProjectPeople.page")(function* ({
          known,
          projectId,
          ...question
        }) {
          const ownRole = yield* requireVisible(projectId);

          const [people, gone, userCount] = yield* Effect.orDie(
            Effect.all(
              [
                peopleIn(projectId),
                goneFrom(projectId),
                ownRole === "admin" ? db.$count(users) : Effect.undefined,
              ],
              { concurrency: "unbounded" }
            )
          );

          const found = membersFor(people, gone, question);

          const shown =
            userCount === undefined
              ? found
              : { ...found, isEverybodyHere: userCount === people.length };

          const digest = yield* digestOf(shown);

          return digest === known
            ? SameSchema.make({})
            : MemberPageSchema.make({ ...shown, digest });
        }),

        roles: Effect.fn("ProjectPeople.roles")(function* (projectId) {
          yield* requireVisible(projectId);

          const found = yield* Effect.orDie(peopleIn(projectId));

          return Arr.flatMap(found, ({ id, name, owner, role }) => {
            const known = owner ? ("owner" as const) : role;

            return known === null ? [] : [{ id, name, role: known }];
          });
        }),
      });
    })
  ).pipe(Layer.provide([AuthTables.layer, Digest.layerWebCrypto]));
}
