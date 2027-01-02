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
    const heard = logMenus.heard({
      model: { gone: [] },
      props: logOf(kiosk),
      queries: { names: AsyncResult.success([]) },
    });

    assert.deepStrictEqual(
      [
        logMenus.goneFrom(heard, logOf(kiosk)),
        logMenus.goneFrom(heard, logOf(bakery)),
      ],
      [[mira.id], []]
    );
  });
});
