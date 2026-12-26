/** The texts for creating a project. */
export const newProjectTextsEn = {
  environments: "Environments to start with",
  environmentsHint:
    "Each one has its own state for every flag. You can add and rename them later.",
  first: "Create your first project",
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
  nameTooLong: "Use at most 100 characters.",
  submit: "Create project",
  title: "New project",
  unavailable:
    "Louver did not answer. It may have worked anyway, so check before you try again.",
} as const;
