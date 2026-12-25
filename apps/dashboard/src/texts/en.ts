export const en = {
  account: {
    label: "Your account",
    profile: "Profile",
    signOut: "Sign out",
  },
  createFlag: {
    cancel: "Cancel",
    forbidden:
      "You can only read this project. Ask an admin for a higher role.",
    invalid: "Louver did not accept these values.",
    key: "Key",
    keyHint: "cannot change later",
    keyInvalid: "Use letters, digits, dots, underscores and hyphens.",
    keyMissing: "Enter a key.",
    keyTaken: "Another flag has this key.",
    name: "Name",
    nameMissing: "Enter a name.",
    open: "New flag",
    submit: "Create flag",
  },
  createProject: {
    forbidden: "Only an owner can create a project.",
    key: "Key",
    keyHint: "cannot change later",
    keyInvalid: "Use letters, digits, dots, underscores and hyphens.",
    keyMissing: "Enter a key.",
    keyTaken: "Another project has this key.",
    lead: "A project holds the flags of one app, with a state for each environment.",
    name: "Name",
    nameMissing: "Enter a name.",
    none: "No project yet",
    submit: "Create project",
    title: "Create your first project",
    unavailable: "Louver does not answer. Try again in a moment.",
    waiting: "Ask an owner to add you to a project.",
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
    passwordMissing: "Enter your password.",
    passwordTooShort_one: "One character is missing.",
    passwordTooShort_other: "{{count}} characters are missing.",
    tooManyAttempts: "Too many attempts. Wait a moment, then try again.",
    unavailable: "Louver does not answer. Try again in a moment.",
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
    project: "Project {{name}}",
    segments: "Segments",
    settings: "Settings",
    skip: "Skip to content",
    users: "Users",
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
    done: "You can sign in again now.",
    forgotten: "Forgot your password? Ask an owner for a new link.",
    passwordSaved: "Your password is saved. Sign in with it now.",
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
    lead: "Louver does not answer. Check your connection.",
    retry: "Try again",
    title: "This page cannot load",
  },
  upcoming: {
    assistants: {
      items:
        "Address and command that connect an assistant\nConnected assistants with the last use\nAccess tokens for assistants without a sign-in",
      lead: "Assistants such as Claude read and change flags with your rights.",
      title: "Assistants (MCP)",
    },
    auditLog: {
      items:
        "Changes to flags, segments and environments\nNew and deleted SDK keys\nConnected and disconnected assistants\nFilters for person, environment and type",
      lead: "Who changed what, and when.",
      title: "Audit log",
    },
    consent: {
      items:
        "Name and address of the assistant\nWhat it may do\nAllow and deny",
      lead: "An assistant asks for access to Louver.",
      title: "Connect an assistant",
    },
    flag: {
      items:
        "Rules and variants for each environment\nCheck of a change before you save it\nHistory of every change",
      lead: "Everything about one flag.",
      title: "Flag",
    },
    flags: {
      items:
        "All flags with their state in each environment\nSearch and filters\nNew flags",
      lead: "All flags of this project.",
      title: "Flags",
    },
    note: "This page is not ready yet. It will show:",
    profile: {
      items: "Name and password\nLight, dark or the setting of the system",
      lead: "Your account in this installation.",
      title: "Profile",
    },
    segments: {
      items:
        "All segments with name, key and size\nWho belongs to it, for each environment\nWhich flags use a segment\nHistory of every change",
      lead: "Groups of people that you use again in rules.",
      title: "Segments",
    },
    settings: {
      items:
        "Create and rename environments, and limit them to admins\nSDK keys for each environment\nMembers and their role: read, edit, manage\nRename or delete the project",
      lead: "Everything that belongs to this project.",
      title: "Settings",
    },
    users: {
      items:
        "Invite new users with a link\nCreate a link for a new password\nMake others an owner\nRemove users",
      lead: "Everyone who can sign in to this installation. Only owners see this page.",
      title: "Users",
    },
  },
} as const;
