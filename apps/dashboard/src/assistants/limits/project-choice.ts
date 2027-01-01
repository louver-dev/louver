import { ProjectIdSchema } from "@louver/contracts/id";
import { mostFirst } from "@louver/contracts/list/projects/answer";
import { isSearch } from "@louver/contracts/list/search";
import { FoundList } from "@louver/ui/found-list";
import { SearchField } from "@louver/ui/search-field";
import * as Arr from "effect/Array";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";

import { RetriedSearch } from "#dashboard/projects/components/kept-current.ts";
import { foundProjects } from "#dashboard/projects/components/picker/found-projects.ts";
import { pickerRows } from "#dashboard/projects/components/picker/found-rows.ts";
import {
  listNotes,
  longWait,
} from "#dashboard/projects/components/picker/long-wait.ts";
import {
  FindProjects,
  RefreshProjects,
  firstProjects,
} from "#dashboard/projects/queries/projects/find-projects.ts";
import { limitsTexts } from "#dashboard/texts/areas/limits/limits-texts.ts";
import { projectsTexts } from "#dashboard/texts/areas/projects/projects-texts.ts";
import { Texts } from "#dashboard/texts/i18n.ts";

const ChosenSchema = Schema.Array(ProjectIdSchema);

const Events = UiSchema.TaggedEnum({ Toggled: { id: ProjectIdSchema } });

const Message = UiSchema.TaggedEnum({
  ArrivedAnswer: {},
  PassedTime: {},
  RetriedSearch: {},
  Searched: { query: Schema.String },
  Toggled: { id: ProjectIdSchema },
  WantedMore: {},
});

const projects = pickerRows({
  query: FindProjects,
  questionOf: (
    {
      model: { first },
    }: { readonly model: { readonly first: typeof ChosenSchema.Type } },
    query
  ) =>
    isSearch(query) || Arr.isReadonlyArrayEmpty(first)
      ? { query }
      : { first, query },
});

const startOf = (chosen: typeof ChosenSchema.Type) => ({
  ...projects.closed,
  first: Arr.take(chosen, mostFirst),
  held: Arr.isReadonlyArrayEmpty(chosen) ? firstProjects : undefined,
  isShown: true,
  isSlow: false,
});

/**
 * All projects that the person can see, each with a check mark, and a search on the server. The caller
 * keeps what is `chosen` and changes it on `Toggled`, so a project stays chosen while the list does not
 * have it. The projects that are chosen when the list appears come first. Their rows stay where they
 * are while the person picks others.
 */
export const ProjectChoice = Html.component({
  events: Events,
  message: Message,
  model: Schema.Struct({
    ...projects.model,
    first: ChosenSchema,
    isSlow: Schema.Boolean,
  }),
  name: "ProjectChoice",
  props: Schema.Struct({
    chosen: ChosenSchema,
    /** Whether the form says that the projects did not load, and asks again. The list then says nothing about it. */
    isFailed: Schema.Boolean,
  }),
  queries: projects.queries(() => Message.ArrivedAnswer()),
  reads: { i18n: Texts },
  restore: false,
}).make({
  init: ({ props }) => startOf(props.chosen),
  subscriptions: ({ queries: { current } }) => [
    longWait(current.waiting, Message.PassedTime()),
  ],
  update: {
    ArrivedAnswer: (state) =>
      state.evolve({ ...projects.heard(state), isSlow: false }),
    PassedTime: (state) => state.evolve({ isSlow: true }),
    RetriedSearch: (state) => state.run(RefreshProjects.make()),
    Searched: (state, { query }) =>
      state.evolve(projects.searched(state, query)),
    Toggled: (state, { id }) => state.emit(Events.Toggled({ id })),
    WantedMore: (state) => state.evolve(projects.more(state)),
  },
  view: (html, { isSlow, query }) => {
    const { chosen, isFailed } = html.props;
    const { i18n } = html.reads;
    const { current } = html.queries;
    const found = foundProjects({ i18n, query, loaded: html.queries });

    const { none, status } = listNotes(
      isFailed ? { ...found, problem: "" } : found,
      isSlow
    );

    return html.div
      .class("grid content-start gap-1 rounded-md border border-field p-1")
      .children(
        SearchField(html, {
          element: html.input.attr("form", ""),
          label: projectsTexts(i18n).text("search"),
          onUpdate: (typed) => Message.Searched({ query: typed }),
          value: query,
        }),
        FoundList(html, {
          none,
          search: query,
          isSteady: true,
          items: Arr.map(found.rows, ({ label, note, value }) => ({
            label,
            note,
            value,
            isPicked: Arr.some(chosen, (id) => id === value),
          })),
          label: limitsTexts(i18n).text("projects"),
          note: status,
          onMore: found.hasMore ? Message.WantedMore() : undefined,
          onPick: (value) =>
            Message.Toggled({ id: ProjectIdSchema.make(value) }),
        }),
        RetriedSearch(html, {
          onRetry: Message.RetriedSearch(),
          results: isFailed ? [] : [current],
        })
      );
  },
});
