import type { EnvironmentSchema } from "@louver/contracts/project/environment";
import type * as Html from "effect/ui/html/Html";

import type { RightsSchema } from "../../projects/can-edit.ts";
import type { Translator } from "../../texts/i18n.ts";

/** Says why a person can only read the flag. It is empty for everybody else. */
export const RightsNote = <M>(
  html: Html.H<M>,
  options: {
    readonly environment: typeof EnvironmentSchema.Type;
    readonly i18n: Translator;
    readonly rights: typeof RightsSchema.Type;
  }
) => {
  const { environment, i18n, rights } = options;

  return (
    (rights === "read" || rights === "adminsOnly") &&
    html.p
      .class("mb-3 text-pretty text-soft")
      .children(
        rights === "read"
          ? i18n.text("flag.rights.viewer")
          : i18n.rich(
              "flag.rights.adminsOnly",
              { environment: (name) => html.bdi.children(name) },
              { environment: environment.name }
            )
      )
  );
};
