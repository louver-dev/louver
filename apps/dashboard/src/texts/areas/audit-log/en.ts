/** The texts of the audit log. */
export const auditLogTextsEn = {
  allEntries: "These are all changes.",
  allHits: "These are all changes that fit the filters.",
  allOlder: "There are no older changes.",
  anywhere: {
    accessToken: {
      created: "{{person}} created a token.",
      deleted: "{{person}} deleted a token.",
      limited: {
        full: "{{person}} allowed a token to read and change.",
        readOnly: "{{person}} allowed a token only to read.",
      },
    },
    assistant: {
      connected: "{{person}} connected an assistant.",
      disconnected: "{{person}} disconnected an assistant.",
      limited: {
        full: "{{person}} allowed an assistant to read and change.",
        readOnly: "{{person}} allowed an assistant only to read.",
      },
    },
    auditLog: {
      timesSet:
        "{{person}} changed how long entries stay. Sign-ins: {{signIns}}, all others: {{others}}.",
    },
    mailBrand: {
      saved: "{{person}} changed the name or the logo in the mails.",
    },
    project: {
      created: "{{person}} created <theProject/>.",
      deleted: "{{person}} deleted <theProject/>.",
      renamed: "{{person}} renamed <theProject/>.",
    },
    user: {
      backupCodesRenewed:
        "{{person}} created new backup codes for their own account.",
      created: "{{person}} created an account for <user/>.",
      ownerSet: {
        given: "{{person}} made <user/> an owner.",
        taken: "{{person}} took the owner role from <user/>.",
      },
      passwordChanged: "{{person}} changed their own password.",
      passwordLinkCreated:
        "{{person}} created a link for a new password for <user/>.",
      passwordLinkUsed: "{{person}} set a new password with a link.",
      dataRequested:
        "{{person}} asked for the data that Louver stores about <user/>.",
      nameRemoved: "{{person}} took the name of <user/> out of the audit log.",
      removed: "{{person}} removed <theUser/> from this installation.",
      renamed: "{{person}} changed the name of <user/>.",
      renamedSelf: "{{person}} changed their own name.",
      signedIn: {
        appCode:
          "{{person}} signed in with the password and a code from the authenticator app.",
        backupCode: "{{person}} signed in with the password and a backup code.",
        password: "{{person}} signed in with the password.",
      },
      twoFactorSet: {
        off: "{{person}} turned off two-factor authentication for their own account.",
        on: "{{person}} turned on two-factor authentication for their own account.",
        removed: "{{person}} turned off two-factor authentication for <user/>.",
      },
    },
  },
  empty: {
    lead: "Every change to flags, segments, environments, SDK keys and members will be here, with the person and the time.",
    title: "No change yet",
  },
  entries: "Changes",
  failed: "The older changes did not load.",
  filter: {
    about: "About",
    env: "Environment",
    full: "A filter takes {{count}} values at most.",
    person: "Person",
    show: "Show changes",
    title: "Filter",
  },
  installation: {
    attribute: {
      deleted:
        "{{person}} deleted the attribute <attribute/> of <kind/> <project/>.",
      entered:
        "{{person}} entered the attribute <attribute/> of <kind/> <project/>.",
    },
    contextKey: {
      deleted:
        "{{person}} deleted a key <project/>. Changed with it: flags: {{flags}}, segments: {{segments}}, older versions: {{olderVersions}}.",
    },
    environment: {
      adminsOnlySet: {
        off: "{{person}} let editors make changes in <environment/> <project/> again.",
        on: "{{person}} limited changes in <environment/> <project/> to admins.",
      },
      created: "{{person}} created <theEnvironment/> <project/>.",
      deleted: "{{person}} deleted <theEnvironment/> <project/>.",
      renamed: "{{person}} renamed <theEnvironment/> <project/>.",
    },
    flag: {
      created: "{{person}} created <theFlag/> <project/>.",
      deleted: "{{person}} deleted <theFlag/> <project/>.",
      updated: "{{person}} changed the details of <flag/> <project/>.",
    },
    flagConfig: {
      saved:
        "{{person}} changed the rules of <flag/> in <environment/> <project/>.",
    },
    member: {
      removed: "{{person}} took away the role of <user/> <project/>.",
      set: "{{person}} gave <user/> the role <role/> <project/>.",
    },
    sdkKey: {
      created: {
        client:
          "{{person}} created the client SDK key <characters/> for <environment/> <project/>.",
        server:
          "{{person}} created the server SDK key <characters/> for <environment/> <project/>.",
        unknown: "{{person}} created an SDK key for <environment/> <project/>.",
      },
      deleted: {
        client:
          "{{person}} deleted the client SDK key <characters/> for <environment/> <project/>.",
        server:
          "{{person}} deleted the server SDK key <characters/> for <environment/> <project/>.",
        unknown: "{{person}} deleted an SDK key for <environment/> <project/>.",
      },
    },
    segment: {
      created: "{{person}} created <theSegment/> <project/>.",
      deleted: "{{person}} deleted <theSegment/> <project/>.",
      updated: "{{person}} changed the details of <segment/> <project/>.",
    },
    segmentConfig: {
      saved:
        "{{person}} changed who is in <segment/> in <environment/> <project/>.",
    },
  },
  lead: "Who changed what, and when. What an assistant or a token changes is here under the name of its person.",
  missing: {
    lead: "This log has no change at this address. Maybe it was so old that Louver deleted it.",
    title: "Change not found",
  },
  more: "Show older",
  newer_one: "Show {{count}} new change",
  newer_other: "Show {{count}} new changes",
  newerShort_one: "{{count}} new",
  newerShort_other: "{{count}} new",
  newest: "Show the newest changes",
  noHits: {
    lead: "No change fits these filters.",
    reset: "Remove filters",
    title: "No change found",
  },
  part: {
    environment: { gone: "a deleted environment", unknown: "an environment" },
    flag: { gone: "a deleted flag", unknown: "a flag" },
    person: {
      gone: "A removed person",
      nobody: "The server or an app",
      removed: "{{name}} (removed)",
      unknown: "A person",
    },
    project: {
      gone: "in a deleted project",
      named: "in the project <name/>",
      unknown: "in a project",
    },
    segment: { gone: "a deleted segment", unknown: "a segment" },
    theEnvironment: {
      gone: "a deleted environment",
      named: "the environment <name/>",
      unknown: "an environment",
    },
    theFlag: {
      gone: "a deleted flag",
      named: "the flag <name/>",
      unknown: "a flag",
    },
    theProject: {
      gone: "a deleted project",
      named: "the project <name/>",
      unknown: "a project",
    },
    theSegment: {
      gone: "a deleted segment",
      named: "the segment <name/>",
      unknown: "a segment",
    },
    theUser: {
      gone: "a removed person",
      unknown: "a person",
    },
    user: {
      gone: "a removed person",
      unknown: "a person",
    },
  },
  project: {
    attribute: {
      deleted: "{{person}} deleted the attribute <attribute/> of <kind/>.",
      entered: "{{person}} entered the attribute <attribute/> of <kind/>.",
    },
    contextKey: {
      deleted:
        "{{person}} deleted a key. Changed with it: flags: {{flags}}, segments: {{segments}}, older versions: {{olderVersions}}.",
    },
    environment: {
      adminsOnlySet: {
        off: "{{person}} let editors make changes in <environment/> again.",
        on: "{{person}} limited changes in <environment/> to admins.",
      },
      created: "{{person}} created <theEnvironment/>.",
      deleted: "{{person}} deleted <theEnvironment/>.",
      renamed: "{{person}} renamed <theEnvironment/>.",
    },
    flag: {
      created: "{{person}} created <theFlag/>.",
      deleted: "{{person}} deleted <theFlag/>.",
      updated: "{{person}} changed the details of <flag/>.",
    },
    flagConfig: {
      saved: "{{person}} changed the rules of <flag/> in <environment/>.",
    },
    member: {
      removed: "{{person}} took away the role of <user/> in this project.",
      set: "{{person}} gave <user/> the role <role/> in this project.",
    },
    sdkKey: {
      created: {
        client:
          "{{person}} created the client SDK key <characters/> for <environment/>.",
        server:
          "{{person}} created the server SDK key <characters/> for <environment/>.",
        unknown: "{{person}} created an SDK key for <environment/>.",
      },
      deleted: {
        client:
          "{{person}} deleted the client SDK key <characters/> for <environment/>.",
        server:
          "{{person}} deleted the server SDK key <characters/> for <environment/>.",
        unknown: "{{person}} deleted an SDK key for <environment/>.",
      },
    },
    segment: {
      created: "{{person}} created <theSegment/>.",
      deleted: "{{person}} deleted <theSegment/>.",
      updated: "{{person}} changed the details of <segment/>.",
    },
    segmentConfig: {
      saved: "{{person}} changed who is in <segment/> in <environment/>.",
    },
  },
  removedPerson: "Removed person",
  role: { admin: "Admin", editor: "Editor", viewer: "Viewer" },
  shown_one: "{{count}} change shown",
  shown_other: "{{count}} changes shown",
  subject: {
    accessToken: "Tokens",
    assistant: "Assistants",
    attribute: "Attributes",
    auditLog: "Audit log",
    environment: "Environments",
    flag: "Flags",
    mail: "Mails",
    member: "Members",
    project: "Project",
    sdkKey: "SDK keys",
    segment: "Segments",
    signIn: "Sign-ins",
    user: "Users",
  },
  takeOut: {
    action: "Take out the name",
    actionFor: "Take out the name {{name}}",
    question:
      "The entries stay, but without the name. You cannot undo this. What somebody typed stays too, for example a name in a description.",
    title: "Take the name {{name}} out of the audit log?",
  },
  title: "Audit log",
  today: "Today, {{day}}",
  yesterday: "Yesterday, {{day}}",
} as const;
