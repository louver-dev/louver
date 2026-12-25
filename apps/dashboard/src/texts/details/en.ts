/** The texts for changing what a flag is about, and for deleting it. */
export const detailsTextsEn = {
  deleteFlag: {
    confirm: "Delete flag",
    isOn: "It is on right now in <environments>{{environments}}</environments>.",
    key: "Enter {{key}} to delete it",
    keyWrong: "This is not the key of the flag.",
    lead: "The flag goes away in every environment, with its rules and its history. Your app then gets the fallback value from its code.",
    open: "Delete",
    title: "Delete {{name}}?",
  },
  details: {
    conflict:
      "Somebody else has just saved. Their version loads now, then you can save again.",
    contested:
      "While you were writing, somebody else changed this as well. If you save, your version applies:",
    contestedNow: "now {{value}}",
    empty: "empty",
    inUse:
      "The variant <variant>{{variant}}</variant> is still in use in <environment>{{environment}}</environment>. Take it out there first.",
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
    tagsHint: "with commas between them",
    updated:
      "Somebody else changed the details. Whatever you did not touch is up to date here.",
  },
} as const;
