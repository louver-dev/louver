import * as DateTime from "effect/DateTime";
import type * as Html from "effect/ui/html/Html";

import { SectionNote } from "#dashboard/components/list-section.ts";
import { ListWithSearch } from "#dashboard/projects/components/list-with-search.ts";
import type { AnswerSchema } from "#dashboard/projects/queries/paged/loaded.ts";
import type { AppRoute } from "#dashboard/routes.ts";
import { assistantsTexts } from "#dashboard/texts/areas/assistants/assistants-texts.ts";

import { AccessTable } from "./table.ts";

/**
 * The assistants or the tokens of a user, and the search that the address has for them. The `page` is
 * what the server answered last, at `loadedAt` in milliseconds, and `answer` says whether that is for
 * this address. Without any, it says so.
 */
export const AccessList = <M>(
  html: Html.H<M>,
  options: Omit<Parameters<typeof AccessTable<M>>[1], "now"> & {
    readonly answer: typeof AnswerSchema.Type;
    readonly loadedAt: number;
    readonly route: ReturnType<typeof AppRoute.Assistants>;
  }
) => {
  const { answer, i18n, kind, loadedAt, page, route } = options;
  const { count, question, total } = page;
  const { text } = assistantsTexts(i18n);

  if (total === 0) {
    return SectionNote(html, text(`${kind}.none`));
  }

  return ListWithSearch(html, {
    props: {
      answer,
      page,
      hasAlways: false,
      place: { field: kind, route },
      texts: {
        countOf: text(`${kind}.countOf`, {
          count: total,
          shown: i18n.number(count),
        }),
        noHits: text(`${kind}.noHits`, { query: question.query }),
        noHitsTitle: text(`${kind}.noHitsTitle`),
        search: text(`${kind}.search`),
      },
    },
    slots: {
      rows: AccessTable(html, {
        ...options,
        now: DateTime.toDateUtc(DateTime.makeUnsafe(loadedAt)),
      }),
    },
  });
};
