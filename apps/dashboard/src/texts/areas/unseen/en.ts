/** The texts about what the page does not show: a server error, and what the person did not see because they left the page or closed the dialog too early. */
export const unseenTextsEn = {
  backupCodes:
    "You left before you saw your new backup codes. Nobody can read them again, and earlier ones do not work any more. Create new backup codes in your profile.",
  close: "Close the message",
  label: "Messages",
  link: "You left before you saw the link for the new password. Nobody can read it again. Create another link.",
  sdkKey:
    "You left before you saw the new SDK key “{{name}}”. Nobody can read it again, so Louver deleted it again.",
  sdkKeyKept:
    "You left before you saw the new SDK key “{{name}}”. Nobody can read it again, and Louver could not delete it. Delete it yourself.",
  serverError:
    "An error happened on the server. Whoever runs Louver finds it in the log with this ID:",
  token:
    "You left before you saw the new token “{{name}}”. Nobody can read it again, so Louver deleted it again.",
  tokenKept:
    "You left before you saw the new token “{{name}}”. Nobody can read it again, and Louver could not delete it. Delete it yourself.",
  unsaved:
    "Louver did not confirm one of your changes. It may not be saved, so check it again.",
} as const;
