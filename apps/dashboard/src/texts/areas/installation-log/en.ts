/** The texts about the audit log of the whole installation. */
export const installationLogTextsEn = {
  entryTimes: {
    choices: {
      "30 days": "30 days",
      "90 days": "90 days",
      "180 days": "180 days",
      "365 days": "1 year",
      "730 days": "2 years",
      "1825 days": "5 years",
      forever: "Forever",
    },
    lead: "This counts for the whole installation, also for the audit logs of all projects. Once a day, Louver deletes what is older. The history of each flag stays.",
    old_zero: "Right now, no entry is older.",
    old_one:
      "Right now, {{count}} entry is older. The next daily clean-up deletes it, and nobody can bring it back. Until then, you can still keep it if you pick “Forever” for both.",
    old_other:
      "Right now, {{count}} entries are older. The next daily clean-up deletes them, and nobody can bring them back. Until then, you can still keep them if you pick “Forever” for both.",
    others: "All other entries",
    save: "Save",
    signIns: "Sign-ins",
    title: "How long entries stay",
  },
  scope: {
    installation: "Everything",
    label: "Changes of",
    project: "This project",
  },
} as const;
