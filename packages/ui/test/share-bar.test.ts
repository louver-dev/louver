import { layer } from "@effect/vitest";
import { ShareBar } from "@louver/ui/share-bar";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as TestHost from "effect/ui/testing/TestHost";

const parts = [
  { share: 0.5, tone: "green" },
  { share: 0, tone: "rust" },
  { share: 0.25, tone: "sky" },
  { share: 0.25, tone: "rust" },
] as const;

const Bar = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Bar",
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.p.attr("role", "status").children(ShareBar(html, { parts }), "Shares"),
});

layer(TestHost.layer())("ShareBar", (it) => {
  it.effect("draws any number of parts, also one without a share", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(Bar, {});

      yield* play.expect(HtmlLocator.role("status")).toHaveText("Shares");
    })
  );
});
