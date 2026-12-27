/** The texts about the code that a sign-in with two-factor authentication asks for. */
export const signInCodeTextsEn = {
  app: "Code from the app",
  appIncomplete: "The code has 6 digits.",
  appLead: "Open your authenticator app and enter the code for Louver.",
  appMissing: "Enter the code from your app.",
  appTitle: "Enter your code",
  appWrong: "Wrong code. The app shows a new one every 30 seconds.",
  back: "Back",
  backup: "Backup code",
  backupLead:
    "Enter one of the codes that you saved when you turned on two-factor authentication. Each code works once.",
  backupMissing: "Enter a backup code.",
  backupTitle: "Use a backup code",
  backupWrong: "This code is wrong, or you used it before.",
  locked: "Too many wrong codes. Wait 15 minutes, then sign in again.",
  lostBoth:
    "No phone and no backup code? Ask an owner to turn off your two-factor authentication.",
  over: "The sign-in took too long, or the code was wrong too often. Enter your password again.",
  trust: "Remember this browser",
  trustHint: "It needs no code for 30 days.",
  useApp: "Use the app",
  useBackup: "Use a backup code",
} as const;
