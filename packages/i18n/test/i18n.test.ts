import { layer } from "@effect/vitest";
import * as I18n from "@louver/i18n/i18n";
import { SaveCookie } from "@louver/i18n/save-cookie";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";
import * as UiSchema from "effect/ui/UiSchema";
import { describe, expect, it } from "vite-plus/test";

const { areaTexts, Message, preferencesOf, Provider, translator } = I18n.make({
  cookies: { language: "language", timeZone: "time-zone" },
  source: {
    language: "en",
    texts: {
      greeting: "Hello {{name}}",
      people: {
        count_one: "{{count}} person",
        count_other: "{{count}} people",
        rule: "Then <name>{{person}}</name> gets <value/>",
      },
    },
  },
  translations: {
    de: {
      greeting: "Hallo {{name}}",
      people: {
        count_one: "{{count}} Person",
        count_other: "{{count}} Personen",
        rule: "Dann <value/> kommt zu <name>{{person}}</name>",
      },
    },
  },
});

const english = translator({ language: "en", timeZone: "UTC" });
const german = translator({ language: "de", timeZone: "UTC" });

describe("the texts", () => {
  it("fill in values and choose the plural", () => {
    expect(german.text("greeting", { name: "Mira & Jonas" })).toBe(
      "Hallo Mira & Jonas"
    );

    expect(english.text("people.count", { count: 1 })).toBe("1 person");
    expect(german.text("people.count", { count: 3 })).toBe("3 Personen");
  });

  it("write a number with the separators of the language", () => {
    expect(english.text("people.count", { count: 6000 })).toBe("6,000 people");
    expect(german.text("people.count", { count: 6000 })).toBe("6.000 Personen");
  });

  it("put the elements where the language needs them", () => {
    const elements = {
      name: (text: string) => ({ bold: text }),
      value: () => ({ bold: "on" }),
    };

    const values = { person: "A <value/>" };

    expect(english.rich("people.rule", elements, values)).toStrictEqual([
      "Then ",
      { bold: "A <value/>" },
      " gets ",
      { bold: "on" },
    ]);

    expect(german.rich("people.rule", elements, values)).toStrictEqual([
      "Dann ",
      { bold: "on" },
      " kommt zu ",
      { bold: "A <value/>" },
    ]);
  });
});

const cartTexts = areaTexts({
  source: {
    items_one: "{{count}} item",
    items_other: "{{count}} items",
    terms: "Read the <link>terms</link> first.",
    title: "Cart",
  },
  translations: {
    de: {
      items_one: "{{count}} Artikel",
      items_other: "{{count}} Artikel",
      terms: "Lies zuerst die <link>Bedingungen</link>.",
      title: "Warenkorb",
    },
  },
});

const lateEvening = DateTime.toDateUtc(
  DateTime.makeUnsafe("2026-12-25T23:30:00Z")
);

describe("the texts of an area", () => {
  it("follow the language and the time zone of the main texts", () => {
    const inBerlin = cartTexts(
      translator({ language: "de", timeZone: "Europe/Berlin" })
    );

    expect(cartTexts(english).text("title")).toBe("Cart");
    expect(inBerlin.text("title")).toBe("Warenkorb");
    expect(inBerlin.date(lateEvening)).toBe("26.12.2026");
  });

  it("choose the plural and draw the elements", () => {
    expect(cartTexts(english).text("items", { count: 1 })).toBe("1 item");
    expect(cartTexts(english).text("items", { count: 3 })).toBe("3 items");

    expect(
      cartTexts(german).rich("terms", { link: (text) => ({ href: text }) })
    ).toStrictEqual(["Lies zuerst die ", { href: "Bedingungen" }, "."]);
  });

  it("need a translation of every text", () => {
    const unfinishedTexts = areaTexts({
      source: { lead: "All your items.", title: "Cart" },
      // @ts-expect-error -- The German lead is missing.
      translations: { de: { title: "Warenkorb" } },
    });

    expect(unfinishedTexts(german).text("lead")).toBe("All your items.");
  });
});

describe("the preferences of a request", () => {
  it.for([
    {
      expected: { language: "de", timeZone: "Europe/Berlin" },
      request: {
        acceptLanguage: "en",
        cookies: { language: "de", "time-zone": "Europe/Berlin" },
      },
      title: "come from the cookies",
    },
    {
      expected: { language: "de", timeZone: "UTC" },
      request: {
        acceptLanguage: "fr, de-AT;q=0.8, en;q=0.5",
        cookies: { language: "xx", "time-zone": "Nowhere/Land" },
      },
      title: "come from the browser if the cookies are wrong",
    },
    {
      expected: { language: "en", timeZone: "UTC" },
      request: { acceptLanguage: "fr", cookies: {} },
      title: "are the source language and UTC otherwise",
    },
  ])("$title", ({ expected, request }) => {
    expect(preferencesOf(request)).toStrictEqual(expected);
  });
});

const PageMessage = UiSchema.TaggedEnum({ PressedGerman: {} });

const Page = Html.component({
  message: PageMessage,
  model: Schema.Struct({}),
  name: "Page",
  reads: { i18n: Provider },
}).make({
  init: () => ({}),
  update: {
    PressedGerman: (state) =>
      state.send(Provider, Message.ChangedLanguage({ language: "de" })),
  },
  view: (html) =>
    html.button
      .on("click", PageMessage.PressedGerman())
      .children(html.reads.i18n.text("greeting", { name: "Mira" })),
});

const App = Component.provide(Page, [
  {
    props: () => ({ language: "en" as const, timeZone: "UTC" }),
    provider: Provider,
  },
]).pipe(Component.provide(SaveCookie.toLayer(() => Effect.void)));

layer(TestHost.layer(), { buildPerTest: true })("the provider", (test) => {
  test.effect("switches the language in place", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(App, {});
      const button = HtmlLocator.role("button");

      yield* play.expect(button).toHaveText("Hello Mira");

      yield* play.click(button);

      yield* play.expect(button).toHaveText("Hallo Mira");
    })
  );
});
