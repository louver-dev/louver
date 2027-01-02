import {
  LogoSchema,
  MailBrandSchema,
  logoLimits,
} from "@louver/contracts/mail/brand";
import type { MailBrand } from "@louver/contracts/mail/brand";
import {
  BrandChangesSchema,
  changeBrand,
} from "@louver/contracts/mail/brand-changes";
import type { BrandChanges } from "@louver/contracts/mail/brand-changes";
import { MailRpcs } from "@louver/rpc/mails";
import { Form } from "@louver/ui/form";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Str from "effect/String";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiRpc from "effect/ui/UiRpc";
import * as UiSchema from "effect/ui/UiSchema";

import { LouverClient } from "#dashboard/api/services/louver-client.ts";
import { FormEnd } from "#dashboard/components/form/form-end.ts";
import { NameForm } from "#dashboard/components/form/name-form.ts";
import { NameField } from "#dashboard/projects/changes/name-field.ts";
import { ListEntries } from "#dashboard/projects/queries/project/list-entries.ts";
import { changeLayer } from "#dashboard/session/change-layer.ts";
import { mailsTexts } from "#dashboard/texts/areas/mails/mails-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { GetMailSettings } from "./get-mail-settings.ts";
import { LogoField } from "./logo-field.ts";

class RunSaveBrand extends UiRpc.CommandService<RunSaveBrand>()(
  "mails/RunSaveBrand",
  {
    client: LouverClient,
    group: MailRpcs,
    invalidates: () => [GetMailSettings, ListEntries],
    tag: "mails.saveBrand",
  }
) {}

const ThemeSchema = Schema.Literals(["dark", "light"]);

const Message = UiSchema.TaggedEnum({
  ChangedName: { name: Schema.String },
  ChangedSavedBrand: {},
  ChangedLogo: { logo: Schema.Option(LogoSchema), theme: ThemeSchema },
  FailedRunSaveBrand: {},
  KeptLogo: { theme: ThemeSchema },
  StartedLogo: { theme: ThemeSchema },
  SubmittedForm: {},
  SucceededRunSaveBrand: { changes: BrandChangesSchema },
});

const isSame = (first: MailBrand, second: MailBrand) =>
  first.name === second.name &&
  first.logos?.dark === second.logos?.dark &&
  first.logos?.light === second.logos?.light;

