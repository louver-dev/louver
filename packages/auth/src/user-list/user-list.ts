import { SameSchema } from "@louver/contracts/list/answer";
import type { SearchQuestionSchema } from "@louver/contracts/list/question";
import { UserPageSchema } from "@louver/contracts/list/users/answer";
import { userRowOf, usersFor } from "@louver/contracts/list/users/page";
import type { Forbidden } from "@louver/contracts/project/access";
import type { UserId } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { requireOwner } from "@louver/server/access";
import { digestMaker } from "@louver/server/digest";
import { shareReads } from "@louver/server/share-reads";
import { eq, inArray } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { AuthTables } from "#auth/auth-tables.ts";
import { UserWrites, userColumns } from "#auth/user/writes.ts";

const mostIdsInQuery = 100;

const ShownSchema = Schema.Struct(
  Struct.omit(UserPageSchema.fields, ["_tag", "digest"])
);

/** Answers what owners want to see of all users. */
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
  }
>()("@louver/auth/user-list/user-list/UserList") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const { users } = yield* AuthTables;
      const { canSignIn } = yield* UserWrites;
      const { members, projects } = db.tables;

      const digestOf = (yield* digestMaker)(ShownSchema);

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

      return UserList.of({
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
