import type { ProjectId } from "@louver/contracts/id";
import type { Forbidden } from "@louver/contracts/project/access";
import type {
  MemberRefSchema,
  MemberSchema,
  RoleOfUserSchema,
} from "@louver/contracts/project/member";
import {
  AlreadyMember,
  MemberNotFound,
} from "@louver/contracts/project/member";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { UserId, UserNotFound } from "@louver/contracts/user/user";
import { Database } from "@louver/db/database";
import { and, eq } from "drizzle-orm";
import * as Arr from "effect/Array";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { Audit, events } from "#server/audit/audit.ts";

import type { ProjectRoles } from "./access.ts";
import { requireVisible } from "./access.ts";
import { ProjectRows } from "./rows.ts";

/** Makes sure that a user exists and stays until the transaction ends. By default, Louver accepts every id, because apps can have their own users. */
export const HoldUser = Context.Reference<
  (userId: UserId) => Effect.Effect<void, UserNotFound>
>("@louver/server/project/members/HoldUser", {
  defaultValue: () => () => Effect.void,
});

type SetRefused = Forbidden | ProjectNotFound | UserNotFound;

/** Manages the members of projects and their roles. */
export class Members extends Context.Service<
  Members,
  {
    readonly list: (
      projectId: ProjectId
    ) => Effect.Effect<readonly (typeof MemberSchema.Type)[], ProjectNotFound>;
    /** Adds a member with their first role. It fails with `AlreadyMember` and changes nothing if they have one, and with `UserNotFound` only if Louver manages the users. */
    readonly add: (
      member: typeof MemberSchema.Type
    ) => Effect.Effect<typeof MemberSchema.Type, AlreadyMember | SetRefused>;
    /** Adds a member or changes the role. It fails with `UserNotFound` only if Louver manages the users. */
    readonly set: (
      member: typeof MemberSchema.Type
    ) => Effect.Effect<typeof MemberSchema.Type, SetRefused>;
    readonly remove: (
      member: typeof MemberRefSchema.Type
    ) => Effect.Effect<void, Forbidden | MemberNotFound | ProjectNotFound>;
    /** The role that a user got in a project. It is missing if the caller is an owner and the user is no member. */
    readonly roleOf: (
      member: typeof MemberRefSchema.Type
    ) => Effect.Effect<typeof RoleOfUserSchema.Type, ProjectNotFound>;
    /** Removes a user from all projects. */
    readonly removeUser: (userId: UserId) => Effect.Effect<void>;
    readonly rolesOf: (userId: UserId) => Effect.Effect<ProjectRoles>;
  }
>()("@louver/server/project/members") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const db = yield* Database;
      const audit = yield* Audit;
      const { writeProject } = yield* ProjectRows;
      const { members } = db.tables;

      const isMember = ({ projectId, userId }: typeof MemberRefSchema.Type) =>
        and(eq(members.projectId, projectId), eq(members.userId, userId));

      return Members.of({
        list: Effect.fn("Members.list")(function* (projectId) {
          yield* requireVisible(projectId);

          return yield* db
            .select()
            .from(members)
            .where(eq(members.projectId, projectId))
            .orderBy(members.userId)
            .pipe(Effect.orDie);
        }),

        add: Effect.fn("Members.add")((member) =>
          writeProject(
            member.projectId,
            "admin",
            Effect.gen(function* () {
              const holdUser = yield* HoldUser;

              yield* holdUser(member.userId);

              const [known] = yield* db
                .select({ role: members.role })
                .from(members)
                .where(isMember(member));

              if (known !== undefined) {
                return yield* new AlreadyMember(known);
              }

              yield* db.insert(members).values(member);

              yield* audit.record(events["member.set"].make(member));

              return member;
            })
          )
        ),

        set: Effect.fn("Members.set")((member) =>
          writeProject(
            member.projectId,
            "admin",
            Effect.gen(function* () {
              const { role, userId } = member;
              const holdUser = yield* HoldUser;

              yield* holdUser(userId);

              yield* db
                .insert(members)
                .values(member)
                .onConflictDoUpdate({
                  set: { role },
                  target: [members.projectId, members.userId],
                });

              yield* audit.record(events["member.set"].make(member));

              return member;
            })
          )
        ),

        remove: Effect.fn("Members.remove")((member) =>
          writeProject(
            member.projectId,
            "admin",
            Effect.gen(function* () {
              const removed = yield* db
                .delete(members)
                .where(isMember(member))
                .returning();

              if (removed.length === 0) {
                return yield* new MemberNotFound({ userId: member.userId });
              }

              return yield* audit.record(events["member.removed"].make(member));
            })
          )
        ),

        removeUser: Effect.fn("Members.removeUser")((userId) =>
          db
            .delete(members)
            .where(eq(members.userId, userId))
            .pipe(Effect.orDie, Effect.asVoid)
        ),

        roleOf: Effect.fn("Members.roleOf")(function* (member) {
          yield* requireVisible(member.projectId);

          const [known] = yield* db
            .select({ role: members.role })
            .from(members)
            .where(isMember(member))
            .pipe(Effect.orDie);

          return { ...known, userId: member.userId };
        }),

        rolesOf: (userId) =>
          db
            .select({ projectId: members.projectId, role: members.role })
            .from(members)
            .where(eq(members.userId, userId))
            .pipe(
              Effect.map(
                (rows) =>
                  new Map(
                    Arr.map(rows, ({ projectId, role }) => [projectId, role])
                  )
              ),
              Effect.orDie
            ),
      });
    })
  ).pipe(Layer.provide(ProjectRows.layer));
}
