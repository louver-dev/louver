import { assert, describe, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { lena } from "../setup/kiosk.ts";
import { louverRoutes, sessionCookie } from "../setup/louver.ts";
import { startServer } from "../setup/server.ts";

describe("the title of an installation without a project", () => {
  it.effect.each([
    { owner: true, title: "Create your first project" },
    { owner: false, title: "No project yet" },
  ])("is $title when owner is $owner", ({ owner, title }) =>
    Effect.gen(function* () {
      const fetchPage = yield* startServer(
        louverRoutes({ projects: [], user: { ...lena, owner } })
      );

      const response = yield* fetchPage("/", { cookie: sessionCookie });

      const page = yield* Effect.promise(() => response.text());

      assert.include(page, `${title} · Louver<`);
    })
  );
});
