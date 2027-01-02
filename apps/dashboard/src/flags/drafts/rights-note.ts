import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

import type { RightsSchema } from "#dashboard/projects/can-edit.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says why a person can only read a flag or a segment. It is empty for everybody else. */
export const RightsNote = <M>(
  html: Html.H<M>,
  options: {
    /** What an editor reads in an environment that only admins can change. */
    readonly adminsOnly: View.Input<M>;
    readonly i18n: Translator;
    readonly rights: typeof RightsSchema.Type;
  }
) => {
  const { adminsOnly, i18n, rights } = options;

  return (
    (rights === "read" || rights === "adminsOnly") &&
    html.p
      .class("mb-3 text-pretty text-soft")
      .children(
        rights === "read" ? i18n.text("flag.rights.viewer") : adminsOnly
      )
  );
};
