/** The texts for the people who can sign in. */
export const usersTextsEn = {
  actions: "Actions",
  actionsFor: "Actions for {{name}}",
  all: "All users",
  invited: "Invited",
  lead: "Everyone who can sign in to this installation. Only owners see this page.",
  moreRoles: "{{count}} more",
  noProject: "No project yet",
  off: "Off",
  on: "On",
  onlyOwner:
    "{{name}} is the only owner who can sign in. To remove this account or the owner rights, make somebody else an owner first. An invited person counts as soon as they set a password.",
  owner: "Owner",
  person: "Person",
  rights: "Rights",
  since: "Since",
  title: "Users",
  twoFactor: "Two-factor",
  unchanged: "Nothing changed for {{name}}.",
  unanswered:
    "Louver did not answer. The change for {{name}} may still have arrived.",
  you: "{{name}} (you)",
  download: {
    about:
      "What Louver stores about this person. Not in this file: passwords, codes and the tokens themselves, because they let somebody sign in. Also not in it: the logs and backups of the server, how often somebody tried to sign in from an address, and what people typed into texts, for example a name in the description of a flag. Other people have no names here.",
    action: "Download data",
    question:
      "You get a file with what Louver stores about {{name}}, for example roles, the names of tokens and entries in the audit log. The audit log will say that you asked for it.",
    title: "Download the data of {{name}}?",
  },
  giveOwner: {
    action: "Make owner",
    done: "{{name}} is an owner now.",
    question:
      "An owner can change everything in all projects, and can invite and remove users.",
    title: "Make {{name}} an owner?",
  },
  invite: {
    close: "Close",
    emailMissing: "Enter an email.",
    emailTaken: "Somebody with this email already has an account.",
    invited: "{{name}} is invited.",
    invitedOwner: "{{name}} is invited and sees all projects.",
    lead: "You get a link with which the person sets a password.",
    members: "Members of {{project}}",
    nameMissing: "Enter a name.",
    nameTooLong: "Use at most 100 characters.",
    nextStep:
      "Next step: give {{name}} a role in a project. Until then, {{name}} sees no project.",
    open: "Invite user",
    ownerHint:
      "can change everything in all projects, and can invite and remove users",
    projectFor: "Project for {{name}}",
    submit: "Create link",
  },
  link: {
    action: "Link for a new password",
    alsoMailed:
      "Louver sends the link to {{email}}. If nothing arrives there, pass it on yourself. You see it only now. It works once, until {{date}}.",
    label: "Link",
    mailed: "Invitation for {{name}}",
    onlyNow:
      "Send it yourself. You see it only now. It works once, until {{date}}.",
    question:
      "The old password works until {{name}} sets a new one with the link. Then all sessions and access tokens of {{name}} end, and all assistants are disconnected.",
    ready: "Give this link to {{name}}",
    sent: "New password for {{name}}",
    title: "Create a link for {{name}}?",
  },
  list: {
    countOf_one: "{{shown}} of {{count}} user",
    countOf_other: "{{shown}} of {{count}} users",
    more: "Show more users",
    mostShown:
      "This list ends after {{rows}} users. Search to find the others.",
    noHits: "“{{query}}” is not in a name or email.",
    noHitsTitle: "No user found",
    search: "Search users",
  },
  problem: {
    forbidden: "Only an owner can do this.",
    gone: "This account does not exist any more.",
    lastOwner:
      "No other owner can sign in. Make somebody else an owner first, or wait until an invited owner sets a password.",
    unavailable:
      "Louver did not answer. It may have worked anyway, so check before you try again.",
  },
  remove: {
    action: "Remove",
    done: "{{name}} is removed.",
    name: "Also take the name out of the audit log",
    nameHint:
      "The entries stay, but without the name. You cannot undo this. What somebody typed stays too, for example a name in a description.",
    ownQuestion:
      "You are signed out at once, and your access tokens, assistants and roles are gone. What you changed stays in the history. Only an owner can invite you again.",
    ownTitle: "Remove your own account?",
    question:
      "All sessions, access tokens, assistants and roles of {{name}} are gone at once. What {{name}} changed stays in the history.",
    title: "Remove {{name}}?",
  },
  removeTwoFactor: {
    action: "Turn off two-factor authentication",
    confirm: "Turn off",
    done: "Two-factor authentication is off for {{name}}.",
    question:
      "The password is then enough to sign in as {{name}}. Do this only if {{name}} lost the phone and the backup codes, and make sure that it is really {{name}} who asks you.",
    title: "Turn off two-factor authentication for {{name}}?",
  },
  roleIn: {
    admin: "Admin in {{project}}",
    editor: "Editor in {{project}}",
    viewer: "Viewer in {{project}}",
  },
  takeOwner: {
    action: "Take owner rights away",
    done: "{{name}} is not an owner any more.",
    ownQuestion:
      "You keep only your roles in projects, and you do not see this page any more. Only another owner can give the rights back to you.",
    ownTitle: "Give up your owner rights?",
    question: "{{name}} keeps only the roles in projects.",
    title: "Take the owner rights away from {{name}}?",
  },
} as const;
