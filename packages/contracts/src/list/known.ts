import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import type { EnvironmentId } from "#contracts/id.ts";

/** Everything of one kind in a project, such as its flags, and the names of the people that it mentions. Pass the same object again as long as nothing in it changed, because a list remembers what it sorted. */
export interface KnownItems<Item> {
  readonly items: readonly Item[];
  readonly names: ReadonlyMap<string, string>;
}

/** All environments of a project. Every item has all of them, so a project without items does not know them. */
export const environmentIdsOf = (
  items: KnownItems<{
    readonly environments: readonly { readonly environmentId: EnvironmentId }[];
  }>["items"]
) =>
  Option.map(Arr.head(items), ({ environments }) =>
    Arr.map(environments, ({ environmentId }) => environmentId)
  );
