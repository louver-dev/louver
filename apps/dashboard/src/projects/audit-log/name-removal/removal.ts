import { UserIdSchema } from "@louver/contracts/user/user";
import type { UserId } from "@louver/contracts/user/user";
import * as Arr from "effect/Array";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Struct from "effect/Struct";
import * as Component from "effect/ui/Component";
import * as UiSchema from "effect/ui/UiSchema";

import type { AuditRecord } from "#dashboard/projects/audit-log/directory.ts";
import { TabEvent, hearTab } from "#dashboard/session/tab-events.ts";

const Message = UiSchema.TaggedEnum({ RemovedName: { userId: UserIdSchema } });

/** Users without a name in the log. */
export const NamelessSchema = Schema.Array(UserIdSchema);

/** The users whose names this tab took out of the audit log. What loaded before can still have their names, also if it does not load again. */
export const Nameless = Component.define({
  message: Message,
  model: Schema.Struct({ users: NamelessSchema }),
  name: "Nameless",
  restore: false,
  shares: { value: ({ model }) => model.users },
}).make({
  init: () => ({ users: [] }),
  subscriptions: () => [
    hearTab(TabEvent.guards.RemovedName, ({ userId }) =>
      Message.RemovedName({ userId })
    ),
  ],
  update: {
    RemovedName: (state, { userId }) =>
      state.evolve({ users: (users) => Arr.append(users, userId) }),
  },
});

/** Whether somebody is one of these users. */
export const isIn = (users: readonly string[], id: string | null) =>
  Arr.some(users, (user) => user === id);

const withoutUserName = ({
  userName: _userName,
  ...event
}: Extract<AuditRecord["event"], { readonly userName?: string }>) => event;

/** The entries without the names of these users. */
export const withoutNames = <
  Entry extends Pick<AuditRecord, "actorId" | "actorName" | "event"> &
    Partial<Pick<AuditRecord, "names">>,
>(
  entries: readonly Entry[],
  users: readonly UserId[]
) =>
  Arr.map(entries, (entry) => {
    const { actorId, actorName, event, names = {} } = entry;
    const isActor = isIn(users, actorId);
    const isUser = "userId" in event && isIn(users, event.userId);

    return {
      ...entry,
      actorName: Option.fromNullOr(actorName).pipe(
        Option.filter(() => !isActor),
        Option.getOrNull
      ),
      event: isUser && "userName" in event ? withoutUserName(event) : event,
      names: Struct.omit(names, [
        ...(isActor ? (["actor"] as const) : []),
        ...(isUser ? (["user"] as const) : []),
      ]),
    };
  });
