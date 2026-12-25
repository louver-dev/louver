/** The words for the rules of a flag and for changes to them. */
export const configTextsEn = {
  change: {
    addedRule: "New rule at place {{place}}",
    addedTargets: "Added to the exceptions",
    changedConditions: "Rule {{place}}: who it fits",
    changedServe: "Rule {{place}}: what they get",
    changedTargets: "Exceptions changed",
    firstKinds:
      "If an exception for {{kinds}} further up fits too, that one decides.",
    movedRule: "Rule {{before}} moved to place {{after}}",
    offVariant: "When the flag is off, everyone gets",
    removedRule: "Rule {{place}} removed",
    removedTargets: "Removed from the exceptions",
    reorderedRules: "New order of the rules, with their old numbers",
    reorderedTargets: "New order of the exceptions",
    switchedOff: "Flag turned off",
    switchedOn: "Flag turned on",
  },
  condition: {
    and: "and",
    more_one: "{{count}} more",
    more_other: "{{count}} more",
    segment: "Segment",
  },
  operator: {
    contains: { is: "contains", not: "does not contain" },
    endsWith: { is: "ends with", not: "does not end with" },
    exists: { is: "is known", not: "is not known" },
    greaterThan: { is: "is greater than", not: "is not greater than" },
    greaterThanOrEqual: { is: "is at least", not: "is not at least" },
    in: { is: "is", not: "is not" },
    lessThan: { is: "is less than", not: "is not less than" },
    lessThanOrEqual: { is: "is at most", not: "is not at most" },
    startsWith: { is: "starts with", not: "does not start with" },
  },
  rule: {
    byKind: "{{shares}}, divided by {{kind}}",
    everyone: "Everyone: {{serve}}",
    sentence: "When {{conditions}}: {{serve}}",
    target: "{{keys}}: {{variant}}",
  },
} as const;
