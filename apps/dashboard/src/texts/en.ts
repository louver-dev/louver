import { checkTextsEn } from "./check/en.ts";
import { configTextsEn } from "./config/en.ts";
import { detailsTextsEn } from "./details/en.ts";
import { flagPageTextsEn } from "./flag-page/en.ts";
import { flagTextsEn } from "./flags/en.ts";

export const en = {
  ...checkTextsEn,
  ...configTextsEn,
  ...detailsTextsEn,
  ...flagPageTextsEn,
  ...flagTextsEn,
  account: {
    maybeSignedOut: "Louver does not know if you are signed out",
    profile: "Profile",
    signOut: "Sign out",
    signOutFailed: "The sign-out did not work.",
    signOutUnsure: "The server did not say if the sign-out worked.",
    stillSignedIn: "You are still signed in",
  },
  changePassword: {
    assistants_one: "One assistant will be disconnected.",
    assistants_other: "{{count}} assistants will be disconnected.",
    changed: "Password changed.",
    current: "Current password",
    currentMissing: "Enter your current password.",
    currentWrong: "This is not your current password.",
    everything:
      "All your assistants will be disconnected, and all your tokens will be deleted.",
    nextMissing: "Enter a new password.",
    question: "Change password?",
    submit: "Change password",
    tokens_one: "One token will be deleted.",
    tokens_other: "{{count}} tokens will be deleted.",
  },
  copy: {
    copied: "Copied",
    copy: "Copy",
    done: "Done",
    failed:
      "Your browser did not allow it. The text is selected, copy it with the keyboard.",
  },
  draft: {
    name: "Draft",
    signOut: {
      confirm: "Sign out and lose drafts",
      text: "There are changes that you did not save. Only this browser has them.",
      title: "Sign out with unsaved changes?",
    },
  },
  form: {
    code: "Code from the server log",
    codeMissing: "Copy the code from the server log.",
    codeWrong: "Wrong code. The log shows the right one again.",
    credentialsWrong: "The email or the password is wrong.",
    email: "Email",
    emailInvalid: "This email is not complete. Example: name@example.com",
    emailMissing: "Enter your email.",
    name: "Name",
    nameMissing: "Enter your name.",
    nameTooLong: "Use at most 100 characters.",
    passwordMissing: "Enter your password.",
    passwordTooShort_one: "One character is missing.",
    passwordTooShort_other: "{{count}} characters are missing.",
    tooManyAttempts: "Too many attempts. Wait a moment, then try again.",
    unanswered:
      "Louver did not answer. It may have worked anyway, so check before you try again.",
    unavailable: "Louver does not answer. Try again in a moment.",
    waitIsOver: "You can try again now.",
    working: "Checking",
  },
  language: {
    label: "Language",
  },
  linkExpired: {
    lead: "A link works once, and for three days. Ask an owner for a new link.",
    title: "This link does not work any more",
    toSignIn: "Go to sign-in",
  },
  navigation: {
    access: "Access",
    assistants: "Assistants",
    auditLog: "Audit log",
    closeMenu: "Close menu",
    flags: "Flags",
    home: "Louver, all flags",
    label: "Sections",
    menu: "Menu",
    newProject: "New project",
    project: "Project {{name}}",
    segments: "Segments",
    settings: "Settings",
    skip: "Skip to content",
    users: "Users",
  },
  noProject: {
    text: "Ask an owner to add you to a project.",
    title: "No project yet",
  },
  notFound: {
    lead: "The address is wrong, or you do not have access to the page.",
    title: "This page does not exist",
    toStart: "Go to the start page",
  },
  password: {
    current: "Password",
    hide: "Hide password",
    new: "New password",
    newHint: "at least {{length}} characters",
    show: "Show password",
  },
  profile: {
    dark: "Dark",
    light: "Light",
    nameLead: "Your name is in the history and in the audit log.",
    nameSaved: "Name saved.",
    nameTitle: "Name and sign-in",
    passwordLead:
      "A new password signs you out in other browsers, disconnects all assistants and deletes your tokens.",
    passwordTitle: "Password",
    saveName: "Save name",
    signOutLead: "Ends the session in this browser.",
    system: "System",
    themeTitle: "Appearance",
    title: "Profile",
  },
  question: {
    cancel: "Cancel",
  },
  requestNotice: {
    allowed: "Access allowed",
    allowedLead: "Go back to your assistant. You can close this window.",
    lost: "This request does not work any more",
    lostLead:
      "A request works for ten minutes. Connect again in your assistant.",
    refused: "Access refused",
    refusedLead: "The assistant has no access. You can close this window.",
    toAssistants: "Show my assistants",
  },
  setPassword: {
    submit: "Save password",
    title: "Set a password",
  },
  setup: {
    lead: "You create the first account and become the owner.",
    submit: "Create account",
    title: "Set up Louver",
  },
  signIn: {
    accountRemoved:
      "Your account is removed. You cannot sign in with it any more.",
    forgotten: "Forgot your password? Ask an owner for a new link.",
    otherAddress: "Louver has another address",
    otherAddressLead: "Nobody can sign in here. Open this address instead:",
    passwordSaved: "Your password is saved. Sign in with it now.",
    sessionOver:
      "Your session is over. Sign in again to go on where you stopped.",
    submit: "Sign in",
    title: "Sign in",
    wait_one: "1 second left",
    wait_other: "{{count}} seconds left",
  },
  theme: {
    dark: "Dark view",
    light: "Light view",
  },
  unavailable: {
    busy: "Too many attempts. Wait a moment, then try again.",
    connection: "Louver does not answer. Check your connection.",
    failedAgain: "The attempt at {{time}} did not work either.",
    late: "This takes longer than usual.",
    loading: "Loading",
    reload: "Reload page",
    retry: "Try again",
    server: "An error happened on the server. It is not your fault.",
    title: "This page cannot load",
    unknown: "Something went wrong. It is not your fault.",
  },
} as const;
