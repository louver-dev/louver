import type { Flag } from "@louver/contracts/flag/serving";
import type { EnvironmentId } from "@louver/contracts/id";
import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import { CopyText } from "@louver/ui/copy-text";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Str from "effect/String";
import type * as Html from "effect/ui/html/Html";

import type { Translator } from "#dashboard/texts/i18n.ts";

/** Who changed a flag last in an environment. It is missing until somebody configures the flag there. */
export const lastChangeIn = (
  { environments }: Flag,
  environmentId: EnvironmentId
) =>
  Arr.findFirst(
    environments,
    (environment) => environment.environmentId === environmentId
  ).pipe(Option.getOrUndefined)?.lastChange;

export interface FlagSummaryOptions {
  readonly environment: typeof EnvironmentSchema.Type;
  readonly i18n: Translator;
  /** Who changed it last in the environment, or nothing if nobody has configured it there. */
  readonly lastChange: ReturnType<typeof lastChangeIn>;
  readonly now: Date;
  readonly personOf: (userId: string | null) => string;
  /** The flag, or something else that has a key. */
  readonly subject: { readonly description: string; readonly key: string };
}

const LastChange = <M>(html: Html.H<M>, options: FlagSummaryOptions) => {
  const { environment, i18n, lastChange, now, personOf } = options;
  const isolate = (text: string) => html.bdi.children(text);

  if (lastChange === undefined) {
    return i18n.rich(
      "flag.notConfigured",
      { environment: isolate },
      { environment: environment.name }
    );
  }

  const { actorId, createdAt: changedAt } = lastChange;
  const time = i18n.relativeTime(changedAt, now);

  return [
    html.time
      .attrs({
        datetime: changedAt.toISOString(),
        title: i18n.dateTime(changedAt),
      })
      .children(
        Option.match(Option.fromNullOr(actorId), {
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

/** What a flag or a segment is for, its key, and who changed it last in the environment. */
export const FlagSummary = <M>(
  html: Html.H<M>,
  options: FlagSummaryOptions
) => {
  const { i18n, subject } = options;

  return html.div.children(
    Str.isNonEmpty(subject.description) &&
      html.p
        .class(
          "mt-1 max-w-[72ch] whitespace-pre-line text-pretty wrap-anywhere"
        )
        .children(subject.description),
    html.div
      .class("mt-1 flex flex-wrap items-center gap-x-3 text-sm text-soft")
      .children(
        CopyText(html, {
          key: subject.key,
          props: {
            texts: {
              copied: i18n.text("flag.copyKey.copied"),
              copy: i18n.text("flag.copyKey.copy"),
              failed: i18n.text("flag.copyKey.failed"),
            },
            value: subject.key,
          },
        }),
        html.span
          .class("min-w-0 wrap-anywhere")
          .children(LastChange(html, options))
      )
  );
};
