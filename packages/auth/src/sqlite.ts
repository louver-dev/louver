import { migrations } from "#auth/migrations/sqlite.gen.ts";
import {
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "#auth/schema/sqlite/tables.ts";

export const sqlite = {
  migrations,
  tables: { accounts, rateLimits, sessions, users, verifications },
};
