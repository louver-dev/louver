import {
  FlagPageSchema,
  SamePageSchema,
} from "@louver/contracts/flag/list/answer";
import type { FilterOptionsSchema } from "@louver/contracts/flag/list/answer";
import type { KnownFlags } from "@louver/contracts/flag/list/arrange";
import type {
  FlagHitsSchema,
  HitsQuestionSchema,
} from "@louver/contracts/flag/list/hits";
import { filterOptions, pageOf } from "@louver/contracts/flag/list/page";
import type { FlagQuestionSchema } from "@louver/contracts/flag/list/question";
import { hitsOf } from "@louver/contracts/flag/list/search-hits";
import type { FlagIdSchema, ProjectId } from "@louver/contracts/id";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import * as Arr from "effect/Array";
import * as Cache from "effect/Cache";
import * as Context from "effect/Context";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";
import * as Fn from "effect/Function";
import * as HashSet from "effect/HashSet";
import * as Layer from "effect/Layer";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";

import { requireVisible } from "../project/access.ts";
import { digestMaker } from "../watch/digest.ts";
import { shareReads } from "../watch/share-reads.ts";
import { nameReader } from "./names.ts";
import { FlagOverviews, visibleOverviewReader } from "./overviews.ts";

type Question = typeof FlagQuestionSchema.Type;

type FlagId = typeof FlagIdSchema.Type;

type PageQuestion = Question & { readonly rows: number };

const rememberedProjects = 32;
const rememberedPages = 32;
const mostRememberedRows = 200;

const ShownSchema = Schema.Struct(
  Struct.omit(FlagPageSchema.fields, ["_tag", "digest", "version"])
);

/** Answers what people want to see of the flags of a project, a part at a time. Everything fails with `ProjectNotFound` if the caller has no role in the project. */
export class FlagLists extends Context.Service<
  FlagLists,
  {
    /** The first `rows` of the list that answers the question. Pass the digest of the page that you have as `known`, and you get `Same` if it is still right. */
    readonly page: (
      question: PageQuestion & { readonly known?: string }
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
    /** Which of these flags the project has. */
    readonly existing: (flags: {
      readonly ids: readonly FlagId[];
      readonly projectId: ProjectId;
    }) => Effect.Effect<readonly FlagId[], ProjectNotFound>;
  }
>()("@louver/server/flag/lists/FlagLists") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const digestOf = yield* digestMaker;
      const digestOfPage = digestOf(ShownSchema);
      const { latest } = yield* FlagOverviews;
      const namesOf = yield* nameReader;
      const overviewOf = yield* visibleOverviewReader;

      const answer = Effect.fnUntraced(function* (
        known: KnownFlags,
        question: PageQuestion
      ) {
        const shown = pageOf(known, question);

        return { ...shown, digest: yield* digestOfPage(shown) };
      });

      const remember = Effect.fnUntraced(function* (known: KnownFlags) {
        const pages = yield* Cache.make({
          capacity: rememberedPages,
          lookup: (question: PageQuestion) => answer(known, question),
        });

        const pageFor = (question: PageQuestion) =>
          question.rows > mostRememberedRows
            ? answer(known, question)
            : Cache.get(pages, question);

        return { known, pageFor };
      });

      const latestLists = Effect.fnUntraced(function* (
        projectId: ProjectId,
        memory: Ref.Ref<Effect.Success<ReturnType<typeof remember>>>
      ) {
        const { overview, version } = yield* latest(projectId).pipe(
          Effect.catchTag("EffectDrizzleQueryError", Effect.die)
        );

        const { items: flags } = overview;
        const names = yield* namesOf(flags);
        const last = yield* Ref.get(memory);

        if (
          last.known.flags === flags &&
          Equal.equals(last.known.names, names)
        ) {
          return { ...last, version };
        }

        const next = yield* remember({ flags, names });

        yield* Ref.set(memory, next);

        return { ...next, version };
      });

      const remembered = yield* Cache.make({
        capacity: rememberedProjects,
        lookup: (projectId: ProjectId) =>
          remember({ flags: [], names: new Map() }).pipe(
            Effect.flatMap(Ref.make),
            Effect.flatMap((memory) =>
              shareReads(latestLists(projectId, memory))
            )
          ),
      });

      const read = Effect.fnUntraced(function* (projectId: ProjectId) {
        yield* requireVisible(projectId);

        const { latest: lists } = yield* Cache.get(remembered, projectId);

        return yield* lists;
      });

      return FlagLists.of({
        existing: Effect.fn("FlagLists.existing")(function* ({
          ids,
          projectId,
        }) {
          const { items } = yield* overviewOf(projectId);
          const wanted = HashSet.fromIterable(ids);

          return Fn.pipe(
            items,
            Arr.map(({ id }) => id),
            Arr.filter((id) => HashSet.has(wanted, id))
          );
        }),
        hits: Effect.fn("FlagLists.hits")(function* (question) {
          const { known, version } = yield* read(question.projectId);

          return { ...hitsOf(known, question), version };
        }),
        options: Effect.fn("FlagLists.options")(function* (question) {
          const { known } = yield* read(question.projectId);

          return filterOptions(known, question);
        }),
        page: Effect.fn("FlagLists.page")(function* ({
          known: digest,
          ...question
        }) {
          const { pageFor, version } = yield* read(question.projectId);
          const page = yield* pageFor(question);

          return page.digest === digest
            ? SamePageSchema.make({ version })
            : { ...page, _tag: "Page" as const, version };
        }),
      });
    })
  ).pipe(Layer.provide([Digest.layerWebCrypto, FlagOverviews.layer]));
}
