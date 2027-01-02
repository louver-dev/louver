import { FlagPageSchema } from "@louver/contracts/flag/list/answer";
import type { FilterOptionsSchema } from "@louver/contracts/flag/list/answer";
import type {
  FlagHitsSchema,
  HitsQuestionSchema,
} from "@louver/contracts/flag/list/hits";
import { filterOptions, pageOf } from "@louver/contracts/flag/list/page";
import type { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { hitsOf } from "@louver/contracts/flag/list/search-hits";
import type { SamePageSchema } from "@louver/contracts/list/answer";
import type { PageCallSchema } from "@louver/contracts/list/question";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { listMemory } from "#server/watch/list-memory.ts";
import { namedItems } from "#server/watch/named-items.ts";

import { peopleInFlag } from "./overview.ts";
import { FlagOverviews } from "./overviews.ts";

const ShownSchema = Schema.Struct(
  Struct.omit(FlagPageSchema.fields, ["_tag", "digest", "version"])
);

/** Answers what people want to see of the flags of a project, a part at a time. Everything fails with `ProjectNotFound` if the caller has no role in the project. */
export class FlagLists extends Context.Service<
  FlagLists,
  {
    /** The first `rows` of the list that answers the question. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: typeof FlagQuestionSchema.Type & typeof PageCallSchema.Type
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
  }
>()("@louver/server/flag/lists/FlagLists") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const overviews = yield* FlagOverviews;

      const lists = yield* listMemory({
        pageOf,
        latest: yield* namedItems(overviews, peopleInFlag),
        shown: ShownSchema,
      });

      return FlagLists.of({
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
