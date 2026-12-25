/** The texts of the flag list, the search for a flag and the form for a new one. */
export const en = {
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
    title: "Flags",
  },
} as const;
