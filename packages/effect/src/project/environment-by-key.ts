import { EntityKeySchema } from "@louver/contracts/key";
import { nameFromKey } from "@louver/contracts/new-text";
import type { EnvironmentRefSchema } from "@louver/contracts/project/environment";
import { NameSchema } from "@louver/contracts/text";
import type { Environments } from "@louver/server/environments";
import type { Projects } from "@louver/server/projects";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

/** The keys of a project and of one of its environments. */
export interface EnvironmentKeys {
  /** For example `staging`. Defaults to `production`. */
  readonly environment: string;
  /** Usually the name of your app. Defaults to `default`. */
  readonly project: string;
}

/**
 * Fills in the keys that an app does not set.
 *
 * @param keys - The keys that the app sets.
 * @returns Both keys.
 */
export const withDefaults = ({
  environment = "production",
  project = "default",
}: Partial<EnvironmentKeys>) => ({ environment, project });

class InvalidKey extends Schema.TaggedError<
  InvalidKey,
  { readonly brand: unique symbol }
>()("InvalidKey", {
  setting: Schema.Literals(["environment", "project"]),
  value: Schema.String,
}) {
  override get message() {
    return `The ${this.setting} "${this.value}" is not valid. Use 1 to 128 letters, digits, dots, underscores or hyphens, and start with a letter or a digit`;
  }
}

const decodeKey = Schema.decodeEffect(EntityKeySchema);

const named = (setting: keyof EnvironmentKeys, value: string) =>
  decodeKey(value).pipe(
    Effect.mapError(() => new InvalidKey({ setting, value })),
    Effect.orDie,
    Effect.map((key) => ({ key, name: nameFromKey(key) }))
  );

const findOrCreate = <Item extends { readonly key: string }, E, R>(
  list: Effect.Effect<readonly Item[], E, R>,
  key: string,
  create: Effect.Effect<Item, E, R>
) =>
  Effect.flatMap(list, (items) =>
    Arr.findFirst(items, (item) => item.key === key).pipe(
      Option.match({ onNone: () => create, onSome: Effect.succeed })
    )
  );

const withFreeName =
  (create: Environments["Service"]["create"]): typeof create =>
  (environment) =>
    create(environment).pipe(
      Effect.catchTag("NameTaken", () =>
        withFreeName(create)({
          ...environment,
          name: NameSchema.make(`${environment.name} 2`),
        })
      )
    );

/**
 * Finds an environment by its keys. If the project or the environment does not exist, it creates it.
 *
 * @returns A function that takes the keys.
 */
export const environmentByKeyIn = ({
  environments,
  projects,
}: {
  readonly environments: Environments["Service"];
  readonly projects: Projects["Service"];
}) =>
  Effect.fn("environmentByKey")(
    function* (keys: EnvironmentKeys) {
      const project = yield* named("project", keys.project);
      const environment = yield* named("environment", keys.environment);

      const { id: projectId } = yield* findOrCreate(
        projects.list,
        project.key,
        projects.create(project)
      );

      const { id: environmentId } = yield* findOrCreate(
        environments.list(projectId),
        environment.key,
        withFreeName(environments.create)({ ...environment, projectId })
      );

      return {
        environmentId,
        projectId,
      } satisfies typeof EnvironmentRefSchema.Type;
    },
    Effect.retry({
      times: 5,
      while: Predicate.or(
        Predicate.isTagged("KeyTaken"),
        Predicate.isTagged("ProjectNotFound")
      ),
    }),
    Effect.catchTag(
      ["InvalidProject", "KeyTaken", "NameTaken", "ProjectNotFound"],
      Effect.die
    )
  );
