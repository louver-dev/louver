import type { AccessLimits } from "@louver/contracts/user/access-limits";
import * as Arr from "effect/Array";

import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

import { labelled } from "./limits-form.ts";
import type { Projects } from "./limits-form.ts";

/** Says in a few words what an assistant or a token can do, for example "Read only" and "Shop". The second text is missing if it can use all projects. */
export const limitsSummary = (
  i18n: Translator,
  limits: AccessLimits,
  projects: Projects
) => {
  const texts = limitsTexts(i18n);
  const access = texts.text(limits.readOnly ? "readOnly" : "full");

  if (limits.projects === "all") {
    return [access] as const;
  }

  const { projects: ids } = limits;

  const chosen = Arr.filter(labelled(projects), ({ item }) =>
    Arr.contains(ids, item.id)
  );

  const [first] = chosen;

  const place =
    first !== undefined && chosen.length === 1
      ? first.label
      : texts.text("projectCount", { count: chosen.length });

  return [access, place] as const;
};
