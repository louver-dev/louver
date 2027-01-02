/** The texts of the page of one flag. */
export const flagPageTextsEn = {
  flag: {
    back: "Flags",
    changed: "Changed {{time}}",
    changedBy: "Changed {{time}} by <person>{{person}}</person>",
    copyKey: {
      copied: "Copied",
      copy: "Copy the key",
      failed: "Your browser does not allow this. Select the key to copy it.",
    },
    facts: {
      browsers: "Browsers and servers",
      created: "Created",
      label: "About this flag",
      nobody: "Nobody",
      readBy: "Read by",
      servers: "Servers only",
      tags: "Tags",
    },
    missing: {
      lead: "Somebody deleted it, or the address is wrong.",
      title: "This flag does not exist",
      toList: "Show all flags",
      withDraft:
        "Somebody deleted it. You cannot save your changes to it any more.",
    },
    notConfigured:
      "Not configured in <environment>{{environment}}</environment> yet",
    rights: {
      adminsOnly:
        "Only admins can change flags in <environment>{{environment}}</environment>.",
      viewer: "You can only read this project. Ask an admin for a higher role.",
    },
    title: "Flag",
    view: {
      history: "History",
      label: "Parts of the flag",
      rules: "Rules",
      variants: "Variants",
    },
  },
  history: {
    by: "by <person>{{person}}</person>",
    current: "In use",
    empty:
      "Nobody has configured the flag in <environment>{{environment}}</environment> yet.",
    failed: "The history does not load.",
    first: "First configuration",
    from: "Before:",
    keyDeleted: "A key was deleted from this version on {{day}}.",
    missing: {
      lead: "The newest one in {{environment}} is version {{newest}}.",
      title: "Version {{revision}} does not exist",
    },
    more: "Show older ones",
    revision: "Version {{revision}}",
    restore: "Put version {{revision}} into the draft",
    same: "Saved without a change",
    sameWithoutKey: "Took out a key that is deleted now",
    to: "After:",
    whole: "Show the whole history",
  },
  rules: {
    always: "No condition, so it fits everyone",
    byKind: "Divided by {{kind}}",
    everyone: "Everyone",
    everyoneElse: "Everyone else",
    gets: "Gets",
    getsWhenOn: "Gets when it is on",
    off: "The flag is off",
    offLead:
      "Everyone gets <variant>{{variant}}</variant>. The rules apply as soon as the flag is on.",
    on: "The flag is on",
    onLead:
      "The rules apply from top to bottom. The first one that fits decides.",
    onLeadByKind:
      "There are no rules. These shares apply to everyone with a key for {{kind}}. Without one, people get <variant>{{variant}}</variant>.",
    onLeadDivided:
      "There are no rules. Everyone gets a variant by these shares.",
    onLeadElseByKind:
      "The rules apply from top to bottom. The first one that fits decides. If none fits, people without a key for {{kind}} get <variant>{{variant}}</variant>.",
    onLeadPlain: "Everyone gets the same, because there are no rules.",
    person: "Person",
    serves: "Rule {{place}} serves",
    whenOff: "When the flag is off, everyone gets",
    who: "Who",
  },
  variants: {
    name: "Variant",
    value: "Value",
  },
} as const;
