import { assert, describe, it } from "@effect/vitest";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Record from "effect/Record";

import { writeLetter } from "#mail/letter.ts";
import { colors, font } from "#mail/look.ts";

const letter = {
  button: { href: "https://flags.example.com/#token", label: "Open" },
  language: "en",
  note: "A note.",
  paragraphs: ["The first text.", "The second text."],
  subject: "A subject",
  title: "Hello <b>Ada</b> & Bob",
};

describe("the look", () => {
  it("comes from the dashboard, in a form that mails know", () => {
    const color = /^#(?:[\da-f]{3}|[\da-f]{6})$/u;

    for (const [name, { dark, light }] of Record.toEntries(colors)) {
      assert.match(light, color, name);

      assert.match(dark, color, name);
    }

    assert.include(font, "sans-serif");
  });
});

it.effect("a name in a letter stays text", () =>
  Effect.gen(function* () {
    const { html, text } = yield* writeLetter(letter, { name: "Louver" });

    assert.include(html, "Hello &lt;b&gt;Ada&lt;/b&gt; &amp; Bob");

    assert.include(text, letter.title);
  })
);

it.effect("the name stands beside the logo, which shows twice as sharp", () =>
  Effect.gen(function* () {
    const { html, pictures } = yield* writeLetter(letter, {
      logos: { light: { height: 100, png: "", width: 301 } },
      name: "Acme",
    });

    const [image = ""] = /<img[^>]*>/u.exec(html) ?? [];

    assert.include(image, 'width="151"');

    assert.include(image, 'height="50"');

    assert.deepStrictEqual(
      Arr.map(pictures, ({ id }) => `cid:${id}`),
      Arr.fromNullishOr(/(?<=src=")[^"]+/u.exec(image)?.[0])
    );

    assert.include(html, "Acme</th>");
  })
);
