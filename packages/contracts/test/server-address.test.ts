import { assert, it } from "@effect/vitest";
import { ServerAddressSchema } from "@louver/contracts/server-address";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

it.effect.each([
  { address: "https://flags.example.com", isAllowed: true },
  { address: "https://flags.example.com/", isAllowed: true },
  { address: "http://localhost:8080", isAllowed: true },
  { address: "http://127.0.0.1:8080", isAllowed: true },
  { address: "http://[::1]:8080", isAllowed: true },
  { address: "http://flags.localhost", isAllowed: true },
  { address: "http://flags.example.com", isAllowed: false },
  { address: "https://example.com/flags", isAllowed: false },
  { address: "https://example.com?flags", isAllowed: false },
  { address: "https://mira:secret@example.com", isAllowed: false },
  { address: "http://127.0.0.1.example.com", isAllowed: false },
  { address: "http://localhost:80@example.com", isAllowed: false },
  { address: "http://example.com?x.localhost", isAllowed: false },
])("a server at $address: $isAllowed", ({ address, isAllowed }) =>
  Effect.gen(function* () {
    const exit = yield* Effect.exit(
      Schema.decodeEffect(ServerAddressSchema)(address)
    );

    assert.strictEqual(Exit.isSuccess(exit), isAllowed);
  })
);
