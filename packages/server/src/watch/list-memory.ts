import type { ProjectId } from "@louver/contracts/id";
import { SamePageSchema } from "@louver/contracts/list/answer";
import type { ProjectNotFound } from "@louver/contracts/project/project";
import type { EffectDrizzleQueryError } from "drizzle-orm/effect-core/errors";
import * as Cache from "effect/Cache";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import type * as Schema from "effect/Schema";

import { requireVisible } from "#server/project/access.ts";

import { digestMaker } from "./digest.ts";
import { shareReads } from "./share-reads.ts";

const rememberedProjects = 32;
const rememberedPages = 32;
const mostRememberedRows = 200;

/**
 * Remembers what the lists of one kind show, for the projects that somebody looks at. `page` answers a
 * question. With the digest of the page that the caller has as `known`, it answers `Same` if that one is
 * still right. `read` gives the `content` that the lists of a project are made of, for other questions
 * about them.
 *
 * Both fail with `ProjectNotFound` if the caller has no role in the project. Callers at the same time
 * share one read of the database, and everybody sees what was saved before they asked.
 */
export const listMemory = Effect.fnUntraced(function* <
  Content,
  Question extends { readonly projectId: ProjectId; readonly rows: number },
  Shown extends object,
  Encoded,
>({
  latest,
  pageOf,
  shown: ShownSchema,
}: {
  /** Reads what the list is made of now, and the version of the project. It also gets the content that it returned `last`, and has to return the same object if nothing in it changed. One read answers all who ask at the same time, as if the first of them had asked, so the content has to be the same for everybody who may see the project. */
  readonly latest: (
    projectId: ProjectId,
    last: Content | undefined
  ) => Effect.Effect<
    { readonly content: Content; readonly version: string },
    EffectDrizzleQueryError | ProjectNotFound
  >;
  /** Makes the page that answers a question. It must not use anything else, because the page is remembered until `content` is another object. */
  readonly pageOf: (content: Content, question: Question) => NoInfer<Shown>;
  readonly shown: Schema.Codec<Shown, Encoded>;
}) {
  const digestOf = (yield* digestMaker)(ShownSchema);

  const answer = Effect.fnUntraced(function* (
    content: Content,
    question: Question
  ) {
    const shown = pageOf(content, question);

    return { digest: yield* digestOf(shown), shown };
  });

  const remember = Effect.fnUntraced(function* (content: Content) {
    const pages = yield* Cache.makeWith(
      (question: Question) => answer(content, question),
      {
        capacity: rememberedPages,
        timeToLive: (exit) =>
          Exit.isSuccess(exit) ? Duration.infinity : Duration.zero,
      }
    );

    return { content, pages };
  });

  const readLatest = Effect.fnUntraced(function* (
    projectId: ProjectId,
    memory: Ref.Ref<Option.Option<Effect.Success<ReturnType<typeof remember>>>>
  ) {
    const last = yield* Ref.get(memory);

    const { content, version } = yield* latest(
      projectId,
      Option.getOrUndefined(last)?.content
    ).pipe(Effect.catchTag("EffectDrizzleQueryError", Effect.die));

    if (Option.isSome(last) && last.value.content === content) {
      return { ...last.value, version };
    }

    const next = yield* remember(content);

    yield* Ref.set(memory, Option.some(next));

    return { ...next, version };
  });

  const remembered = yield* Cache.make({
    capacity: rememberedProjects,
    lookup: (projectId: ProjectId) =>
      Ref.make(Option.none<Effect.Success<ReturnType<typeof remember>>>()).pipe(
        Effect.flatMap((memory) => shareReads(readLatest(projectId, memory)))
      ),
  });

  const readPages = Effect.fnUntraced(function* (projectId: ProjectId) {
    yield* requireVisible(projectId);

    const { latest: shared } = yield* Cache.get(remembered, projectId);

    return yield* shared;
  });

  return {
    page: Effect.fnUntraced(function* (
      asked: Question & { readonly known?: string }
    ) {
      const question = { ...asked, known: "" };

      const { content, pages, version } = yield* readPages(asked.projectId);

      const page = yield* question.rows > mostRememberedRows
        ? answer(content, question)
        : Cache.get(pages, question);

      return page.digest === asked.known
        ? SamePageSchema.make({ version })
        : {
            ...page.shown,
            _tag: "Page" as const,
            digest: page.digest,
            version,
          };
    }),
    read: Effect.fnUntraced(function* (projectId: ProjectId) {
      const { content, version } = yield* readPages(projectId);

      return { content, version };
    }),
  };
});
