import type { EnvironmentId, ProjectId } from "@louver/contracts/id";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import type * as Html from "effect/ui/html/Html";

import { ConnectionNotice } from "#dashboard/components/connection-notice.ts";
import type { KeyedRowsSchema } from "#dashboard/projects/queries/find-replaced.ts";
import type { LoadedList } from "#dashboard/projects/queries/paged-list.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { ForgetReplaced } from "./forget-replaced.ts";
import { KeptCurrent, KeptEnvironments } from "./kept-current.ts";

/** An answer with rows that `KeptList` keeps current. */
export interface KeptAnswer extends Pick<typeof KeyedRowsSchema.Type, "rows"> {
  readonly environmentIds: Option.Option<readonly EnvironmentId[]>;
  readonly version: string;
}

/** What a row of a list is. */
export type RowKind = (typeof KeyedRowsSchema.Type)["kind"];

/**
 * Stands on the page of a list, also while the page has no environment to show. It says when the rows
 * can be old, or when a search does not get through, and keeps the rows and the environments of the
 * page current. `shown` is what `read` of `pagedList` said, and `kind` what a row of it is.
 *
 * Load the rows again on `onOutdated` and on `onFailed`, and the environments on `onOtherEnvironments`.
 */
export const KeptList = <M, Answer extends KeptAnswer>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly kind: RowKind;
    readonly loaded: LoadedList<Answer>;
    readonly onFailed: M;
    readonly onOtherEnvironments: M;
    readonly onOutdated: M;
    readonly projectId: ProjectId;
    readonly shown: {
      readonly answer: "answered" | "failed" | "waiting";
      readonly isOld: boolean;
      readonly page: Answer | undefined;
    };
  }
) => {
  const { i18n, kind, loaded, onFailed, onOutdated, projectId, shown } =
    options;

  const { current, environments, version } = loaded;

  const places = AsyncResult.value(current).pipe(
    Option.flatMap(({ environmentIds }) => environmentIds),
    Option.map(Arr.map((environmentId) => ({ environmentId }))),
    Option.getOrUndefined
  );

  const isSettled = !current.waiting && !AsyncResult.isFailure(current);

  return [
    shown.page !== undefined &&
      ConnectionNotice(html, {
        i18n,
        isLost: shown.isOld,
        text:
          shown.answer === "failed"
            ? i18n.text("connection.cannotSearch")
            : undefined,
      }),
    shown.page !== undefined &&
      ForgetReplaced(html, {
        props: { kind, projectId, rows: shown.page.rows },
      }),
    KeptCurrent(html, {
      onFailed,
      onOutdated,
      newest: version,
      shown: current,
    }),
    KeptEnvironments(html, {
      environments,
      places,
      onOutdated: options.onOtherEnvironments,
      version: isSettled
        ? AsyncResult.value(version).pipe(Option.getOrUndefined)?.version
        : undefined,
    }),
  ] as const;
};
