import { EntityKeySchema } from "@louver/contracts/key";
import { NewNameSchema, nameFromKey } from "@louver/contracts/new-text";
import { NameSchema } from "@louver/contracts/text";
import { Environments } from "@louver/server/environments";
import { Projects } from "@louver/server/projects";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import { findByKey } from "#mcp/find-by-key.ts";
import { Refused, refuse } from "#mcp/refused.ts";

import { project } from "./fields.ts";
import { creates, reads } from "./hints.ts";

const Named = Schema.Struct({ key: EntityKeySchema, name: NameSchema });

const newKey = EntityKeySchema.annotate({
  description:
    'A new key: 1 to 128 letters, digits, dots, underscores or hyphens, for example "web-shop". Nobody can change it later.',
});

const newName = Schema.optionalKey(NewNameSchema).annotateKey({
  description: "The name that people see. Defaults to the key.",
});

const EnvironmentSchema = Schema.Struct({
  ...Named.fields,
  adminsOnly: Schema.Boolean,
});

const ProjectSchema = Schema.Struct({
  ...Named.fields,
  environments: Schema.Array(EnvironmentSchema),
});

const toolkit = Toolkit.make(
  Tool.make("list_projects", {
    description:
      "Lists the projects that you can use, with the environments of each project. Call it first to find the keys that the other tools need. If adminsOnly is true, only admins of the project can change what the environment serves.",
    failure: Refused,
    success: Schema.Struct({ projects: Schema.Array(ProjectSchema) }),
  }).annotateMerge(reads),
  Tool.make("create_project", {
    description:
      "Creates a project with its first environments and no flags. Use it only for a new app or product. To add an environment later, use create_environment. Only an owner can create projects.",
    failure: Refused,
    parameters: Schema.Struct({
      environments: Schema.Struct({ key: newKey, name: newName })
        .pipe(Schema.Array, Schema.optionalKey)
        .annotateKey({
          description:
            'The environments to start with, for example [{"key": "staging"}, {"key": "production"}]. Each needs a key and a name of its own. Without them, the project has no environment.',
        }),
      key: newKey,
      name: newName,
    }),
    success: Named,
  }).annotateMerge(creates),
  Tool.make("create_environment", {
    description:
      'Creates an environment in a project, for example "staging". All flags of the project are off in the new environment. This needs the role "admin".',
    failure: Refused,
    parameters: Schema.Struct({ key: newKey, name: newName, project }),
    success: Named,
  }).annotateMerge(creates)
);

const handlers = toolkit.toLayer(
  Effect.gen(function* () {
    const environments = yield* Environments;
    const projects = yield* Projects;
    const { findProject } = yield* findByKey;

    return toolkit.of({
      list_projects: Effect.fnUntraced(function* () {
        const all = yield* projects.list;

        const found = yield* Effect.forEach(
          all,
          ({ id, key, name }) =>
            environments.list(id).pipe(
              Effect.map((list) => [{ environments: list, key, name }]),
              Effect.catchTag("ProjectNotFound", () => Effect.succeed([]))
            ),
          { concurrency: "unbounded" }
        );

        return { projects: found.flat() };
      }),

      create_project: Effect.fnUntraced(function* ({
        environments: first = [],
        key,
        name = nameFromKey(key),
      }) {
        return yield* projects
          .create({
            environments: Arr.map(first, (environment) => ({
              name: nameFromKey(environment.key),
              ...environment,
            })),
            key,
            name,
          })
          .pipe(Effect.mapError(refuse(key)));
      }),

      create_environment: Effect.fnUntraced(function* ({
        key,
        name = nameFromKey(key),
        project: projectKey,
      }) {
        const { id: projectId } = yield* findProject(projectKey);

        return yield* environments
          .create({ key, name, projectId })
          .pipe(Effect.mapError(refuse(projectKey)));
      }),
    });
  })
);

export const projectTools = McpServer.toolkit(toolkit).pipe(
  Layer.provide(handlers)
);
