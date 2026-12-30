import { describe, it } from "@effect/vitest";
import { PercentInput } from "@louver/ui/percent-input";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as UiSchema from "effect/ui/UiSchema";

const Message = UiSchema.TaggedEnum({ ChangedShare: { text: Schema.String } });

const Share = Html.component({
  message: Message,
  model: Schema.Struct({ text: Schema.String }),
  name: "Share",
}).make({
  init: () => ({ text: "50" }),
  update: { ChangedShare: (_state, { text }) => ({ text }) },
  view: (html, { text }) =>
    html.div(
      PercentInput(html, {
        errorId: text === "50" ? undefined : "share-problem",
        key: "share",
        label: "Share",
        onUpdate: (next) => Message.ChangedShare({ text: next }),
        value: text,
      }),
      html.p.id("share-problem").children("Enter a number")
    ),
});

const share = HtmlLocator.label("Share");

describe(PercentInput, () => {
  it.effect("keeps a wrong text, and leads to what is wrong", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Share, {});

      scene
        .expect(share)
        .toHaveAttributes({
          "aria-describedby": false,
          "aria-invalid": "false",
        })
        .type(share, "half")
        .expect(share)
        .toHaveValue("half")
        .expect(share)
        .toHaveAttributes({
          "aria-describedby": "share-problem",
          "aria-invalid": "true",
        });
    })
  );
});
