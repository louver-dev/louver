import { describe, it } from "@effect/vitest";
import { Table } from "@louver/ui/table";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlScene from "effect/ui/html/testing/HtmlScene";
import * as Locator from "effect/ui/testing/Locator";

const Tokens = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Tokens",
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.section(
      html.h2.id("tokens").children("Tokens"),
      Table(html, {
        actionColumn: "Delete",
        columns: ["Token", "Expires"],
        labelledBy: "tokens",
        rows: [
          {
            action: html.button.children("Delete"),
            cells: [{ text: "Never" }],
            key: "release",
            note: "ends with x7Kq",
            title: "Release script",
          },
        ],
      })
    ),
});

describe(Table, () => {
  it.effect("names the table, its columns and its rows", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Tokens, {});

      scene
        .expect(HtmlLocator.role("table", { name: "Tokens" }))
        .toExist()
        .expect(HtmlLocator.role("columnheader", { name: "Expires" }))
        .toExist()
        .expect(HtmlLocator.role("columnheader", { name: "Delete" }))
        .toExist()
        .expect(
          Locator.inside(
            HtmlLocator.role("rowheader"),
            Locator.text("Release script")
          )
        )
        .toExist()
        .expect(HtmlLocator.role("cell", { name: "Never" }))
        .toHaveAttribute("data-column", "Expires");
    })
  );
});
