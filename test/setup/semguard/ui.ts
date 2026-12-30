/** The rules for what the dashboard draws. */
export const uiFixtures = {
  "busy-button-opens-no-dialog": {
    files: {
      "apps/dashboard/src/dialogs/by-name.ts":
        "const drawButton = (open) =>\n  Button(html, { busy, element: open });\nexport const view = Dialog(html, { trigger: drawButton });\n",
      "apps/dashboard/src/dialogs/chained.ts":
        'export const view = Dialog(html, {\n  trigger: (open) => {\n    const element = open.attr("id", "invite");\n    return Button(html, {\n      element,\n      busy: isSaving,\n    });\n  },\n});\n',
      "apps/dashboard/src/dialogs/direct.ts":
        "export const view = Dialog(html, {\n  trigger: (open) =>\n    Button(html, { busy: isSaving, element: open }),\n});\n",
      "apps/dashboard/src/dialogs/fine.ts":
        "const saveButton = (html, element) => Button(html, { busy: isSaving, element });\nexport const view = Dialog(html, {\n  children: (close) => [\n    Button(html, { busy: isSaving, element: close }),\n    saveButton(html, close),\n    Button(html, { busy: isSaving, element: html.button.ref(Save) }),\n  ],\n  trigger: (open) => Button(html, { element: open }),\n});\nconst action = (html, element, busy = false) => Button(html, { busy, element });\nexport const helped = Dialog(html, {\n  children: () => action(html, html.button, isSaving),\n  trigger: (open) => action(html, open),\n});\nexport const either = Dialog(html, {\n  trigger: (open) =>\n    Button(html, { busy: isSaving, element: isSaving ? html.button : open }),\n});\n",
    },
    findings: [
      "apps/dashboard/src/dialogs/by-name.ts:2",
      "apps/dashboard/src/dialogs/chained.ts:5",
      "apps/dashboard/src/dialogs/direct.ts:3",
    ],
  },
};
