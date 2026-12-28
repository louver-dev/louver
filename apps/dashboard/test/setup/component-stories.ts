import { SaveCookie } from "@louver/i18n/save-cookie";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Fn from "effect/Function";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as UiSchema from "effect/ui/UiSchema";

import { NameForm } from "../../src/components/form/name-form.ts";
import { PageState } from "../../src/components/page-state/page-state.ts";
import { Theme } from "../../src/components/theme/theme.ts";
import { preferencesAddress } from "../../src/routes.ts";
import { Texts } from "../../src/texts/i18n.ts";

const statuses = ["connection", "loading", "ready"] as const;

const ChangedStatus = UiSchema.TaggedEnum({
  Pressed: { status: Schema.Literals(statuses) },
});

/** The button that gives the data this status. */
export const switchTo = (status: (typeof statuses)[number]) =>
  HtmlLocator.role("button", { name: status });

const Section = Html.component({
  message: ChangedStatus,
  model: Schema.Struct({ status: Schema.Literals(statuses) }),
  name: "Section",
}).make({
  init: () => ({ status: "connection" }),
  update: { Pressed: (state, { status }) => state.evolve({ status }) },
  view: (html, { status }) =>
    html.div.children(
      ...Arr.map(statuses, (next) =>
        Button(html, { onPress: ChangedStatus.Pressed({ status: next }) })
          .key(next)
          .children(next)
      ),
      PageState(html, {
        onEmit: { Retried: () => ChangedStatus.Pressed({ status: "loading" }) },
        props: { size: "page", status },
        slots: { page: html.p("Content") },
      })
    ),
});

/** A page state with a button for each status of its data. */
export const SwitchedSection = Component.provide(Section, [
  {
    props: () => ({ language: "en" as const, timeZone: "UTC" }),
    provider: Texts,
  },
  { props: () => ({ theme: "light" as const }), provider: Theme },
]).pipe(Component.provide(SaveCookie.layer(preferencesAddress)));

/** The text in the field for the name `start`, after a person sent `typed` and Louver saved each name in `saved`. */
export const nameAfter = ({
  saved,
  start,
  typed,
}: {
  readonly saved: readonly string[];
  readonly start: string;
  readonly typed: Option.Option<string>;
}) => {
  const opened = NameForm.init(start);

  const form = Option.match(typed, {
    onNone: () => opened,
    onSome: (name) => Fn.pipe(opened, NameForm.change(name), NameForm.submit),
  });

  return Arr.reduce(saved, form, (now, name) => NameForm.follow(name)(now))
    .values.name;
};
