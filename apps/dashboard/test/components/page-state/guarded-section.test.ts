import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "../../setup/browser.ts";
import { ServerMood } from "../../setup/louver/server-mood.ts";
import { flagPage, withNewCheckout } from "../../setup/new-checkout.ts";

const { role } = HtmlLocator;

const problem = Locator.text("Something went wrong. It is not your fault.");
const retry = role("button", { name: "Try again" });

for (const { address, title, section } of [
  {
    address: `${flagPage}?view=history`,
    section: role("region", { name: "History" }),
    title: "New checkout",
  },
  {
    address: "/assistants",
    section: role("heading", { name: "Connect an assistant" }),
    title: "Assistants (MCP)",
  },
]) {
  layer(browserAt(address, withNewCheckout), { buildPerTest: true })(
    `a section of ${address}`,
    (it) => {
      it.effect("says that it crashed, and starts again", () =>
        Effect.gen(function* () {
          const server = yield* ServerMood;

          yield* Ref.set(server, "strange");

          const app = yield* openApp;

          yield* app.expect(problem).toExist();

          yield* app.expect(role("heading", { name: title })).toExist();

          yield* Ref.set(server, "well");

          yield* app.click(retry);

          yield* app.expect(section).toExist();

          yield* app.expect(problem).toBeAbsent();
        })
      );
    }
  );
}

layer(browserAt(flagPage, withNewCheckout), { buildPerTest: true })(
  "the check for one person",
  (it) => {
    it.effect("leaves the rules in place when it crashes", () =>
      Effect.gen(function* () {
        const app = yield* openApp;
        const server = yield* ServerMood;
        const person = HtmlLocator.label("Person");

        yield* Ref.set(server, "strange");

        yield* app.type(person, "ann");

        yield* app.submit(person);

        yield* app.expect(problem).toExist();

        yield* app.expect(role("button", { name: "Add rule" })).toExist();

        yield* Ref.set(server, "well");

        yield* app.click(retry);

        yield* app.expect(person).toExist();
      })
    );
  }
);
