/** The texts of the page that deletes a key from all flags and segments. */
export const contextKeysTextsEn = {
  attributes: "Also delete it from rules about",
  attributesNote:
    "Leave out an attribute that several people share, such as a manager. Otherwise these people can get another value.",
  auditLog: "Show it in the audit log",
  changed:
    "Something changed in the meantime, so Louver did not start the deletion.",
  counts: {
    flags_one: "one flag",
    flags_other: "{{count}} flags",
    olderVersions_one: "one older version",
    olderVersions_other: "{{count}} older versions",
    segments_one: "one segment",
    segments_other: "{{count}} segments",
  },
  delete: "Delete everywhere",
  deleted: "Louver deleted the key from {{places}}.",
  deleting: "Louver is deleting the key. This can take a while.",
  forbidden: "You are not an owner any more, so Louver deleted nothing more.",
  found: "The key is in {{places}}",
  key: "Key",
  keyHint: "as your app sends it",
  keyMissing: "Enter the key.",
  keySpaces:
    "Louver searches for {{key}}, with the space or line break at its edge.",
  kind: "Kind",
  kindWrong: "Enter a kind without spaces, such as user.",
  lead: "Takes the ID or the email of a person out of all flags and segments, in all projects and also in older versions. Only owners see this page.",
  loses: "{{environment}} loses {{losses}}.",
  losses: {
    changedRules_one: "the key in one rule",
    changedRules_other: "the key in {{count}} rules",
    deletedRules_one: "one whole rule",
    deletedRules_other: "{{count}} whole rules",
    entries_one: "one entry",
    entries_other: "{{count}} entries",
  },
  maybeLeft: "Something can be left.",
  notFound: "No flag and no segment loses anything",
  older_one: "One older version loses the key.",
  older_other: "{{count}} older versions lose the key.",
  problem: {
    changing:
      "Somebody is changing a project, so Louver cannot give a sure answer. Search again in a moment.",
    forbidden: "You are not an owner any more, so you cannot search for keys.",
  },
  question: {
    text: "Louver deletes it from {{places}}. You cannot undo this. Backups still have it, and somebody who has a flag open can save it again.",
    title: "Delete the key {{key}} everywhere?",
  },
  result: "Result",
  rulesAboutParts_one:
    "One rule looks for the key as a part of a text, for example with “contains”. So it also matched other people, and they can get another value.",
  rulesAboutParts_other:
    "{{count}} rules look for the key as a part of a text, for example with “contains”. So they also matched other people, and they can get another value.",
  savedAgain:
    "Louver deleted the key, but somebody changed a project in the meantime, so it can be back.",
  search: "Search",
  shown: {
    changed: "This is what goes now.",
    deleted: "This is what is left.",
    savedAgain: "This is what Louver finds now.",
  },
  similar: "These look like it and stay. Pick one to search for it.",
  similarKey: "{{key}} ({{kind}})",
  texts:
    "It is also in a name, a description, a tag or a variant here, or a rule compares with it as a number or a name. Louver does not change that, so do it by hand. Older versions keep it.",
  title: "Delete a key",
  unanswered:
    "Louver did not answer. It may still be deleting, so search again in a moment.",
  wholeRules: "A whole rule goes if it only matched this key.",
} as const;
