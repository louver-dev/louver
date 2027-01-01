import { assert, it } from "@effect/vitest";
import { writeLetter } from "@louver/mail/letter";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Result from "effect/Result";
import * as Str from "effect/String";

import { useScreen } from "#test/setup/screen.ts";

const picture = { height: 80, png: "", width: 240 };
const both = { dark: picture, light: picture };

const letter = {
  language: "en",
  note: "A note.",
  paragraphs: [],
  subject: "A subject",
  title: "Hello",
};

const openLetter = Effect.fnUntraced(function* (
  brand: Parameters<typeof writeLetter>[1],
  label: string
) {
  const { html } = yield* writeLetter(
    { ...letter, button: { href: "https://flags.example.com/", label } },
    brand
  );

  const frame = yield* Effect.acquireRelease(
    Effect.sync(() => document.createElement("iframe")),
    (placed) =>
      Effect.sync(() => {
        placed.remove();
      })
  );

  yield* Effect.callback((resume) => {
    frame.addEventListener("load", () => {
      resume(Effect.void);
    });

    frame.srcdoc = html;

    document.body.append(frame);
  });

  return yield* Effect.fromNullishOr(frame.contentWindow);
});

const showMail = Effect.fnUntraced(function* (options: {
  readonly knowsStyles: boolean;
  readonly logos: typeof both | { readonly light: typeof picture };
}) {
  const mail = yield* openLetter(
    { logos: options.logos, name: "Acme" },
    "Open"
  );

  if (!options.knowsStyles) {
    mail.document.querySelector("style")?.remove();
  }

  const isDark = mail.matchMedia("(prefers-color-scheme: dark)").matches;

  return {
    knowsStyles: mail.document.styleSheets.length === 1,
    theme: isDark ? "dark" : "light",
    visible: Arr.filterMap([...mail.document.images], (image) =>
      image.checkVisibility()
        ? Result.succeed(image.getAttribute("src"))
        : Result.failVoid
    ),
  };
});

it.effect.each([
  { expected: "logo", knowsStyles: true, logos: both, theme: "light" },
  { expected: "logo-dark", knowsStyles: true, logos: both, theme: "dark" },
  { expected: "logo", knowsStyles: false, logos: both, theme: "dark" },
  {
    expected: "logo",
    knowsStyles: true,
    logos: { light: picture },
    theme: "dark",
  },
] as const)(
  "a mail shows only $expected on a $theme screen (styles: $knowsStyles)",
  ({ expected, knowsStyles, logos, theme }) =>
    Effect.gen(function* () {
      yield* useScreen(theme);

      const shown = yield* showMail({ knowsStyles, logos });

      assert.deepStrictEqual(shown, {
        knowsStyles,
        theme,
        visible: [`cid:${expected}@louver`],
      });
    })
);

it.effect("a long name without spaces is not wider than the screen", () =>
  Effect.gen(function* () {
    const name = Str.repeat(100)("W");
    const mail = yield* openLetter({ name }, name);
    const page = mail.document.documentElement;

    assert.strictEqual(page.scrollWidth, page.clientWidth);
  })
);
