import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { CopyText } from "@louver/ui/copy-text";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import { servingIn } from "../../domain/serving.ts";
import type { Flag } from "../../domain/serving.ts";
import type { Translator } from "../../texts/i18n.ts";

export interface FlagSummaryOptions {
  readonly environment: typeof EnvironmentSchema.Type;
  readonly flag: Flag;
  readonly i18n: Translator;
  readonly now: Date;
  readonly personOf: (userId: string | null) => string;
}

const LastChange = <M>(html: Html.H<M>, options: FlagSummaryOptions) => {
  const { environment, flag, i18n, now, personOf } = options;
  const { changedAt, changedBy, state } = servingIn(flag, environment.id);
  const isolate = (text: string) => html.bdi.children(text);

  if (state === "new") {
    return i18n.rich(
      "flag.notConfigured",
      { environment: isolate },
      { environment: environment.name }
    );
  }

  const time = i18n.relativeTime(changedAt, now);

  return [
    html.time
      .attrs({
        datetime: changedAt.toISOString(),
        title: i18n.dateTime(changedAt),
      })
      .children(
        Option.match(changedBy, {
          onNone: () => [i18n.text("flag.changed", { time })],
          onSome: (userId) =>
            i18n.rich(
              "flag.changedBy",
              { person: isolate },
              { person: personOf(userId), time }
            ),
        })
      ),
  ];
};

/** What a flag is for, its key, and who changed it last in the environment. */
export const FlagSummary = <M>(
  html: Html.H<M>,
  options: FlagSummaryOptions
) => {
  const { flag, i18n } = options;

  return html.div.children(
    Str.isNonEmpty(flag.description) &&
      html.p
        .class(
          "mt-1 max-w-[72ch] whitespace-pre-line text-pretty wrap-anywhere"
        )
        .children(flag.description),
    html.div
      .class("mt-1 flex flex-wrap items-center gap-x-3 text-sm text-soft")
      .children(
        CopyText(html, {
          key: flag.key,
          props: {
            texts: {
              copied: i18n.text("flag.copyKey.copied"),
              copy: i18n.text("flag.copyKey.copy"),
              failed: i18n.text("flag.copyKey.failed"),
            },
            value: flag.key,
          },
        }),
        html.span
          .class("min-w-0 wrap-anywhere")
          .children(LastChange(html, options))
      )
  );
};
