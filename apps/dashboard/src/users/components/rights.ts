import type { UserRowSchema } from "@louver/contracts/list/users/answer";
import * as Arr from "effect/Array";

import { usersTexts } from "#dashboard/texts/areas/users/users-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says what a user may do. A user with many roles gets the strongest ones and the number of the others. */
export const rightsOf = (
  i18n: Translator,
  {
    moreRoles,
    owner,
    roles,
  }: Pick<typeof UserRowSchema.Type, "moreRoles" | "owner" | "roles">
) => {
  const texts = usersTexts(i18n);

  if (owner) {
    return texts.text("owner");
  }

  if (Arr.isReadonlyArrayEmpty(roles)) {
    return texts.text("noProject");
  }

  const shown = Arr.map(roles, ({ project, role }) =>
    texts.text(`roleIn.${role}`, { project })
  );

  return Arr.join(
    moreRoles > 0
      ? [...shown, texts.text("moreRoles", { count: moreRoles })]
      : shown,
    ", "
  );
};
