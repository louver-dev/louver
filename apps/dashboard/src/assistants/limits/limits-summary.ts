import type { TokenRowSchema } from "@louver/contracts/list/access/answer";

import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** Says in a few words what an assistant or a token can do, for example "Read only" and "Shop". The second text is missing if it can use all projects. */
export const limitsSummary = (
  i18n: Translator,
  { limits, reach }: Pick<typeof TokenRowSchema.Type, "limits" | "reach">
) => {
  const texts = limitsTexts(i18n);
  const access = texts.text(limits.readOnly ? "readOnly" : "full");

  if (limits.projects === "all") {
    return [access] as const;
  }

  if (reach === undefined) {
    return [access, texts.text("someProjects")] as const;
  }

  const { count, only } = reach;

  if (only === undefined) {
    return [access, texts.text("projectCount", { count })] as const;
  }

  const { isNameShared, key, name } = only;

  return [access, isNameShared ? `${name} (${key})` : name] as const;
};
