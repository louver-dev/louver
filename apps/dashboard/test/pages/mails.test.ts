import { assert, layer } from "@effect/vitest";
import { LogoSchema } from "@louver/contracts/mail/brand";
import { BrandChangesSchema } from "@louver/contracts/mail/brand-changes";
import { NewNameSchema } from "@louver/contracts/new-text";
import { logoOf } from "@louver/contracts/test-logo";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as Locator from "effect/ui/testing/Locator";

import { changeElsewhere } from "#test/setup/away.ts";
import { alert, browserAt, openApp } from "#test/setup/browser.ts";
import { jonas } from "#test/setup/kiosk.ts";
import { button } from "#test/setup/pages/by-name.ts";
import { asSomebodyElse } from "#test/setup/segment-config.ts";

const name = HtmlLocator.label("Name");
const save = button("Save");
const saved = Locator.text(/^Saved\./u);
const sendTest = button("Send test mail");

const logo = LogoSchema.make(logoOf(300, 100));

const acme = BrandChangesSchema.make({
  logos: {},
  name: NewNameSchema.make("Acme"),
});

const logoOnly = BrandChangesSchema.make({
  logos: { light: Option.some(logo) },
});

layer(browserAt("/mails", { isSignedIn: true, sendsMails: true }), {
  buildPerTest: true,
})("the page about the mails", (it) => {
  it.effect("saves the name that the person wrote", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.expect(name).toHaveValue("Louver");

      yield* app.type(name, " ");

      yield* app.click(save);

      yield* app.expect(alert).toHaveText("Enter a name.");

      yield* app.type(name, "Acme\u2028Flags");

      yield* app.click(save);

      yield* app.expect(saved).toExist();

      yield* app.expect(name).toHaveValue("Acme Flags");
    })
  );

  it.effect(
    "saves only what the person changed, and keeps what another owner saved",
    () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        const saveElsewhere = changeElsewhere((louver) =>
          louver["mails.saveBrand"](acme)
        );

        yield* app.type(name, "Bakery");

        yield* app.type(name, "Louver ");

        yield* saveElsewhere;

        yield* app.expect(name).toHaveValue("Acme");

        yield* app.type(name, "Bakery");

        yield* changeElsewhere((louver) => louver["mails.saveBrand"](logoOnly));

        yield* app.expect(name).toHaveValue("Bakery");

        yield* app.click(save);

        yield* app.expect(saved).toExist();

        const { brand } = yield* asSomebodyElse((louver) =>
          louver["mails.settings"]()
        );

        assert.strictEqual(brand.name, "Bakery");

        assert.strictEqual(brand.logos?.light, logo);
      })
  );

  it.effect("says that the mail server took the test", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(sendTest);

      yield* app
        .expect(Locator.text(/^The mail server took the mail/u))
        .toExist();
    })
  );
});

layer(
  browserAt("/mails", {
    isSignedIn: true,
    mailProblem: "The mail server mail.example.com:587 answered 535 to AUTH.",
    sendsMails: true,
  })
)("a mail server that takes no mail", (it) => {
  it.effect("is named after a test, with its answer", () =>
    Effect.gen(function* () {
      const app = yield* openApp;

      yield* app.click(sendTest);

      yield* app
        .expect(alert)
        .toHaveText(
          "The test did not work. The mail server mail.example.com:587 answered 535 to AUTH."
        );
    })
  );
});

layer(browserAt("/mails", { isSignedIn: true }))(
  "an installation without mails",
  (it) => {
    it.effect("says which settings are missing", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app.expect(Locator.text(/MAIL_FROM and SMTP_URL/u)).toExist();

        yield* app.expect(sendTest).toBeAbsent();
      })
    );
  }
);

layer(browserAt("/mails", { isSignedIn: true, user: jonas }))(
  "somebody who is no owner",
  (it) => {
    it.effect("does not find the page", () =>
      Effect.gen(function* () {
        const app = yield* openApp;

        yield* app
          .expect(
            HtmlLocator.role("heading", { name: "This page does not exist" })
          )
          .toExist();

        yield* app
          .expect(HtmlLocator.role("link", { name: "Mails" }))
          .toBeAbsent();
      })
    );
  }
);
