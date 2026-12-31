import { assert, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpStatus from "effect/http/HttpStatus";
import * as Record from "effect/Record";
import * as Str from "effect/String";

import { App, production } from "#test/setup/app.ts";
import { connect, post } from "#test/setup/client.ts";

const messages = {
  initialize: {
    capabilities: {},
    clientInfo: { name: "test", version: "1" },
    protocolVersion: "2025-11-25",
  },
  "tools/call": { arguments: {}, name: "list_projects" },
  "tools/list": {},
};

it.live("a request without a login gets nothing, whatever it asks for", () =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    const requests = [
      ...Arr.map(
        ["DELETE", "GET", "OPTIONS", "PATCH", "PUT"] as const,
        (method) => HttpClientRequest.make(method)("/louver/mcp")
      ),
      ...Fn.pipe(
        messages,
        Record.toEntries,
        Arr.map(([method, params]) =>
          post({ id: 1, jsonrpc: "2.0", method, params })
        )
      ),
    ];

    const answers = yield* Effect.forEach(
      requests,
      Effect.fnUntraced(function* (request) {
        const response = yield* client.execute(request);

        return {
          body: yield* response.text,
          login: response.headers["www-authenticate"],
          status: response.status,
        };
      }),
      { concurrency: 1 }
    );

    const refused = {
      body: "",
      login: 'Bearer resource_metadata="https://louver.example/metadata"',
      status: HttpStatus.fromLiteral("Unauthorized"),
    };

    assert.deepStrictEqual(
      answers,
      Arr.map(requests, () => refused)
    );
  }).pipe(Effect.provide(App))
);

it.live("a viewer reads a flag but cannot change it", () =>
  Effect.gen(function* () {
    const owner = yield* connect("owner");
    const viewer = yield* connect("viewer");
    const flag = { flag: "new-checkout", project: "shop" };

    yield* owner.call("create_flag", { key: "new-checkout", project: "shop" });

    const before = yield* viewer.call("get_flag", flag);
    const { flag: expectedVersion } = yield* viewer.versionsOf(flag);

    const answers = yield* Effect.all(
      [
        viewer.call("turn_flag", { ...flag, ...production, on: true }),
        viewer.call("update_flag", { ...flag, expectedVersion, name: "x" }),
        viewer.call("delete_flag", flag),
      ],
      { concurrency: 1 }
    );

    const needsEditor = {
      refused:
        'This needs the role "editor" in the project "shop", so nothing was changed. Tell the user: either they need this role from an admin of the project, or they limited what you can do.',
    };

    assert.property(before, "result");

    assert.deepStrictEqual(answers, [needsEditor, needsEditor, needsEditor]);

    const afterRefusals = yield* owner.call("get_flag", flag);

    assert.deepStrictEqual(afterRefusals, before);
  }).pipe(Effect.scoped, Effect.provide(App))
);

it.live(
  "a stranger cannot tell a hidden project from one that is missing",
  () =>
    Effect.gen(function* () {
      const { call } = yield* connect("stranger");

      const askFor = (project: string) =>
        Effect.map(
          Effect.all(
            [
              call("list_flags", { project }),
              call("create_flag", { key: "new", project }),
              call("create_environment", { key: "new", project }),
              call("turn_flag", {
                ...production,
                flag: "new",
                on: true,
                project,
              }),
            ],
            { concurrency: 1 }
          ),
          (answers) =>
            Arr.map(answers, ({ refused = "" }) =>
              Str.replaceAll(refused, project, "{project}")
            )
        );

      const hidden = yield* askFor("shop");

      const unknown =
        'There is no project with the key "{project}", or you cannot use it. Call list_projects to see the projects that you can use.';

      assert.deepStrictEqual(hidden, [unknown, unknown, unknown, unknown]);

      const missing = yield* askFor("missing");

      assert.deepStrictEqual(missing, hidden);

      const visibleProjects = yield* call("list_projects");

      assert.deepStrictEqual(visibleProjects, {
        result: { projects: [] },
      });
    }).pipe(Effect.scoped, Effect.provide(App))
);
