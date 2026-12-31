import { assert, describe, it } from "@effect/vitest";
import { ProjectNewsSchema } from "@louver/contracts/project/live";
import * as Effect from "effect/Effect";
import * as Equal from "effect/Equal";

import { send } from "#test/setup/send.ts";

describe("the news of a project", () => {
  it.effect.prop(
    "arrive as they were sent",
    { news: ProjectNewsSchema },
    ({ news }) =>
      Effect.gen(function* () {
        const arrived = yield* send(ProjectNewsSchema, news);

        assert.isTrue(Equal.equals(arrived, news));
      })
  );
});
