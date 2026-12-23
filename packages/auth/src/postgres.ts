import { migrations } from "#auth/migrations/postgres.gen.ts";
import {
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "#auth/schema/postgres/tables.ts";

export const postgres = {
  migrations,
  tables: { accounts, rateLimits, sessions, users, verifications },
};
