import type { SegmentOverviewSchema } from "@louver/contracts/segment/overview";

import type { Owner } from "#dashboard/flag-config/drafts/owner.ts";
import { membership } from "#dashboard/flag-config/targets/membership.ts";
import { segmentsTexts } from "#dashboard/texts/areas/segments/segments-texts.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

/** A segment as the owner of a draft. Its two variants say whether somebody is in it. */
export const segmentOwner = (
  i18n: Translator,
  {
    key,
    projectId,
  }: Pick<typeof SegmentOverviewSchema.Type, "key" | "projectId">
) => {
  const { text } = segmentsTexts(i18n);

  return {
    key,
    projectId,
    defaultVariants: { off: membership.excluded, on: membership.included },
    firstVariant: membership.excluded,
    variants: [
      { id: membership.included, name: text("members.always"), value: true },
      { id: membership.excluded, name: text("members.never"), value: false },
    ],
    words: {
      added: text("changes.added"),
      changed: text("changes.changed"),
      gets: text("members.status"),
      invalid: text("members.invalid"),
      missing: text("members.missing"),
      removed: text("changes.removed"),
      review: text("members.review"),
      tooLarge: text("members.tooLarge"),
    },
  } satisfies Owner;
};
