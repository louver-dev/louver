/** The rules for what the dashboard draws. */
export const uiFixtures = {
  "busy-button-opens-no-dialog": {
    files: {
      "apps/dashboard/src/dialogs/chained.ts":
        'export const view = Dialog(html, {\n  trigger: (open) => {\n    const element = open.attr("id", "invite");\n    return Button(html, {\n      element,\n      busy: isSaving,\n    });\n  },\n});\n',
      "apps/dashboard/src/dialogs/direct.ts":
        "export const view = Dialog(html, {\n  trigger: (open) =>\n    Button(html, { busy: isSaving, element: open }),\n});\n",
      "apps/dashboard/src/dialogs/fine.ts":
        "const saveButton = (html, element) => Button(html, { busy: isSaving, element });\nexport const view = Dialog(html, {\n  children: (close) => [\n    Button(html, { busy: isSaving, element: close }),\n    saveButton(html, close),\n    Button(html, { busy: isSaving, element: html.button.ref(Save) }),\n  ],\n  trigger: (open) => Button(html, { element: open }),\n});\nconst action = (html, element, busy = false) => Button(html, { busy, element });\nexport const helped = Dialog(html, {\n  children: () => action(html, html.button, isSaving),\n  trigger: (open) => action(html, open),\n});\nconst remove = (element, busy = false) => Button(html, { busy, element });\nexport const named = Dialog(html, {\n  children: () => remove(html.button, isSaving),\n  trigger: remove,\n});\nexport const either = Dialog(html, {\n  trigger: (open) =>\n    Button(html, { busy: isSaving, element: isSaving ? html.button : open }),\n});\n",
    },
    findings: [
      "apps/dashboard/src/dialogs/chained.ts:5",
      "apps/dashboard/src/dialogs/direct.ts:3",
    ],
  },
  "page-search-in-the-address": {
    files: {
      "apps/dashboard/src/pages/filters.ts":
        'const PropsSchema = Schema.Struct({ route: AppRoute.subset(["Flags"]) });\nconst Definition = Html.component({ props: PropsSchema });\nconst view = Definition.view((html, { drawn, ...model }) => {\n  const { filters } = model;\n  const { state } = { state: model.states };\n  return [\n    FilterBar(html, {\n      search: { ...html.props.route.search, ...filters },\n    }),\n    FilterMenu(html, {\n      picked: drawn.tags,\n    }),\n    FilterBar(html, {\n      search: { ...html.props.route.search, state },\n    }),\n  ];\n});\nexport const List = Definition.make({ view });\n',
      "apps/dashboard/src/pages/fine.ts":
        'const Definition = Html.component({\n  props: Schema.Struct({ route: AppRoute.subset(["Flags"]) }),\n});\nexport const List = Definition.make({\n  view: (html, model) => {\n    const state = { isOpen: model.isOpen, search: html.props.route.search };\n    const { search } = state;\n    const typed = SearchField(html, { value: model.query });\n    const searchField = Search(html, { props: { isOpen: model.isOpen } });\n    return [\n      FilterBar(html, { search: state.search }),\n      SearchField(html, { value: search.query }),\n      FilterBar(html, { isOpen: model.isOpen, search }),\n      SearchMenu(html, { value: model.query }),\n      Dialog(html, {\n        children: () => SearchField(html, { value: model.query }),\n      }),\n      Field(html, { value: model.name }),\n      CheckList(html, { picked: model.environments }),\n      Page(html, { search: model.isOpen ? [] : [searchField] }),\n      Page(html, { search: Search(html, { props: { isOpen: model.isOpen } }) }),\n      FilterMenu(html, { search: { value: model.typed }, picked: search.tags }),\n      Dialog(html, { children: () => typed }),\n      Link(html, { href: AppRoute.Flags.href({ search: { env: model.env } }) }),\n      Link(html, { href: AppRoute.print(AppRoute.Flags({ search: { env: model.env } })) }),\n    ];\n  },\n});\nexport const Keys = Html.component({\n  props: Schema.Struct({ keys: KeysSchema }),\n}).make({ view: (html, { query }) => SearchField(html, { value: query }) });\n',
      "apps/dashboard/src/pages/typed.ts":
        'export const List = Html.component({\n  props: Schema.Struct({ route: AppRoute.subset(["Flags"]) }),\n}).make({\n  view: (html, model) => {\n    const options = {\n      value: model.query,\n    };\n    return SearchField(html, options);\n  },\n});\n',
    },
    findings: [
      "apps/dashboard/src/pages/filters.ts:8",
      "apps/dashboard/src/pages/filters.ts:11",
      "apps/dashboard/src/pages/filters.ts:14",
      "apps/dashboard/src/pages/typed.ts:6",
    ],
  },
  "props-change-without-lists": {
    files: {
      "apps/dashboard/src/props/direct.ts":
        'import * as Schema from "effect/Schema";\nexport const Members = Html.component({\n  props: Schema.Struct({\n    people: Schema.Array(UserSchema),\n  }),\n}).make({ onPropsChange: whenChanged });\n',
      "apps/dashboard/src/props/fine.ts":
        'import * as Schema from "effect/Schema";\nexport const Rename = Html.component({\n  model: Schema.Struct({ names: Schema.Array(Schema.String) }),\n  props: Schema.Struct({ user: UserSchema }),\n}).make({ onPropsChange: whenChanged });\nconst TeamSchema = Schema.Struct({ id: Schema.String, names: Schema.Array(Schema.String) });\nexport const Team = Html.component({\n  props: Schema.Struct({ id: TeamSchema.fields.id, ...Struct.pick(TeamSchema.fields, ["id"]) }),\n}).make({ onPropsChange: whenChanged });\nexport const Members = Html.component({\n  props: Schema.Struct({ people: Schema.Array(UserSchema) }),\n}).make({ view });\nconst every = TeamSchema.fields;\nexport const Name = Html.component({\n  props: Schema.Struct({ id: every.id, name: TeamSchema.fields.names.value }),\n}).make({ onPropsChange: whenChanged });\nexport const Visits = Html.component({\n  props: Schema.Struct({ people: Schema.Array(UserSchema) }),\n  restore: false,\n}).make({ onPropsChange: whenChanged });\n',
      "apps/dashboard/src/props/field.ts":
        'import * as Schema from "effect/Schema";\nconst TeamSchema = Schema.Struct({\n  id: Schema.String,\n  names: Schema.ArrayEnsure(Schema.String),\n});\nconst every = TeamSchema.fields;\nconst options = { props: Schema.Struct({ names: every.names }) };\nexport const Team = Html.component(options).make({ onPropsChange: whenChanged });\n',
      "apps/dashboard/src/props/in-a-union.ts":
        'import * as Schema from "effect/Schema";\nexport const Members = Html.component({\n  props: Schema.Struct({\n    people: Schema.Union([\n      Schema.Null,\n      Schema.Array(UserSchema),\n    ]),\n  }),\n}).make({ onPropsChange: whenChanged });\n',
      "apps/dashboard/src/props/in-two-steps.ts":
        'import * as Schema from "effect/Schema";\nconst PropsSchema = Schema.Struct({\n  projects: ProjectSchema.pipe(Schema.Array, Schema.optional),\n});\nconst Definition = Html.component({ props: PropsSchema });\nexport const Shell = Definition.make({\n  onPropsChange: (props, previous) => changed(props, previous),\n});\n',
    },
    findings: [
      "apps/dashboard/src/props/direct.ts:4",
      "apps/dashboard/src/props/field.ts:4",
      "apps/dashboard/src/props/in-a-union.ts:6",
      "apps/dashboard/src/props/in-two-steps.ts:3",
    ],
  },
};
