/** The texts of the segments of a project. */
export const segmentsTextsEn = {
  changes: {
    added: "Added",
    changed: "Changed",
    removed: "Removed",
  },
  columns: {
    changed: "Last change",
    members: "Who is in it",
    segment: "Segment",
    uses: "Used by",
  },
  count_one: "{{count}} segment",
  count_other: "{{count}} segments",
  countOf_one: "{{shown}} of {{count}} segment",
  countOf_other: "{{shown}} of {{count}} segments",
  create: {
    lead: "It is empty in every environment until you add somebody.",
    open: "New segment",
    submit: "Create segment",
  },
  delete: {
    confirm: "Delete segment",
    inUse: "Take it out of the rules of these flags first:",
    inUseTitle: "{{name}} is still in use",
    lead: "The segment goes away in every environment, with its members and its history.",
    open: "Delete",
    title: "Delete {{name}}?",
    unused: "No flag uses it.",
  },
  details: {
    keyTaken: "Another segment already has this key.",
    open: "Edit details",
    submit: "Save details",
  },
  history: {
    empty:
      "Nobody has added anyone in <environment>{{environment}}</environment> yet.",
  },
  list: {
    heading: "Segments in {{environment}}",
    more: "Show more segments",
    mostShown:
      "This list ends after {{rows}} segments. Search to find the others.",
    noHits: "“{{query}}” is not in a name, key or description.",
    noHitsTitle: "No segment found",
    none: "A segment is a group that you use in the rules of many flags, such as “Beta testers” with the people who see new features first. When the group changes, every flag follows.",
    noneTitle: "No segment yet",
    search: "Search segments",
    unused: "No flag",
  },
  members: {
    add: "Add keys",
    always: "In it",
    invalid:
      "Louver does not accept this. Perhaps a key or a condition is not allowed.",
    keyHint:
      "Use the keys that your app sends, such as the IDs of people, separated by commas or lines. They come before all rules.",
    keys: "Keys",
    lead: "Louver looks from top to bottom. A key that is excluded is never in it, and a key that is included always is. For everybody else, one rule is enough if all of its conditions fit.",
    missing: "This segment or this environment does not exist any more.",
    missingKeys: "Enter at least one key.",
    never: "Not in it",
    review: "It applies at once to every flag that uses the segment here.",
    status: "Membership",
    title: "Who belongs to the segment",
    tooLarge:
      "Not saved, because the segment is too large. Its keys and rules can have at most 1 MB together, which is about 27,000 UUIDs. Take some keys out, or replace them with a rule.",
  },
  missing: {
    lead: "Somebody deleted it, or the address is wrong.",
    title: "This segment does not exist",
    toList: "Show all segments",
    withDraft:
      "Somebody deleted it. You cannot save your changes to it any more.",
  },
  noEnvironment:
    "A segment has its own members in each environment, such as staging or production.",
  rights:
    "Only admins can change segments in <environment>{{environment}}</environment>.",
  size: {
    empty: "empty",
    excluded: "{{count}} excluded",
    included: "{{count}} included",
    rules_one: "{{count}} rule",
    rules_other: "{{count}} rules",
  },
  one: "Segment",
  title: "Segments",
  uses: {
    active_one: "It changes who gets what from {{count}} active flag:",
    active_other: "It changes who gets what from {{count}} active flags:",
    activeNone: "No active flag uses the segment here.",
    failed: "Louver could not load which flags use the segment.",
    found_one: "{{shown}} of {{count}} flag that uses the segment",
    found_other: "{{shown}} of {{count}} flags that use the segment",
    lead: "The rules of these flags ask for the segment.",
    left_one: "and {{count}} more flag",
    left_other: "and {{count}} more flags",
    loading: "The flags that use the segment are still loading.",
    noHits: "No flag that uses the segment has this in its name or key.",
    none: "No flag uses this segment. Add it as a condition in the rules of a flag.",
    search: "Search these flags",
  },
  view: {
    history: "History",
    label: "Parts of the segment",
    members: "Who belongs",
    uses: "Used by",
  },
} as const;
