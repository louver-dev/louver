import { checkTextsEn } from "#dashboard/texts/check/en.ts";
import { configTextsEn } from "#dashboard/texts/config/en.ts";
import { detailsTextsEn } from "#dashboard/texts/details/en.ts";
import { flagPageTextsEn } from "#dashboard/texts/flag-page/en.ts";
import { flagTextsEn } from "#dashboard/texts/flags/en.ts";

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
      text: "There are changes that you did not save. Only this tab has them.",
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
  forgotten: {
    askOwner: "Ask an owner for a link",
    askOwnerLead:
      "This Louver sends no mails. An owner can create a link for you on the page “Users”. If nobody else is an owner, the server needs a mail server first.",
    lead: "You set a new password with a link.",
    sent: "Look into your mails",
    sentLead:
      "If {{email}} has an account here, a link is on its way. It works for one hour. Nothing there? Look into the spam folder, or ask again after five minutes.",
    submit: "Ask for a link",
    title: "Forgot password",
  },
  language: {
    label: "Language",
  },
  linkExpired: {
    lead: "It was used, there is a newer one, or it is too old. Pick “Forgot password” on the sign-in page, or ask an owner for a new one.",
    title: "This link does not work any more",
    toSignIn: "Go to sign-in",
  },
  navigation: {
    access: "Access",
    assistants: "Assistants",
    auditLog: "Audit log",
    chosenProject: "Project",
    closeMenu: "Close menu",
    deleteKey: "Delete a key",
    flags: "Flags",
    home: "Louver, all flags",
    label: "Sections",
    mails: "Mails",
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
  question: {
    cancel: "Cancel",
    running: "One moment",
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
    errorId: "Whoever runs Louver finds the error in the log with this ID:",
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
