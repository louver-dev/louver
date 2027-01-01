import {
  LogoSchema,
  MailBrandSchema,
  logoSize,
} from "@louver/contracts/mail/brand";
import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import { FilePicker, RefusalSchema } from "@louver/ui/file-picker";
import * as ByteSize from "effect/ByteSize";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";

import { mailsTexts } from "#dashboard/texts/areas/mails/mails-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { ReadLogo } from "./read-logo.ts";

const megabytes = 10;
const pixelsPerPoint = 2;

const ChooseButton = Html.ref("ChooseLogo", "button");

const screens = {
  dark: "border-[#2a2b2c] bg-[#121314] text-[#f4f4f2]",
  light: "border-[#e6e6e4] bg-[#fafaf9] text-[#191a1a]",
};

const Events = UiSchema.TaggedEnum({
  Changed: { logo: Schema.Option(LogoSchema) },
  Kept: {},
  Started: {},
});

const Message = UiSchema.TaggedEnum({
  CompletedReadLogo: { logo: Schema.Option(LogoSchema) },
  PickedFile: { file: Schema.instanceOf(File) },
  PressedRemove: {},
  RefusedFile: { reason: RefusalSchema },
});

/** Chooses the logo for a light or for a dark screen, and shows the head of a mail there. It shows the light logo until there is a dark one, because mails do the same. `Started` says that it reads a file, and then `Changed` or `Kept` follows. */
export const LogoField = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    problem: Schema.Literals(["none", "unreadable", ...RefusalSchema.literals]),
  }),
  name: "LogoField",
  props: Schema.Struct({
    logos: MailBrandSchema.fields.logos,
    name: Schema.String,
    theme: Schema.Literals(["dark", "light"]),
  }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ problem: "none" }),
  update: {
    CompletedReadLogo: (state, { logo }) =>
      Option.isNone(logo)
        ? state.evolve({ problem: "unreadable" }).emit(Events.Kept())
        : state.emit(Events.Changed({ logo })),
    PickedFile: (state, { file }) =>
      state
        .evolve({ problem: "none" })
        .run(
          ReadLogo.make({ file }).pipe(
            Command.map((logo) => Message.CompletedReadLogo({ logo }))
          )
        )
        .emit(Events.Started()),
    PressedRemove: (state) =>
      state
        .evolve({ problem: "none" })
        .run(
          Command.interrupt(ReadLogo),
          HtmlCommand.Focus.make({ ref: ChooseButton }).pipe(Command.asNoop)
        )
        .emit(Events.Changed({ logo: Option.none() })),
    RefusedFile: (state, { reason }) => state.evolve({ problem: reason }),
  },
  view: (html, { problem }) => {
    const { logos, name, theme } = html.props;
    const texts = mailsTexts(html.reads.i18n);
    const shown = logos?.[theme] ?? logos?.light;

    const image = () => {
      if (shown === undefined) {
        return false;
      }

      const { height, width } = logoSize(shown);

      return html.img
        .attrs({
          alt: texts.text("logo"),
          height: String(Math.ceil(height / pixelsPerPoint)),
          src: `data:image/png;base64,${shown}`,
          width: String(Math.ceil(width / pixelsPerPoint)),
        })
        .class("mb-2 block h-auto max-w-full");
    };

    const caption = `mail-logo-${theme}`;
    const isDisabled = theme === "dark" && logos === undefined;

    return FilePicker(html, {
      isDisabled,
      accept: ["image/*"],
      children: (open) => [
        html.figure.class("grid gap-2").children(
          html.div
            .class(
              "flex min-h-24 flex-col justify-end rounded-lg border p-4 text-md font-semibold wrap-anywhere",
              screens[theme]
            )
            .children(
              html.div.attr("role", "status").children(image()),
              html.p.children(name)
            ),
          html.figcaption
            .id(caption)
            .class("text-sm text-soft")
            .children(texts.text(`preview.${theme}`)),
          !isDisabled &&
            html.div.class("flex flex-wrap gap-2").children(
              Button(html, {
                busy: html.isRunning(ReadLogo),
                element: open.ref(ChooseButton),
              })
                .id(`${caption}-choose`)
                .attr("aria-labelledby", `${caption}-choose ${caption}`)
                .children(texts.text("choose")),
              logos?.[theme] !== undefined &&
                Button(html, {
                  onPress: Message.PressedRemove(),
                  variant: "quiet",
                })
                  .id(`${caption}-remove`)
                  .attr("aria-labelledby", `${caption}-remove ${caption}`)
                  .children(texts.text("remove"))
            ),
          ErrorText(html).children(
            problem !== "none" &&
              texts.text(`problem.${problem}`, {
                megabytes: String(megabytes),
              })
          )
        ),
      ],
      maxSize: ByteSize.megabytes(megabytes),
      onPick: (file) => Message.PickedFile({ file }),
      onRefuse: (reason) => Message.RefusedFile({ reason }),
    });
  },
});
