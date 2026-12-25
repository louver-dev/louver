/** The texts for changing what a flag is about, and for deleting it. */
export const detailsTextsEn = {
  deleteFlag: {
    adminsOnly:
      "Only admins can delete this flag, because only they can change flags in {{environments}}.",
    confirm: "Delete flag",
    isOn: "It is on right now in <environments>{{environments}}</environments>.",
    key: "Enter {{key}} to delete it",
    keyWrong: "This is not the key of the flag.",
    lead: "The flag goes away in every environment, with its rules and its history. Your app then gets the fallback value from its code.",
    open: "Delete",
    title: "Delete {{name}}?",
  },
  details: {
    adminsOnly:
      "Only admins can change flags in {{environments}}. You can still change the name, the description, the tags and the maintainer.",
    anEnvironment: "one of the environments",
    conflict:
      "Somebody else has just saved. Their version loads now, then you can save again.",
    contested:
      "While you were writing, somebody else changed this as well. If you save, your version applies:",
    contestedNow: "now {{value}}",
    empty: "empty",
    inUse:
      "The variant <variant>{{variant}}</variant> is still in use in <environment>{{environment}}</environment>. Take it out there first.",
    maintainerRefused:
      "This person cannot see the project. Choose another one.",
    open: "Edit details",
    part: {
      clientSide: "Where the flag can be read",
      description: "Description",
      maintainer: "Maintainer",
      name: "Name",
      tags: "Tags",
      variants: "Variants",
    },
    projectTags: "Tags of the project",
    save: "Save details",
    savedPartly:
      "Saved, except for what you have changed since then. Save again to keep it.",
    tagsHint: "with commas between them",
    updated:
      "Somebody else changed the details. Whatever you did not touch is up to date here.",
  },
} as const;
