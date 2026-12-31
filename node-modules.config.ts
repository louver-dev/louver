import type { UserConfig } from "vite-plus";

import { disable } from "./lint-presets.config.ts";
import type { Rules } from "./lint-presets.config.ts";

const allowNodeModule: (name: string) => Rules = (name) => ({
  "import/no-nodejs-modules": ["error", { allow: [name] }],
});

/** The files that need a module of Node. */
export const nodeModuleOverrides: NonNullable<
  NonNullable<UserConfig["lint"]>["overrides"]
> = [
  {
    files: ["packages/auth/src/session/request-context.ts"],
    rules: allowNodeModule("node:async_hooks"),
  },
  {
    files: ["apps/worker/src/http/shared-gzip.ts"],
    rules: allowNodeModule("node:zlib"),
  },
  {
    files: ["packages/mail/src/smtp/connection.ts"],
    plugins: ["effecttsgo"],
    rules: {
      ...allowNodeModule("node:stream"),
      ...disable({
        "Nodemailer reads and writes only a stream of Node": [
          "effecttsgo/node-builtin-import",
        ],
      }),
    },
  },
];
