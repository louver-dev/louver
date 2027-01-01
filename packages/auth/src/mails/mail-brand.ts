import { defaultMailBrand } from "@louver/contracts/mail/brand";
import type { MailBrand } from "@louver/contracts/mail/brand";
import { Database } from "@louver/db/database";
import { sql } from "drizzle-orm";
import * as Effect from "effect/Effect";

import { AuthTables } from "#auth/auth-tables.ts";

/** Loads and replaces the name and the logos in the mails. */
export const mailBrands = Effect.gen(function* () {
  const db = yield* Database;
  const { mailBrand } = yield* AuthTables;

  return {
    load: db
      .select()
      .from(mailBrand)
      .pipe(
        Effect.map(([saved]) => {
          if (saved === undefined) {
            return defaultMailBrand;
          }

          const { darkLogo, lightLogo, name } = saved;

          return lightLogo === null
            ? { name }
            : {
                logos: { dark: darkLogo ?? undefined, light: lightLogo },
                name,
              };
        }),
        Effect.orDie
      ),

    save: ({ logos, name }: MailBrand) => {
      const saved = {
        darkLogo: logos?.dark ?? sql`null`,
        lightLogo: logos?.light ?? sql`null`,
        name,
      };

      return db
        .insert(mailBrand)
        .values({ id: "installation", ...saved })
        .onConflictDoUpdate({ set: saved, target: mailBrand.id });
    },
  };
});
