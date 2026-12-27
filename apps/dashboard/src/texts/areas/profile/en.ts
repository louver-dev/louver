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
  twoFactor: {
    codes: "Backup codes",
    codesTitle: "Save your backup codes",
    key: "Key, if you cannot scan the picture",
    lead: "A sign-in then needs your password and a code from an app, so a stolen password is not enough.",
    next: "Continue",
    off: "It is off.",
    on: "It is on.",
    onlyNow:
      "You see them only now. Without your phone, each code lets you in once. Keep them somewhere safe that you can reach without the phone.",
    openApp: "Open an app on this device",
    picture: "QR code with the key for your app",
    renew: "New backup codes",
    renewLead: "Your old backup codes stop working.",
    renewTitle: "Create new backup codes?",
    scanLead:
      "Scan the picture with an authenticator app. Many password managers can do it too. Then enter the code that the app shows.",
    scanTitle: "Connect your app",
    title: "Two-factor authentication",
    turnOff: "Turn off",
    turnOffLead:
      "Then your password is enough to sign in. Your backup codes stop working.",
    turnOffTitle: "Turn off two-factor authentication?",
    turnOn: "Turn on",
    turnOnLead:
      "You need an authenticator app on your phone, or a password manager that shows codes.",
    turnOnTitle: "Turn on two-factor authentication",
  },
} as const;
