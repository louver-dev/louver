import { UserSchema } from "@louver/contracts/user/user";
import { Button } from "@louver/ui/button";
import { ErrorText } from "@louver/ui/error-text";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { profileTexts } from "#dashboard/texts/areas/profile/profile-texts.ts";
import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

import { RunDownload } from "./run-download.ts";

const OutcomeSchema = Schema.Literals(["done", "failed", "none"]);

const Message = UiSchema.TaggedEnum({
  CompletedRunDownload: { outcome: OutcomeSchema },
  PressedDownload: {},
});

const DownloadOwnDataNoDeps = Html.component({
  message: Message,
  model: Schema.Struct({ outcome: OutcomeSchema }),
  name: "DownloadOwnData",
  props: Schema.Struct({ user: UserSchema }),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({ outcome: "none" }),
  update: {
    CompletedRunDownload: (state, { outcome }) => state.evolve({ outcome }),
    PressedDownload: (state) => {
      const about = usersTexts(state.reads.i18n).text("download.about");

      return state.evolve({ outcome: "none" }).run(
        RunDownload.make({ about, userId: state.props.user.id }).pipe(
          Command.match({
            onFailure: () =>
              Message.CompletedRunDownload({ outcome: "failed" }),
            onSuccess: () => Message.CompletedRunDownload({ outcome: "done" }),
          })
        )
      );
    },
  },
  view: (html, { outcome }) => {
    const { i18n } = html.reads;
    const texts = profileTexts(i18n);

    return html.div.class("grid justify-items-start gap-3").children(
      ErrorText(html).children(
        outcome === "failed" && i18n.text("form.unavailable")
      ),
      Button(html, {
        busy: html.isRunning(RunDownload),
        onPress: Message.PressedDownload(),
      }).children(texts.text("data.action")),
      html.p
        .attr("role", "status")
        .class("text-pretty text-soft empty:sr-only")
        .children(outcome === "done" && texts.text("data.done"))
    );
  },
});

/** The button that gives the signed-in user a file with what Louver stores about them. */
export const DownloadOwnData = DownloadOwnDataNoDeps.pipe(
  Component.provide(RunDownload.live)
);
