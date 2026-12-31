import type { ProjectId } from "@louver/contracts/id";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { tagsQuestion } from "#dashboard/domain/flag-question.ts";
import type { FlagFormState } from "#dashboard/flags/flag-form.ts";
import { missingIn } from "#dashboard/flags/queries/search-options.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { FindOptions } from "#dashboard/projects/queries/flags/find-options.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { begunTag } from "./tags-field.ts";

/** The results of `tagQueries`. */
export interface TagResults {
  readonly foundTags: Query.Result<typeof FindOptions>;
  readonly tags: Query.Result<typeof FindOptions>;
}

/** The form for the details of a flag. */
export interface DetailsForm {
  readonly model: { readonly form: FlagFormState; readonly isOpen: boolean };
  readonly props: {
    readonly environments: readonly (typeof EnvironmentSchema.Type)[];
    readonly flag: { readonly projectId: ProjectId };
  };
  readonly reads: { readonly i18n: Translator };
}

const questionFor = (text: string, { props, reads: { i18n } }: DetailsForm) =>
  Arr.head(props.environments).pipe(
    Option.map(({ id }) =>
      tagsQuestion(text, {
        environmentId: id,
        language: i18n.language,
        projectId: props.flag.projectId,
      })
    ),
    Option.getOrUndefined
  );

const hasMore = (tags: TagResults["tags"]) =>
  AsyncResult.value(tags).pipe(Option.exists((found) => missingIn(found) > 0));

/** Loads the first tags of the project while the form is open. If there are more, it also looks for what the person types. */
export const tagQueries = {
  foundTags: {
    args: (
      at: DetailsForm & { readonly queries: Pick<TagResults, "tags"> }
    ) => {
      const typed = begunTag(at.model.form.fields.values.tags);

      return at.model.isOpen &&
        Str.isNonEmpty(typed) &&
        hasMore(at.queries.tags)
        ? questionFor(typed, at)
        : undefined;
    },
    query: FindOptions,
    restore: false,
  },
  tags: {
    args: (at: DetailsForm) =>
      at.model.isOpen ? questionFor("", at) : undefined,
    query: FindOptions,
    restore: false,
  },
} as const;

/** Loads the tags again. Run it when the form opens, and on `onRetry` of `RetriedTags`. */
export const RefreshTags = loadAgain("flags/RefreshTags", FindOptions);

/** Asks for the tags again from time to time after they did not load, and draws nothing. */
export const RetriedTags = <M>(
  html: Html.H<M>,
  options: { readonly onRetry: M; readonly tags: TagResults }
) =>
  RetriedSearch(html, {
    onRetry: options.onRetry,
    results: [options.tags.tags, options.tags.foundTags],
  });

/** The tags that `tagQueries` has loaded. */
export const loadedTags = ({ foundTags, tags }: TagResults) =>
  Arr.dedupe(
    Arr.flatMap([foundTags, tags], (result) =>
      AsyncResult.value(result).pipe(
        Option.match({
          onNone: () => [],
          onSome: ({ options }) => Arr.map(options, ({ value }) => value),
        })
      )
    )
  );
