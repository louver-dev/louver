import { assert, describe, it } from "@effect/vitest";
import type { ProjectSchema } from "@louver/contracts/project/project";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { logMenus } from "#dashboard/projects/audit-log/log-menus.ts";
import { AppRoute } from "#dashboard/routes.ts";
import { bakery, jonas, kiosk, mira } from "#test/setup/kiosk.ts";

const logOf = (project: typeof ProjectSchema.Type) => ({
  project,
  route: AppRoute.AuditLog({
    params: { projectKey: project.key },
    search: { about: [], env: [], person: [mira.id] },
  }),
  user: jonas,
});

describe("somebody whom the server did not know", () => {
  it("can have a name in another project", () => {
    const queries = {
      insiders: AsyncResult.initial(),
      names: AsyncResult.success([]),
      people: AsyncResult.initial(),
    };

    const model = logMenus.heard({
      queries,
      model: { gone: [], known: [] },
      props: logOf(kiosk),
    });

    const goneFrom = (project: typeof ProjectSchema.Type) =>
      logMenus.ofPage({ model, queries, props: logOf(project) }).gone;

    assert.deepStrictEqual(
      [goneFrom(kiosk), goneFrom(bakery)],
      [[mira.id], []]
    );
  });
});
