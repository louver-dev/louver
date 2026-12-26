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

const Members = Html.component({
  message: Schema.Never,
  model: Schema.Struct({}),
  name: "Members",
}).make({
  init: () => ({}),
  update: (state) => state.model,
  view: (html) =>
    html.section(
      html.h2.id("members").children("Members"),
      Table(html, {
        columns: ["Member", "Role"],
        labelledBy: "members",
        rows: [
          {
            cells: [
              {
                content: html.input.attrs({
                  "aria-label": "Mira is an admin",
                  type: "checkbox",
                }),
              },
            ],
            href: "/members/mira",
            key: "mira",
            note: "mira@example.com",
            tag: "New",
            title: "Mira",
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

  it.effect("has room for a control and a link, and needs no actions", () =>
    Effect.gen(function* () {
      const scene = yield* HtmlScene.make(Members, {});
      const cell = HtmlLocator.role("cell");

      scene
        .expect(HtmlLocator.role("link", { name: "Mira" }))
        .toHaveAttribute("href", "/members/mira")
        .expect(
          Locator.text("New").pipe(
            Locator.inside(HtmlLocator.role("rowheader"))
          )
        )
        .toExist()
        .expect(cell)
        .toHaveAttribute("data-column", "Role")
        .expect(
          HtmlLocator.role("checkbox", { name: "Mira is an admin" }).pipe(
            Locator.inside(cell)
          )
        )
        .toExist()
        .expect(HtmlLocator.role("columnheader"))
        .toHaveCount(2);
    })
  );
});
