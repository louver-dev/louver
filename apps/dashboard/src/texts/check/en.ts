/** The texts for the question what a flag serves to one person, and why. */
export const checkTextsEn = {
  check: {
    decides: "Decides",
    failed: "There is no answer right now. Try again in a moment.",
    gets: "What <key>{{key}}</key> gets:",
    key: "key",
    lead: "Enter what your app sends, with a comma between several values. Leave empty what you do not know.",
    missing: "Enter the key for {{kind}}.",
    missingUser: "Enter a key, such as the ID of a person.",
    reason: {
      fallthrough: "No rule fits.",
      missingKind:
        "The distribution needs a key for {{kind}}. Without it, the variant for a flag that is off applies.",
      off: "The flag is off, so everyone gets this.",
      passedOver:
        "Rule {{place}} does not count, because it needs a key for {{kind}}.",
      place:
        "The key decides the place in the distribution, so the answer stays the same.",
      plain: "Everyone gets this, because there are no rules.",
      plainDivided: "There are no rules, only the distribution for everyone.",
      rule: "Rule {{place}} fits: <conditions>{{conditions}}</conditions>.",
      ruleForAll: "Rule {{place}} fits everyone.",
      target: "There is an exception for <key>{{key}}</key>.",
      undecided: "No rule decides.",
    },
    savedOnly: "This is the saved version. Your draft does not count yet.",
    segmentsFailed:
      "The attributes that segments use do not load. The answer is still right for what you enter.",
    submit: "Check",
    title: "Why does somebody see this?",
  },
} as const;
