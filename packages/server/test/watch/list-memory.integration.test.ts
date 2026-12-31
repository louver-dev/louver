import { assert } from "@effect/vitest";
import { ProjectIdSchema } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Digest from "effect/crypto/Digest";
import * as Effect from "effect/Effect";
import * as MutableRef from "effect/MutableRef";
import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";

import { listMemory } from "#server/watch/list-memory.ts";
import { onSqlite } from "#test/setup/databases.ts";
import { Services, createProject, isDefect } from "#test/setup/shop.ts";

const QuestionSchema = Schema.Struct({
  projectId: ProjectIdSchema,
  rows: Schema.Natural,
});

const numbers = { content: [1, 2, 3], version: "1" };

onSqlite(Services, (it) => {
  it.effect("a page that failed once can be asked for again", () =>
    Effect.gen(function* () {
      const { id: projectId } = yield* createProject;
      const tries = MutableRef.make(0);

      const { page } = yield* listMemory({
        latest: () => Effect.succeed(numbers),
        pageOf: (
          content: readonly number[],
          { rows }: typeof QuestionSchema.Type
        ) => {
          assert.notStrictEqual(MutableRef.incrementAndGet(tries), 1);

          return { numbers: Arr.take(content, rows) };
        },
        shown: Schema.Struct({ numbers: Schema.Array(Schema.Int) }),
      });

      const question = { projectId, rows: 2 };
      const isBroken = yield* isDefect(page(question));
      const answer = yield* page(question);

      const shown = Predicate.isTagged(answer, "Page") ? answer.numbers : [];

      assert.deepStrictEqual([isBroken, shown], [true, [1, 2]]);
    }).pipe(Effect.provide(Digest.layerWebCrypto))
  );
});
