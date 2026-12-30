import type { ProjectId } from "@louver/contracts/id";
import { UserIdSchema } from "@louver/contracts/user/user";
import { Management } from "@louver/effect/management";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { findByKeyIn } from "#mcp/find-by-key.ts";
import { Refused } from "#mcp/refused.ts";

import { project } from "./fields.ts";
import { reads } from "./hints.ts";

const RoleSchema = Schema.Literals(["admin", "editor", "owner", "viewer"]);

/** A user who can see a project. */
export interface Member {
  /** The id of the user, the same as in `authenticate`. */
  readonly id: string;
  /** The name that people know the user by. */
  readonly name?: string;
  /** The role in the project, or `owner` for a user who can do everything. */
  readonly role: typeof RoleSchema.Type;
}

/** Finds the users who can see a project. */
export type MembersOf = (
  projectId: ProjectId
) => Effect.Effect<readonly Member[]>;

const toolkit = Toolkit.make(
  Tool.make("list_members", {
    description:
      "Lists the users who can see a project, with the role of each. A viewer only reads. An editor also changes flags and segments. An admin also manages environments, SDK keys and members. An owner can do everything in all projects. Use it to find out whom to ask, or whose id to pass as maintainerId. No tool can change a role. People do that in Louver or in the app.",
    failure: Refused,
    parameters: Schema.Struct({ project }),
    success: Schema.Struct({
      members: Schema.Array(
        Schema.Struct({
          name: Schema.optionalKey(Schema.String),
          role: RoleSchema,
          userId: UserIdSchema,
        })
      ),
    }),
  }).annotateMerge(reads)
);

/**
 * The tool that tells an assistant who can see a project.
 *
 * @param membersOf - Finds the users of a project.
 * @returns A layer that adds the tool to the server.
 * @stability unstable
 */
export const memberTools = (membersOf: MembersOf) =>
  McpServer.toolkit(toolkit).pipe(
    Layer.provide(
      toolkit.toLayer(
        Effect.gen(function* () {
          const management = yield* Management;
          const { findProject } = findByKeyIn(management);

          return toolkit.of({
            list_members: Effect.fnUntraced(function* ({ project: key }) {
              const { id: projectId } = yield* findProject(key);
              const members = yield* membersOf(projectId);

              return {
                members: Arr.map(members, ({ id, ...member }) => ({
                  ...member,
                  userId: UserIdSchema.make(id),
                })),
              };
            }),
          });
        })
      )
    )
  );
