import type { ProjectSchema } from "@louver/contracts/project/project";

import { projectsTexts } from "#dashboard/texts/areas/projects/projects-texts.ts";

import { countWords } from "./count-words.ts";
import { foundRows } from "./found-rows.ts";
import type { FoundOptions, PickerRowSchema } from "./found-rows.ts";

/** A project in a list, with its key behind the name. */
export const projectRow = ({ id, key, name }: typeof ProjectSchema.Type) =>
  ({
    label: name,
    note: key,
    value: id,
  }) satisfies typeof PickerRowSchema.Type;

/** `foundRows` for a search for projects. */
export const foundProjects = (
  options: Omit<FoundOptions<typeof ProjectSchema.Type>, "rowOf" | "words">
) => {
  const { text } = projectsTexts(options.i18n);

  return foundRows({
    ...options,
    rowOf: projectRow,
    words: {
      ...countWords(text),
      noHits: (searched) => text("noHits", { query: searched }),
      none: text("none"),
    },
  });
};
