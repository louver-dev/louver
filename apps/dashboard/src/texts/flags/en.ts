/** The texts of the flag list, the search for a flag and the form for a new one. */
export const flagTextsEn = {
  connection: {
    lost: "Connection lost. Louver connects again, and the page may be out of date.",
  },
  createFlag: {
    cancel: "Cancel",
    forbidden:
      "You can only read this project. Ask an admin for a higher role.",
    invalid: "Louver did not accept these values.",
    key: "Key",
    keyHint: "cannot change later",
    keyInvalid: "Use letters, digits, dots, underscores and hyphens.",
    keyMissing: "Enter a key.",
    keyTaken: "Another flag has this key.",
    name: "Name",
    nameMissing: "Enter a name.",
    open: "New flag",
    submit: "Create flag",
  },
  flags: {
    caption: "Flags in {{environment}}",
    captionGrouped: "Flags in {{environment}}, grouped by state",
    changedBy: "{{time}}, {{person}}",
    column: {
      changed: "Last change",
      maintainer: "Maintainer",
      name: "Name",
      share: "Distribution",
      tag: "Tag",
    },
    count_one: "{{count}} flag",
    count_other: "{{count}} flags",
    environment: "Environment",
    exceptions: "individual exceptions",
    group: "Group by state",
    noEnvironment: {
      lead: "A flag has a state in each environment, such as staging or production.",
      open: "Go to settings",
      title: "No environment yet",
    },
    none: {
      lead: "A flag turns a part of your app on and off without a new release.",
      title: "No flag yet",
    },
    rules_one: "{{count}} rule",
    rules_other: "{{count}} rules",
    sortable: "Sortable",
    state: {
      new: "Not configured",
      off: "Off",
      on: "On for everyone",
      partial: "Partly on",
    },
    title: "Flags",
    variant: {
      off: "Off",
      on: "On",
    },
  },
  people: {
    unknown: "Unknown person",
  },
} as const;
