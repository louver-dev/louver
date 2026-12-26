/** The texts of the page about the signed-in person. */
export const profileTextsEn = {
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
} as const;
