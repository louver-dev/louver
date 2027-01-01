import type { AttributeType } from "@louver/contracts/sdk/contexts";
import {
  index,
  integer,
  primaryKey,
  snakeCase,
  text,
} from "drizzle-orm/sqlite-core";

import { projectId } from "./projects.ts";

/** What apps say about the attributes of their users. A row has one type of an attribute, or one of its values. */
export const attributes = snakeCase.table(
  "louver_attributes",
  {
    projectId: projectId(),
    kind: text().notNull(),
    attribute: text().notNull(),
    type: text().$type<AttributeType | "value">().notNull(),
    value: text().notNull(),
    lastSentAt: integer({ mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [
        table.projectId,
        table.kind,
        table.attribute,
        table.type,
        table.value,
      ],
    }),
    index("louver_attributes_last_sent_at_idx").on(table.lastSentAt),
  ]
);
