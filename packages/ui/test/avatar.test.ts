import { describe, it } from "@effect/vitest";
import { Avatar } from "@louver/ui/avatar";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";

const Person = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Person",
  props: Schema.Struct({ name: Schema.String }),
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.p.attr("role", "status").children(Avatar(html, html.props.name)),
});

describe(Avatar, () => {
  it.effect.each([
    { initials: "LH", name: " lena  hofmann" },
    { initials: "J", name: "Jonas" },
    { initials: "🦊J", name: "🦊 Jonas" },
    { initials: "👩‍💻🇩🇪", name: "👩‍💻 🇩🇪" },
  ])("shows $initials for $name", ({ initials, name }) =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Person, { name });

      scene.expect(HtmlLocator.role("status")).toHaveText(initials);
    })
  );
});
