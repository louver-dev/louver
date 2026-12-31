import type { ProjectSchema } from "@louver/contracts/project/project";

import type { LogSearch } from "#dashboard/domain/log-search.ts";
import { AppRoute } from "#dashboard/routes.ts";

import type { AuditRecord } from "./directory.ts";

/** The addresses in the log of a project, or of the whole installation: `newest` for the log without filters, and `entry` for the log that begins at one entry. */
export const logAddress = (options: {
  readonly project: typeof ProjectSchema.Type | undefined;
  readonly scope: LogSearch["scope"];
}) => {
  const { project, scope } = options;

  const hrefOf = (search: Pick<LogSearch, "entry">) =>
    scope === "installation" || project === undefined
      ? AppRoute.InstallationLog.href({ search })
      : AppRoute.AuditLog.href({
          params: { projectKey: project.key },
          search,
        });

  return {
    entry: ({ id }: AuditRecord) => hrefOf({ entry: id }),
    newest: hrefOf({}),
  };
};

export type LogAddress = ReturnType<typeof logAddress>;
