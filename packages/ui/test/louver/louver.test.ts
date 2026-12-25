import { describe, expect, it } from "@effect/vitest";
import { Louver } from "@louver/ui/louver";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Html from "effect/ui/html/Html";
import * as HtmlServer from "effect/ui/html/HtmlServer";

const TwoWindows = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "TwoWindows",
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.div(
      Louver(html, { key: "first", props: { size: "page", state: "error" } }),
      Louver(html, { key: "second", props: { size: "page", state: "missing" } })
    ),
});

describe(Louver, () => {
  it.effect("paints each window on a page with its own colors", () =>
    Effect.gen(function* () {
      const { html } = yield* HtmlServer.renderToHtml(TwoWindows, {});
      const ids = Arr.fromIterable(Str.matchAll(/(?<= id=")[^"]+/gu)(html));

      const used = Arr.fromIterable(Str.matchAll(/(?<=url\(#)[^)]+/gu)(html));

      expect(ids.flat()).toStrictEqual(Arr.dedupe(ids.flat()));
      expect(new Set(used.flat())).toStrictEqual(new Set(ids.flat()));
    })
  );
});
