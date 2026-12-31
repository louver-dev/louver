import { nobody } from "@louver/contracts/flag/maintainer";
import type { MaintainerIdSchema } from "@louver/contracts/flag/maintainer";
import type { ProjectId } from "@louver/contracts/id";
import { PeoplePurposeSchema } from "@louver/contracts/list/users/people";
import type { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { UserIdSchema } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import type * as Html from "effect/ui/html/Html";

import { PersonPicker } from "#dashboard/projects/components/picker/person-picker.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import type { Translator } from "#dashboard/texts/i18n.ts";

const noId = "";

/**
 * Who looks after a flag. The people who can do it load when somebody opens the field. `now` is the one
 * who has it, and stays in the list, even after they left the project. `people` has the names that the
 * page knows already.
 */
export const MaintainerField = <M>(
  html: Html.H<M>,
  options: {
    readonly i18n: Translator;
    readonly isRefused: boolean;
    readonly now: typeof MaintainerIdSchema.Type;
    readonly onPick: (maintainerId: typeof MaintainerIdSchema.Type) => M;
    readonly people: typeof MentionedPeopleSchema.Type;
    readonly projectId: ProjectId;
    readonly value: typeof MaintainerIdSchema.Type;
  }
) => {
  const { i18n, isRefused, now, onPick, people, projectId, value } = options;
  const personOf = nameOf(people, i18n);
  const noMaintainer = { label: i18n.text("flag.facts.nobody"), value: noId };

  const isKnown = Arr.some(people, ({ id }) => id === value);
  const knownName = isKnown ? personOf(value) : undefined;

  return PersonPicker(html, {
    key: "maintainer",
    onEmit: {
      Picked: (row) =>
        onPick(row.value === noId ? nobody : UserIdSchema.make(row.value)),
    },
    props: {
      error: isRefused ? i18n.text("details.maintainerRefused") : undefined,
      label: i18n.text("details.part.maintainer"),
      name: value === nobody ? noMaintainer.label : knownName,
      purpose: PeoplePurposeSchema.cases.Maintainer.make({ projectId }),
      top:
        now === nobody
          ? [noMaintainer]
          : [noMaintainer, { label: personOf(now), value: now }],
      value: value ?? noId,
    },
  });
};
