import type { EntryTimesSchema } from "@louver/contracts/audit/entry-times";
import { EntryTimeSchema } from "@louver/contracts/audit/entry-times";
import { Dialog } from "@louver/ui/dialog";
import { SelectField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import * as Equal from "effect/Equal";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";
import type * as Query from "effect/ui/Query";

import { hasArrived } from "#dashboard/api/known-items.ts";
import { DialogForm } from "#dashboard/components/form/dialog-form.ts";
import {
  loadStatus,
  withoutValue,
} from "#dashboard/components/page-state/load.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { installationLogTexts } from "#dashboard/texts/areas/installation-log/installation-log-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { savedTimes } from "./get-entry-times.ts";
import type { GetEntryTimes } from "./get-entry-times.ts";
import { changesIn } from "./picked-times.ts";
import type { PickedTimesSchema } from "./picked-times.ts";

/** What `TimesDialog` shows: the two times, and how many entries are older. Nobody can save while that number is not the newest one. */
export const TimesQuestion = <M>(
  html: Html.H<M>,
  options: {
    readonly answer: Query.Result<typeof GetEntryTimes>;
    readonly hasFailed: boolean;
    readonly i18n: Translator;
    readonly isBusy: boolean;
    readonly isOpen: boolean;
    readonly onClose: M;
    readonly onPick: (choice: {
      readonly kind: keyof typeof EntryTimesSchema.Type;
      readonly time: typeof EntryTimeSchema.Type;
    }) => M;
    readonly onRetry: M;
    readonly onSubmit: M;
    readonly times: typeof PickedTimesSchema.Type;
  }
) => {
  const { answer, hasFailed, i18n, isBusy, onSubmit, times } = options;
  const { text } = installationLogTexts(i18n);

  const changes = changesIn(times);
  const chosen = { ...savedTimes(answer), ...changes };

  const status = loadStatus(hasArrived(answer) ? answer : withoutValue(answer));

  const old = AsyncResult.value(answer).pipe(
    Option.filter(() => !Equal.equals(changes, {})),
    Option.map((found) => text("entryTimes.old", { count: found.old })),
    Option.getOrUndefined
  );

  const statusText = () => {
    if (status === "ready") {
      return old;
    }

    return hasFailed && status === "connection"
      ? undefined
      : i18n.text(`unavailable.${status}`);
  };

  const select = (kind: keyof typeof EntryTimesSchema.Type) =>
    SelectField(html, {
      items: Arr.map(EntryTimeSchema.literals, (value) => ({
        label: text(`entryTimes.choices.${value}`),
        value,
      })),
      key: kind,
      label: text(`entryTimes.${kind}`),
      onPick: (time) => options.onPick({ kind, time }),
      value: chosen[kind],
    });

  return Dialog(html, {
    children: (close) => [
      DialogForm(html, {
        close,
        i18n,
        isBusy,
        onSubmit,
        children: [
          select("signIns"),
          select("others"),
          html.p
            .attr("role", "status")
            .class("text-pretty empty:sr-only")
            .children(statusText()),
        ],
        isBlocked: status !== "ready" || times.stage !== "idle",
        problem: hasFailed ? i18n.text("form.unanswered") : undefined,
        submit: text("entryTimes.save"),
      }),
      RetriedSearch(html, { onRetry: options.onRetry, results: [answer] }),
    ],
    description: text("entryTimes.lead"),
    isOpen: options.isOpen,
    onToggle: () => options.onClose,
    title: text("entryTimes.title"),
  });
};
