import { DatabaseSync } from "node:sqlite";

import { createLouver } from "@louver/js";
import { onTestFinished } from "vite-plus/test";

const file = `${import.meta.dirname}/../../node_modules/louver-test.db`;

/** An app with its flags in a SQLite file. Each server has a connection of its own. `refused` counts each `save` that was too late. */
export const createSqliteApp = () => {
  const environment = crypto.randomUUID();
  let refused = 0;

  const main = new DatabaseSync(file, { timeout: 5000 });

  main.exec(
    "create table if not exists flags (environment text primary key, version integer not null, saved text not null)"
  );

  onTestFinished(() => {
    main.prepare("delete from flags where environment = ?").run(environment);

    main.close();
  });

  const connect = () => {
    const database = new DatabaseSync(file, { timeout: 5000 });

    onTestFinished(() => {
      database.close();
    });

    const select = database.prepare(
      "select saved from flags where environment = ?"
    );

    const insert = database.prepare(
      "insert into flags (environment, version, saved) values (?, ?, ?) on conflict do nothing"
    );

    const update = database.prepare(
      "update flags set version = ?, saved = ? where environment = ? and version = ? - 1"
    );

    return createLouver({
      database: {
        load: async () => {
          const row = select.get(environment) ?? { saved: "null" };
          const saved: unknown = JSON.parse(String(row["saved"]));

          return await Promise.resolve(saved);
        },
        save: async (next) => {
          const { version } = next;
          const saved = JSON.stringify(next);

          const { changes } =
            version === 1
              ? insert.run(environment, version, saved)
              : update.run(version, saved, environment, version);

          refused += changes === 1 ? 0 : 1;

          return await Promise.resolve(changes === 1);
        },
      },
    });
  };

  return { connect, refused: () => refused };
};
