import { KeyTaken } from "@louver/contracts/key";
import { Forbidden } from "@louver/contracts/project/access";
import { EnvironmentSchema } from "@louver/contracts/project/environment";
import {
  ProjectNotFound,
  ProjectSchema,
} from "@louver/contracts/project/project";
import { NameSchema } from "@louver/contracts/text";
import { Unauthorized } from "@louver/contracts/user/unauthorized";
import type { UserSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { bakery, kiosk } from "../kiosk.ts";

const projectId = ProjectSchema.fields.id;

export const projectCalls = RpcGroup.make(
  Rpc.make("projects.create", {
    error: Schema.Union([Forbidden, KeyTaken, Unauthorized]),
    payload: {
      ...Struct.pick(ProjectSchema.fields, ["key", "name"]),
      environments: Schema.Array(
        EnvironmentSchema.mapFields(Struct.pick(["key", "name"]))
      ),
    },
    success: ProjectSchema,
  }),
  Rpc.make("projects.delete", { error: Forbidden, payload: { projectId } }),
  Rpc.make("projects.list", {
    error: Unauthorized,
    success: Schema.Array(ProjectSchema),
  }),
  Rpc.make("projects.rename", {
    error: Schema.Union([Forbidden, ProjectNotFound]),
    payload: { name: NameSchema, projectId },
    success: ProjectSchema,
  })
);

/** The projects that the user sees. */
export const startProjects = Effect.fnUntraced(function* (
  start: readonly (typeof ProjectSchema.Type)[],
  options: {
    /** Fails if the server refuses to change a project. */
    readonly allowed: Effect.Effect<void, Forbidden>;
    /** Whether the user sees projects at all. */
    readonly isInside: (user: typeof UserSchema.Type) => Effect.Effect<boolean>;
    /** Gives the user of a request, or fails without a session. */
    readonly signedIn: (
      cookies?: string
    ) => Effect.Effect<typeof UserSchema.Type, Unauthorized>;
  }
) {
  const { allowed, isInside, signedIn } = options;
  const projects = yield* Ref.make(start);

  return projectCalls.toLayer({
    "projects.create": Effect.fnUntraced(function* (
      { key, name },
      { headers }
    ) {
      yield* signedIn(headers["cookie"]);

      if (key === kiosk.key && name !== kiosk.name) {
        return yield* new KeyTaken();
      }

      const project = key === kiosk.key ? kiosk : { ...bakery, key, name };

      yield* Ref.update(projects, Arr.append(project));

      return project;
    }),
    "projects.delete": Effect.fnUntraced(function* (gone) {
      yield* allowed;

      yield* Ref.update(
        projects,
        Arr.filter(({ id }) => id !== gone.projectId)
      );
    }),
    "projects.list": Effect.fnUntraced(function* (_payload, { headers }) {
      const user = yield* signedIn(headers["cookie"]);

      return (yield* isInside(user)) ? yield* Ref.get(projects) : [];
    }),
    "projects.rename": Effect.fnUntraced(function* ({ name, ...renamed }) {
      yield* allowed;

      const all = yield* Ref.updateAndGet(
        projects,
        Arr.map((project) =>
          project.id === renamed.projectId ? { ...project, name } : project
        )
      );

      return yield* Arr.findFirst(
        all,
        ({ id }) => id === renamed.projectId
      ).pipe(
        Effect.fromOption,
        Effect.mapError(() => new ProjectNotFound(renamed))
      );
    }),
  });
});
