/** The texts for what an assistant or a token can do. */
export const limitsTextsEn = {
  access: "Access",
  allProjects: "All projects",
  allProjectsHint: "Also the ones that come later.",
  chosen_one: "One project chosen",
  chosen_other: "{{count}} projects chosen",
  chosen_zero: "No project chosen",
  change: "Change what {{name}} can do",
  full: "Read and change",
  fullHint: "Can do everything that you can do, also delete.",
  fullHintChosen:
    "Can do in the chosen projects what you can do there, also delete.",
  hiddenProjects_one: "One chosen project is not visible to you at the moment.",
  hiddenProjects_other:
    "{{count}} chosen projects are not visible to you at the moment.",
  noProject: "Choose at least one project.",
  projects: "Projects",
  projectsFailed: "Your projects did not load.",
  projectCount_one: "one project",
  projectCount_other: "{{count}} projects",
  projectCount_zero: "no project",
  readOnly: "Read only",
  readOnlyHint: "Sees what you see, and changes nothing.",
  save: "Save",
  someProjects: "some projects",
  tooEarly:
    "Louver is still checking which projects you can see. Try again in a moment.",
} as const;