const withoutBreaks = Str.replaceAll(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ");

const decodeName = Schema.decodeOption(MailBrandSchema.fields.name);

const ModelSchema = Schema.Struct({
  form: NameForm.State,
  logos: BrandChangesSchema.fields.logos,
  outcome: Schema.Literals(["failed", "none", "saved", "saving"]),
  reading: Schema.Array(ThemeSchema),
  saved: MailBrandSchema,
});

const unsavedLogos = (
  { dark, light }: BrandChanges["logos"],
  { logos: saved }: MailBrand
) => ({
  ...(dark && Option.getOrUndefined(dark) !== saved?.dark && { dark }),
  ...(light && Option.getOrUndefined(light) !== saved?.light && { light }),
});

const withLogo = (
  logos: BrandChanges["logos"],
  theme: typeof ThemeSchema.Type,
  logo: Option.Option<typeof LogoSchema.Type>
) =>
  theme === "light" && Option.isNone(logo)
    ? { dark: logo, light: logo }
    : { ...logos, [theme]: logo };

const without =
  (theme: typeof ThemeSchema.Type) =>
  (reading: (typeof ModelSchema.Type)["reading"]) =>
    Arr.filter(reading, (other) => other !== theme);

const BrandFormNoDeps = Html.component({
  message: Message,
  model: ModelSchema,
  name: "BrandForm",
  props: Schema.Struct({ brand: MailBrandSchema }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: ({ props }) => ({
    form: NameForm.init(props.brand.name),
    logos: {},
    outcome: "none",
    reading: [],
    saved: props.brand,
  }),
  onPropsChange: ({ brand }, { brand: previous }) =>
    isSame(brand, previous) ? undefined : Message.ChangedSavedBrand(),
  update: {
    ChangedName: (state, { name }) =>
      state.evolve({
        form: NameForm.change(withoutBreaks(name)),
        outcome: "none",
      }),
    ChangedSavedBrand: (state) =>
      state.evolve({
        form:
          Str.trim(state.model.form.values.name) === state.model.saved.name
            ? () => NameForm.init(state.props.brand.name)
            : NameForm.follow(state.props.brand.name),
        logos: unsavedLogos(
          unsavedLogos(state.model.logos, state.model.saved),
          state.props.brand
        ),
        saved: state.props.brand,
      }),
    ChangedLogo: (state, { logo, theme }) =>
      state.evolve({
        logos: withLogo(state.model.logos, theme, logo),
        outcome: "none",
        reading: without(theme),
      }),
    FailedRunSaveBrand: (state) => state.evolve({ outcome: "failed" }),
    KeptLogo: (state, { theme }) => state.evolve({ reading: without(theme) }),
    StartedLogo: (state, { theme }) =>
      state.evolve({ reading: Arr.append(theme) }),
    SubmittedForm: (state) => {
      const { form, logos, saved } = state.model;
      const next = state.evolve({ form: NameForm.submit, outcome: "none" });

      return NameForm.value(form).pipe(
        Option.flatMap(decodeName),
        Option.match({
          onNone: () => next,
          onSome: (name) => {
            const changes = {
              logos: unsavedLogos(logos, saved),
              ...(name !== saved.name && { name }),
            };

            return next.evolve({ outcome: "saving" }).run(
              RunSaveBrand.make(changes).pipe(
                Command.match({
                  onFailure: () => Message.FailedRunSaveBrand(),
                  onSuccess: () => Message.SucceededRunSaveBrand({ changes }),
                })
              )
            );
          },
        })
      );
    },
    SucceededRunSaveBrand: (state, { changes }) =>
      state.evolve({
        outcome: (outcome) => (outcome === "saving" ? "saved" : outcome),
        saved: changeBrand(state.model.saved, changes),
      }),
  },
  view: (html, { form, logos, outcome, reading, saved }) => {
    const { i18n } = html.reads;
    const texts = mailsTexts(i18n);

    const shown = changeBrand(saved, { logos });

    const logoField = (theme: typeof ThemeSchema.Type) =>
      LogoField(html, {
        key: theme,
        onEmit: {
          Changed: ({ logo }) => Message.ChangedLogo({ logo, theme }),
          Kept: () => Message.KeptLogo({ theme }),
          Started: () => Message.StartedLogo({ theme }),
        },
        props: { theme, logos: shown.logos, name: form.values.name },
      });

    return Form(html, {
      children: [
        NameField(html, {
          form,
          i18n,
          onChange: (name) => Message.ChangedName({ name }),
        }),
        html.div
          .attrs({ "aria-labelledby": "mail-logo", role: "group" })
          .class("grid gap-3")
          .children(
            html.p
              .id("mail-logo")
              .class("font-semibold")
              .children(texts.text("logo")),
            html.div
              .class("grid grid-cols-2 gap-3")
              .children(logoField("light"), logoField("dark")),
            html.p.class("text-sm text-pretty text-soft").children(
              texts.text("logoHint", {
                height: String(logoLimits.height),
                width: String(logoLimits.width),
              })
            )
          ),
        FormEnd(html, {
          i18n,
          error:
            outcome === "failed" ? i18n.text("form.unanswered") : undefined,
          isBusy:
            html.isRunning(RunSaveBrand) ||
            Arr.isReadonlyArrayNonEmpty(reading),
          submit: texts.text("save"),
          success: outcome === "saved" ? texts.text("saved") : undefined,
          variant: "primary",
        }),
      ],
      element: html.form
        .attrs({ "aria-labelledby": "mail-brand", novalidate: "" })
        .class("grid gap-5"),
      onSubmit: Message.SubmittedForm(),
    });
  },
});

/** The form that changes the name and the logo in the mails. It keeps and sends only what the owner changed, so everything else follows what other owners save. */
export const BrandForm = BrandFormNoDeps.pipe(
  Component.provide(changeLayer(RunSaveBrand))
);
