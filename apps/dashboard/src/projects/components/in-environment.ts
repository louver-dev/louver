import type { EntityKey } from "@louver/contracts/key";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import type * as Html from "effect/ui/html/Html";

import { environmentAt } from "#dashboard/projects/environment-at.ts";

import { MissingEnvironment } from "./missing-environment.ts";

/**
 * Draws a page for the environment with the key `env` from its address, or for the first one of the
 * project without a key. If the project does not have it, the page says so and leads to another one.
 */
export const InEnvironment = <M, N, P>(
  html: Html.H<M>,
  options: {
    readonly env: EntityKey | undefined;
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    /** The address of the same page in another environment. */
    readonly hrefOf: (environmentKey: EntityKey) => string;
    /** The page for a project without an environment. */
    readonly none: () => N;
    readonly page: (environment: typeof EnvironmentSchema.Type) => P;
  }
) => {
  const { env, environments, hrefOf, none, page } = options;

  if (!Arr.isReadonlyArrayNonEmpty(environments)) {
    return none();
  }

  const { key, name } = Arr.headNonEmpty(environments);

  return Option.match(environmentAt(environments, env), {
    onNone: () =>
      MissingEnvironment(html, {
        props: {
          environmentKey: env ?? key,
          href: hrefOf(key),
          otherName: name,
        },
      }),
    onSome: page,
  });
};
