/** The texts for creating a project. */
export const projectsTextsEn = {
  createProject: {
    forbidden: "Only an owner can create a project.",
    key: "Key",
    keyHint: "cannot be changed later",
    keyInvalid:
      "Use letters, digits, dots, underscores and hyphens. Start with a letter or a digit.",
    keyMissing: "Enter a key.",
    keyTaken: "Another project already has this key.",
    lead: "A project holds the flags of one app, with a state for each environment.",
    name: "Name",
    nameMissing: "Enter a name.",
    none: "No project yet",
    submit: "Create project",
    title: "Create your first project",
    unavailable: "Louver does not answer. Try again in a moment.",
    waiting: "Ask an owner to add you to a project.",
  },
} as const;
