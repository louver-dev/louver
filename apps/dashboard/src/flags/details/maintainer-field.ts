import { MaintainerIdSchema, nobody } from "@louver/contracts/flag/maintainer";
import { ProjectIdSchema } from "@louver/contracts/id";
import { MentionedPeopleSchema } from "@louver/contracts/user/person-name";
import { UserIdSchema } from "@louver/contracts/user/user";
import { SelectField } from "@louver/ui/field";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { loadAgain } from "#dashboard/components/page-state/load.ts";
import { peopleIn } from "#dashboard/projects/can-edit.ts";
import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { nameOf } from "#dashboard/projects/name-of.ts";
import { ListMembers } from "#dashboard/projects/queries/project/list-members.ts";
import { ListPeople } from "#dashboard/projects/queries/project/list-people.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const noId = "";

const Events = UiSchema.TaggedEnum({
  PickedMaintainer: { maintainerId: MaintainerIdSchema },
});

const Message = UiSchema.TaggedEnum({
  Picked: { value: Schema.String },
  WaitedLong: {},
});

const RefreshPeople = loadAgain("flags/RefreshPeople", ListPeople);

/**
 * Who looks after a flag. The people who can do it load when the field appears. `now` is the one who
 * has it, and stays in the list, even after they left the project. `people` has the names that the
 * page knows already.
 */
export const MaintainerField = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({}),
  name: "MaintainerField",
  props: Schema.Struct({
    isRefused: Schema.Boolean,
    now: MaintainerIdSchema,
    people: MentionedPeopleSchema,
    projectId: ProjectIdSchema,
    value: MaintainerIdSchema,
  }),
  queries: {
    everybody: { args: () => ({}), query: ListPeople },
    members: {
      args: ({ props: { projectId } }) => ({ projectId }),
      query: ListMembers,
    },
  },
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: () => ({}),
  update: {
    Picked: (state, { value }) =>
      state.emit(
        Events.PickedMaintainer({
          maintainerId: value === noId ? nobody : UserIdSchema.make(value),
        })
      ),
    WaitedLong: (state) => state.run(RefreshPeople.make()),
  },
  view: (html) => {
    const { isRefused, now, people, value } = html.props;
    const { everybody, members } = html.queries;
    const { i18n } = html.reads;

    const all = AsyncResult.value(everybody).pipe(Option.getOrElse(() => []));
    const known = Arr.map(peopleIn(all, members), ({ id }) => id);
    const chosen = Arr.filter([now, value], (id) => id !== nobody);
    const ids = [...Arr.difference(Arr.dedupe(chosen), known), ...known];
    const personOf = nameOf([...people, ...all], i18n);

    return html.div.class("contents").children(
      SelectField(html, {
        error: isRefused ? i18n.text("details.maintainerRefused") : undefined,
        items: [
          { label: i18n.text("flag.facts.nobody"), value: noId },
          ...Arr.map(ids, (id) => ({ label: personOf(id), value: id })),
        ],
        key: "maintainer",
        label: i18n.text("details.part.maintainer"),
        onPick: (picked) => Message.Picked({ value: picked }),
        value: value ?? noId,
      }),
      RetriedSearch(html, {
        onRetry: Message.WaitedLong(),
        results: [everybody],
      })
    );
  },
});
