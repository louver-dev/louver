import { assert, it } from "@effect/vitest";
import * as McpProtocol from "effect/ai/McpProtocol";
import * as McpServer from "effect/ai/McpServer";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import { App, Mcp, serve } from "#test/setup/app.ts";
import { connect } from "#test/setup/client.ts";

it.live.each(["2025-03-26", "2025-06-18", "2025-11-25", "2026-07-28"])(
  "a client with the protocol %s uses the tools",
  (version) =>
    Effect.gen(function* () {
      const { call } = yield* connect("owner", { version });

      const answer = yield* call("turn_flag", {
        environment: "production",
        flag: "missing",
        on: true,
        project: "shop",
      });

      assert.deepStrictEqual(answer, {
        refused:
          'The project "shop" has no flag with this key. Call list_flags with a word of the key or the name as search to find it.',
      });
    }).pipe(Effect.scoped, Effect.provide(App))
);

const ownTools = Toolkit.make(Tool.make("own"));

const ownServer = McpServer.layerHttp({
  name: "own",
  path: "/mcp",
  protocols: [McpProtocol.v2026_07_28],
  registrations: McpServer.toolkit(ownTools).pipe(
    Layer.provide(ownTools.toLayer({ own: () => Effect.void }))
  ),
  version: "1.0.0",
});

it.live("an app keeps its own MCP server apart from the one of Louver", () =>
  Effect.gen(function* () {
    const own = yield* connect("owner", { path: "/mcp" });
    const louver = yield* connect("owner");

    const ownToolNames = yield* own.toolNames;

    assert.deepStrictEqual(ownToolNames, ["own"]);

    const louverToolNames = yield* louver.toolNames;

    assert.notInclude(louverToolNames, "own");
  }).pipe(
    Effect.scoped,
    Effect.provide(
      Mcp.pipe(Layer.merge(Layer.provide(Layer.empty, ownServer)), serve)
    )
  )
);
