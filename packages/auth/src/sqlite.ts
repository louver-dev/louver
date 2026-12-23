import { migrations } from "~/migrations/sqlite.gen.ts";
import {
  accessTokens,
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "~/schema/sqlite/tables.ts";

export const sqlite = {
  migrations,
  tables: {
    accessTokens,
    accounts,
    rateLimits,
    sessions,
    users,
    verifications,
  },
};
