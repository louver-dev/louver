import { SaveCookie } from "@louver/i18n/save-cookie";
import { Button } from "@louver/ui/button";
import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as Fn from "effect/Function";
import * as Num from "effect/Number";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlLocator from "effect/ui/html/testing/HtmlLocator";
import * as HtmlPlay from "effect/ui/html/testing/HtmlPlay";
import * as UiSchema from "effect/ui/UiSchema";

import { NameForm } from "#dashboard/components/form/name-form.ts";
import { PageState } from "#dashboard/components/page-state/page-state.ts";
import { Theme } from "#dashboard/components/theme/theme.ts";
import { SignInPage } from "#dashboard/pages/sign-in.ts";
import { preferencesAddress } from "#dashboard/routes.ts";
import { NextPage } from "#dashboard/session/credentials/next-page.ts";
import { RightAddress } from "#dashboard/session/right-address.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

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

const englishVisitor = [
  {
    props: () => ({ language: "en" as const, timeZone: "UTC" }),
    provider: Texts,
  },
  { props: () => ({ theme: "light" as const }), provider: Theme },
] as const;

/** A page state with a button for each status of its data. */
export const SwitchedSection = Component.provide(Section, englishVisitor).pipe(
  Component.provide(SaveCookie.layer(preferencesAddress))
);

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

const SignIn = Component.provide(SignInPage, englishVisitor).pipe(
  Component.provide(SaveCookie.layer(preferencesAddress))
);

/** Opens the sign-in and counts how often it loads the next page before anybody signs in. People can sign in at the `rightAddress`, or here if there is none. */
export const earlyLoads = Effect.fnUntraced(function* (
  rightAddress: Option.Option<string> = Option.none()
) {
  const loads = yield* Ref.make(0);

  yield* HtmlPlay.make(SignIn, {}).pipe(
    Effect.provideService(
      NextPage,
      Ref.update(loads, Num.increment).pipe(Effect.as(Option.none()))
    ),
    Effect.provideService(RightAddress, Effect.succeed(rightAddress))
  );

  return yield* Ref.get(loads);
});
