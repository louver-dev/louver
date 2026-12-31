import { layer } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Ref from "effect/Ref";
import * as TestClock from "effect/testing/TestClock";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { browserAt, openApp } from "#test/setup/browser.ts";
import { lena } from "#test/setup/kiosk.ts";
import { ServerMood } from "#test/setup/louver/server-mood.ts";
import { button, heading } from "#test/setup/pages/by-name.ts";

const email = HtmlLocator.label("Email");
const forgotten = button("Forgot password");
const send = button("Ask for a link");

layer(browserAt("/sign-in", { sendsMails: true }), { buildPerTest: true })(
  "a forgotten password",
  (it) => {
    it.effect("leads to a mail, and back to the sign-in", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.type(email, lena.email);

        yield* app.click(forgotten);

        yield* app.expect(email).toHaveValue(lena.email);

        yield* app.click(send);

        yield* app.expect(heading("Look into your mails")).toExist();

        yield* app
          .expect(
            Locator.text(`If ${lena.email} has an account here`, {
              exact: false,
            })
          )
          .toExist();

        yield* app.click(button("Go to sign-in"));

        yield* app.expect(heading("Sign in")).toExist();
      })
    );

    it.effect.each([
      {
        delay: "0 seconds",
        mood: "busy",
        problem: "Too many attempts. Wait a moment, then try again.",
      },
      {
        delay: "31 seconds",
        mood: "silent",
        problem: "Louver does not answer. Try again in a moment.",
      },
    ] as const)(
      "can be asked for again after a $mood server",
      ({ delay, mood, problem }) =>
        Effect.gen(function* () {
          const app = yield* openApp;
          const server = yield* ServerMood;

          yield* app.click(forgotten);

          yield* app.type(email, lena.email);

          yield* Ref.set(server, mood);

          yield* app.click(send);

          yield* TestClock.adjust(delay);

          yield* app.expect(HtmlLocator.role("alert")).toHaveText(problem);

          yield* TestClock.adjust("1 minute");

          yield* Ref.set(server, "well");

          yield* app.click(send);

          yield* app.expect(heading("Look into your mails")).toExist();
        })
    );

    it.effect("needs an email", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.click(forgotten);

        yield* app.click(send);

        yield* app
          .expect(HtmlLocator.role("alert"))
          .toHaveText("Enter your email.");

        yield* app.click(button("Back"));

        yield* app.expect(heading("Sign in")).toExist();
      })
    );
  }
);

layer(browserAt("/sign-in"))("a Louver without mails", (it) => {
  it.effect("says who can create a link", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(forgotten);

      yield* app.type(email, lena.email);

      yield* app.click(send);

      yield* app.expect(heading("Ask an owner for a link")).toExist();
    })
  );
});
