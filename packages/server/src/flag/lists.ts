import { FlagPageSchema } from "@louver/contracts/flag/list/answer";
import type { FilterOptionsSchema } from "@louver/contracts/flag/list/answer";
import type { KnownFlags } from "@louver/contracts/flag/list/arrange";
import type { ExistingQuestionSchema } from "@louver/contracts/flag/list/existing";
import type {
  FlagHitsSchema,
  HitsQuestionSchema,
} from "@louver/contracts/flag/list/hits";
import { filterOptions, pageOf } from "@louver/contracts/flag/list/page";
import type { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { hitsOf } from "@louver/contracts/flag/list/search-hits";
import type { ProjectId } from "@louver/contracts/id";
import type { SamePageSchema } from "@louver/contracts/list/answer";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { listMemory } from "#server/watch/list-memory.ts";

import { existingPlaces } from "./existing.ts";
import { nameReader } from "./names.ts";
import { FlagOverviews, visibleOverviewReader } from "./overviews.ts";

const ShownSchema = Schema.Struct(
  Struct.omit(FlagPageSchema.fields, ["_tag", "digest", "version"])
);

/** Answers what people want to see of the flags of a project, a part at a time. Everything fails with `ProjectNotFound` if the caller has no role in the project. */
export class FlagLists extends Context.Service<
  FlagLists,
  {
    /** The first `rows` of the list that answers the question. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: typeof FlagQuestionSchema.Type & {
        readonly known?: string;
        readonly rows: number;
      }
    ) => Effect.Effect<
      typeof FlagPageSchema.Type | typeof SamePageSchema.Type,
      ProjectNotFound
    >;
    /** The options of a filter whose label has the words of the `text`: all whose label is the text, and at most 100 others. The option for flags that nobody looks after always comes with them. */
    readonly options: (
      question: Parameters<typeof filterOptions>[1]
    ) => Effect.Effect<typeof FilterOptionsSchema.Type, ProjectNotFound>;
    /** The flags that a search beside a page offers. */
    readonly hits: (
      question: typeof HitsQuestionSchema.Type
    ) => Effect.Effect<typeof FlagHitsSchema.Type, ProjectNotFound>;
    /** Which of these places the project has: the flag and the environment are both there. */
    readonly existing: (
      question: typeof ExistingQuestionSchema.Type
    ) => Effect.Effect<
      (typeof ExistingQuestionSchema.Type)["places"],
      ProjectNotFound
    >;
  }
>()("@louver/server/flag/lists/FlagLists") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { latest } = yield* FlagOverviews;
      const namesOf = yield* nameReader;
      const overviewOf = yield* visibleOverviewReader;

      const lists = yield* listMemory({
        pageOf,
        latest: Effect.fnUntraced(function* (
          projectId: ProjectId,
          last: KnownFlags | undefined
        ) {
          const { overview, version } = yield* latest(projectId);
          const { items: flags } = overview;
          const names = yield* namesOf(flags);

          return last?.flags === flags && Equal.equals(last.names, names)
            ? { content: last, version }
            : { version, content: { flags, names } };
        }),
        shown: ShownSchema,
      });

      return FlagLists.of({
        existing: Effect.fn("FlagLists.existing")(function* ({
          places,
          projectId,
        }) {
          const { items } = yield* overviewOf(projectId);

          return existingPlaces(items, places);
        }),
        hits: Effect.fn("FlagLists.hits")(function* (question) {
          const { content, version } = yield* lists.read(question.projectId);

          return { ...hitsOf(content, question), version };
        }),
        options: Effect.fn("FlagLists.options")(function* (question) {
          const { content } = yield* lists.read(question.projectId);

          return filterOptions(content, question);
        }),
        page: Effect.fn("FlagLists.page")(function* (question) {
          return yield* lists.page(question);
        }),
      });
    })
  ).pipe(Layer.provide([Digest.layerWebCrypto, FlagOverviews.layer]));
}
