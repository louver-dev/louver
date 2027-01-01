import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import { assert, it } from "@effect/vitest";
import { EntityKeySchema } from "@louver/contracts/key";
import { NameSchema } from "@louver/contracts/text";
import { noLimits } from "@louver/contracts/user/access-limits";
import type { AccessLimitsSchema } from "@louver/contracts/user/access-limits";
import { EmailSchema } from "@louver/contracts/user/user";
import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";

import {
  openBrowser,
  owner,
  password,
  setUpOwner,
  signIn,
  startApp,
} from "#test/setup/app.ts";
import { callTool } from "#test/setup/assistant.ts";

const decodeAnswer = Schema.decodeUnknownEffect(
  Schema.Struct({
    result: Schema.Struct({
      isError: Schema.optionalKey(Schema.Boolean),
      structuredContent: Schema.optionalKey(Schema.Json),
    }),
  })
);

it.live("assistants see who can see a project if their user sees it", () =>
  Effect.gen(function* () {
    const app = yield* startApp();
    const { href } = app;
    const { rpc } = yield* setUpOwner(app);
    const http = yield* HttpClient.HttpClient;
    const first = yield* rpc("users.current", undefined);

    const { id: projectId } = yield* rpc("projects.create", {
      key: EntityKeySchema.make("shop"),
      name: NameSchema.make("The shop"),
    });

    const invite = (name: string, isOwner = false) =>
      rpc("users.create", {
        email: EmailSchema.make(`${name}@example.com`),
        language: "en",
        name: NameSchema.make(name),
        owner: isOwner,
      });

    const join = Effect.fnUntraced(function* (name: string) {
      const { link, user } = yield* invite(name);
      const browser = yield* openBrowser(href);

      yield* browser.post("/louver/auth/reset-password", {
        newPassword: Redacted.value(password),
        token: Redacted.value(link.token),
      });

      yield* signIn(browser, user);

      return { ...user, rpc: browser.rpc };
    });

    const { user: zoe } = yield* invite("zoe");
    const joan = yield* join("joan");
    const { user: ada } = yield* invite("ada", true);
    const bob = yield* join("bob");

    yield* Effect.forEach(
      [
        { role: "viewer", userId: bob.id },
        { role: "editor", userId: ada.id },
        { role: "admin", userId: zoe.id },
      ] as const,
      (member) => rpc("members.add", { ...member, projectId }),
      { concurrency: 1 }
    );

    const answerFor = Effect.fnUntraced(function* (
      { rpc: ask }: Pick<Effect.Success<ReturnType<typeof openBrowser>>, "rpc">,
      limits: typeof AccessLimitsSchema.Type = noLimits
    ) {
      const { secret } = yield* ask("accessTokens.create", {
        limits,
        expiresAt: Option.none(),
        name: NameSchema.make("The assistant"),
      });

      const { json } = yield* http.execute(
        callTool(href, secret, {
          arguments: { project: "shop" },
          name: "list_members",
        })
      );

      const { result } = yield* Effect.flatMap(json, decodeAnswer);

      return result.isError === true ? "refused" : result.structuredContent;
    });

    const forOwner = yield* answerFor({ rpc });
    const forViewer = yield* answerFor(bob);

    const withLimits = yield* answerFor(
      { rpc },
      {
        projects: [projectId],
        readOnly: true,
      }
    );

    const forStranger = yield* answerFor(joan);

    assert.deepStrictEqual(forOwner, {
      members: [
        { name: owner.name, role: "owner", userId: first.id },
        { name: "zoe", role: "admin", userId: zoe.id },
        { name: "ada", role: "owner", userId: ada.id },
        { name: "bob", role: "viewer", userId: bob.id },
      ],
    });

    assert.deepStrictEqual([forViewer, withLimits], [forOwner, forOwner]);

    assert.strictEqual(forStranger, "refused");
  }).pipe(Effect.scoped, Effect.provide(NodeHttpClient.layerUndici))
);
