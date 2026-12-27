import { assert, describe, it } from "@effect/vitest";
import { QrCode } from "@louver/ui/qr-code";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import { decodeQR } from "qr/decode.js";

const pixelsPerSquare = 4;
const channels = 4;
const white = 255;

const Code = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Code",
  props: Schema.Struct({ text: Schema.Redacted(Schema.String) }),
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.div.children(
      QrCode(html, { label: "Code for your app", text: html.props.text })
    ),
});

const readAsCamera = (html: string) => {
  const [, side = ""] = /viewBox="0 0 (?<side>\d+)/u.exec(html) ?? [];
  const width = Number(side) * pixelsPerSquare;
  const data = new Uint8Array(width * width * channels).fill(white);

  for (const [, left, top] of Str.matchAll(/M(?<left>\d+) (?<top>\d+)h1v1/gu)(
    html
  )) {
    for (const row of Arr.range(0, pixelsPerSquare - 1)) {
      const line = Number(top) * pixelsPerSquare + row;
      const start = (line * width + Number(left) * pixelsPerSquare) * channels;

      data.fill(0, start, start + pixelsPerSquare * channels);
    }
  }

  return decodeQR({ height: width, data, width });
};

describe(QrCode, () => {
  it.effect.prop(
    "gives a camera the same text back",
    [Schema.String.check(Schema.isPattern(/^[!-~]{1,200}$/u))],
    ([text]) =>
      Effect.gen(function* () {
        const { html } = yield* HtmlServer.renderToHtml(Code, {
          text: Redacted.make(text),
        });

        assert.strictEqual(readAsCamera(html), text);
      })
  );

  it.effect("has a name, and no text for screen readers", () =>
    Effect.gen(function* () {
      const { html } = yield* HtmlServer.renderToHtml(Code, {
        text: Redacted.make("a secret"),
      });

      assert.include(html, 'aria-label="Code for your app"');

      assert.notInclude(html, "a secret");
    })
  );
});
