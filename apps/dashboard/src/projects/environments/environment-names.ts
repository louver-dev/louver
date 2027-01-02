import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type { Name } from "@louver/contracts/text";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";

import { ChangeNews } from "#dashboard/projects/changes/change-news.ts";

/** The name that the list shows for the environment with this `id`, or the `name` if the list does not have it. */
export const listedName = (
  environments: readonly (typeof EnvironmentSchema.Type)[],
  about: { readonly id: string; readonly name: string }
) =>
  Arr.findFirst(environments, ({ id }) => id === about.id).pipe(
    Option.match({ onNone: () => about.name, onSome: ({ name }) => name })
  );

/** The `environments` of a list with the names that were saved after it, by the id of the environment. */
export const withSavedNames = (
  environments: readonly (typeof EnvironmentSchema.Type)[],
  saved: Readonly<Record<string, Name>>
) =>
  Arr.map(environments, (environment) => ({
    ...environment,
    name: saved[environment.id] ?? environment.name,
  }));

/**
 * The news after a list arrived. The first list after a refused name says what the environment is
 * called now. If a later one has another name, the news about the refusal is old.
 */
export const newsAfterList = (
  news: Option.Option<typeof ChangeNews.Type>,
  environments: readonly (typeof EnvironmentSchema.Type)[]
) =>
  news.pipe(
    Option.filter(
      (last) =>
        !(
          ChangeNews.guards.NameRefused(last) &&
          last.isListed &&
          listedName(environments, last) !== last.name
        )
    ),
    Option.map((last) =>
      ChangeNews.guards.NameRefused(last)
        ? { ...last, isListed: true, name: listedName(environments, last) }
        : last
    )
  );

/** The news after the environment with this `id` got a name. */
export const newsAfterSave = (
  news: Option.Option<typeof ChangeNews.Type>,
  id: string
) =>
  Option.filter(
    news,
    (last) => !(ChangeNews.guards.NameRefused(last) && last.id === id)
  );
