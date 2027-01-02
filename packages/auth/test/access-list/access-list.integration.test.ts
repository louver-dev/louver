import { assert } from "@effect/vitest";
import { SameSchema } from "@louver/contracts/list/answer";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import { Projects } from "@louver/server/projects";
import { onSqlite } from "@louver/server/test-databases";
import { createProject } from "@louver/server/test-shop";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";

import { Owner, join } from "#test/setup/installation.ts";
import {
  Services as UserServices,
  connectUser,
} from "#test/setup/user/connected-user.ts";

const Services = Projects.layer.pipe(Layer.provideMerge(UserServices));
const everything = { query: "", rows: 50 };

onSqlite(Services, (it) => {
  it.effect("a token comes again when the other one with its name goes", () =>
    Effect.gen(function* () {
      const { rpc } = yield* join();
      const { rpc: askAsOther } = yield* join();

      const create = (name: string) =>
        rpc("accessTokens.create", {
          expiresAt: Option.none(),
          limits: noLimits,
          name: NameSchema.make(name),
        });

      const { token: first } = yield* create("laptop");
      const { token: second } = yield* create("laptop");
      const question = { query: "", rows: 1 };
      const page = yield* rpc("accessTokens.page", question);
      const known = "digest" in page ? page.digest : "";
      const same = yield* rpc("accessTokens.page", { ...question, known });

      yield* rpc("accessTokens.delete", { accessTokenId: second.id });

      yield* create("phone");

      const next = yield* rpc("accessTokens.page", { ...question, known });
      const ofOther = yield* askAsOther("accessTokens.page", question);

      assert.deepStrictEqual(same, SameSchema.make({}));

      assert.deepInclude(next, {
        count: 2,
        rows: [{ ...first, label: "laptop" }],
        total: 2,
      });

      assert.deepInclude(ofOther, { count: 0, rows: [], total: 0 });
    })
  );

  it.effect(
    "an assistant comes again when its only project has another name",
    () =>
      Effect.gen(function* () {
        const owner = yield* Owner;
        const { id: projectId, key } = yield* createProject;

        const { rpc, user } = yield* connectUser({
          limits: { projects: [projectId], readOnly: false },
        });

        yield* owner.rpc("members.set", {
          projectId,
          role: "viewer",
          userId: user.id,
        });

        const page = yield* rpc("assistants.page", everything);
        const known = "digest" in page ? page.digest : "";
        const same = yield* rpc("assistants.page", { ...everything, known });
        const name = NameSchema.make("Renamed");

        yield* owner.rpc("projects.rename", { name, projectId });

        const next = yield* rpc("assistants.page", { ...everything, known });

        assert.deepStrictEqual(same, SameSchema.make({}));

        assert.deepStrictEqual(
          "rows" in next ? Arr.map(next.rows, ({ reach }) => reach) : [],
          [{ count: 1, only: { isNameShared: false, key, name } }]
        );
      })
  );
});
