import { migrations } from "./migrations/postgres.gen.ts";
import {
  accessTokens,
  accounts,
  rateLimits,
  sessions,
  users,
  verifications,
} from "./schema/postgres/tables.ts";

export const postgres = {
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
