import { assert, layer } from "@effect/vitest";
import { SaveCookie } from "@louver/i18n/save-cookie";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as UiSchema from "effect/ui/UiSchema";

import { MoreRows } from "#dashboard/projects/components/more-rows.ts";
import { preferencesAddress } from "#dashboard/routes.ts";
import { Texts } from "#dashboard/texts/i18n.ts";
import { browserAt } from "#test/setup/browser.ts";
import { button } from "#test/setup/pages/by-name.ts";

const Events = UiSchema.TaggedEnum({
  FocusedRow: { place: Schema.Natural },
  WantedMore: {},
});

const ListNoDeps = Html.component({
  events: Events,
  message: Events,
  model: Schema.Struct({}),
  name: "List",
  props: Schema.Struct({
    asked: Schema.Natural,
    found: Schema.Natural,
    query: Schema.String,
  }),
}).make({
  init: () => ({}),
  update: {
    FocusedRow: (state, event) => state.emit(event),
    WantedMore: (state, event) => state.emit(event),
  },
  view: (html) => {
    const { asked, found, query } = html.props;

    return html.div.children(
      MoreRows(html, {
        end: "",
        more: "Show more",
        onFocus: (place) => Events.FocusedRow({ place }),
        onMore: Events.WantedMore(),
        page: {
          asked,
          count: found,
          question: { language: "en", query },
          rows: Arr.range(1, Math.min(asked, found)),
        },
        rowLook: "",
      })
    );
  },
});

const english = { language: "en", timeZone: "UTC" } as const;

const List = Component.provide(ListNoDeps, [
  { props: () => english, provider: Texts },
]).pipe(Component.provide(SaveCookie.layer(preferencesAddress)));

const more = button("Show more");
const first = { asked: 50, found: 51, query: "app" };
const other = { ...first, found: 75, query: "" };

layer(browserAt("/"), { buildPerTest: true })("the button for more", (it) => {
  it.effect.each([
    { next: { ...first, found: 50 }, reason: "a row went away" },
    {
      next: { ...first, found: 3, query: "app 7" },
      reason: "a search found less",
    },
  ])("does not lead the keyboard after $reason", ({ next }) =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(List, first);

      yield* play.focus(more);

      play.root.setProps(next);

      yield* play.expect(more).toBeAbsent();

      play.root.setProps(other);

      yield* play.expect(more).toExist();

      play.root.setProps({ ...other, asked: 100 });

      yield* play.expect(more).toBeAbsent();

      assert.deepStrictEqual(play.root.emitted, []);
    })
  );

  it.effect("leads the keyboard on after a search that keeps it", () =>
    Effect.gen(function* () {
      const play = yield* HtmlPlay.make(List, first);

      yield* play.focus(more);

      play.root.setProps(other);

      yield* play.expect(more).toBeFocused();

      play.root.setProps({ ...other, asked: 100 });

      yield* play.expect(more).toBeAbsent();

      assert.deepStrictEqual(play.root.emitted, [
        Events.FocusedRow({ place: 50 }),
      ]);
    })
  );
});
