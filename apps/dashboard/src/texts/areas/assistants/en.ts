/** The texts for what acts for a person without the password: assistants and tokens. */
export const assistantsTextsEn = {
  assistant: "Assistant",
  claudeCodeHint: "Then enter /mcp in Claude Code and sign in to louver.",
  connect: "Connect an assistant",
  connected: "Connected",
  connectedAt: "Connected",
  disconnect: "Disconnect",
  firstTime:
    "The first time, Louver opens in your browser and asks you to allow the access.",
  gone: "{{name}} is disconnected.",
  lastSeen: "Last active",
  lead: "An assistant such as Claude Code can read and change flags. It has exactly your rights.",
  none: "No assistant is connected yet.",
  others: "Other assistants",
  question:
    "The assistant loses its access at once. You can connect it again at any time.",
  questionTitle: "Disconnect {{name}}?",
  stays:
    "{{name}} is still connected. Louver does not answer. Try again in a moment.",
  title: "Assistants (MCP)",
  createToken: {
    copy: "Copy your token",
    forever: "Never",
    latest: "On {{date}}, the latest possible day",
    limited:
      "This installation limits how long a token works. The longest time is selected now.",
    month: "In 30 days",
    nameHint: "what you need it for",
    nameMissing: "Give the token a name.",
    onlyNow:
      "You see it only now. After that, Louver shows only its last four characters.",
    open: "Create token",
    quarter: "In 90 days",
    submit: "Create token",
    year: "In one year",
  },
  tokens: {
    createdAt: "Created",
    delete: "Delete",
    expired: "Expired on {{date}}",
    expiresAt: "Expires",
    gone: "“{{name}}” is deleted.",
    lastCharacters: "ends in {{characters}}",
    lead: "For scripts, and for assistants that cannot open a browser.",
    never: "Never",
    none: "No tokens.",
    question: "Everything that uses this token loses its access at once.",
    questionTitle: "Delete “{{name}}”?",
    stays:
      "“{{name}}” is still there. Louver does not answer. Try again in a moment.",
    title: "Personal tokens",
    token: "Token",
  },
} as const;
