import type {
  DeleteUserOptions,
  Lookalike,
} from "@louver/core/change/delete-user";
import type { ServeOptions } from "@louver/core/change/serve";
import type { FlagDefinition } from "@louver/core/definition";
import type {
  Descriptions,
  WhereFor,
} from "@louver/core/description/description";
import type { SavedFlag, SavedSdkKey, SavedSegment } from "@louver/core/saved";
import type { VisibleFlags } from "@louver/core/saved/visible-flags";
import type * as Effect from "effect/Effect";
import type * as Redacted from "effect/Redacted";

import type {
  DamagedFlags,
  DatabaseFailed,
  Forbidden,
  InvalidChange,
  NeverSaved,
  RulesWouldBeLost,
} from "#effect/errors.ts";

/** What can go wrong with every change. */
export type ChangeFailure =
  | DamagedFlags
  | DatabaseFailed
  | Forbidden
  | InvalidChange
  | NeverSaved;

/**
 * What a person can do with the flags. When a change ends without an error, the database has it. The changes of one layer are stored in the order in which you run them. Louver reads what you pass when you call the function, and runs `edit` when you run the effect. If you interrupt a change while `save` runs, `save` goes on in the background, because nobody can take back what the database may store already. If it returns `false`, the change ends without another attempt.
 *
 * Do not make a change inside a transaction of your app. If the transaction is undone, Louver does not know that for up to 30 seconds.
 *
 * All errors are in `@louver/effect/LouverError`. If you described your users, write `ReturnType<typeof Flags.Changes.Service.as>` for the type.
 *
 * @typeParam Described - The attributes of each kind, if you described them.
 */
export interface Editor<
  Described extends Descriptions | undefined = undefined,
> {
  /** Turns a flag on for everyone, for a part of the users, for a group, or for single users. Each call says completely who gets `true`, and replaces the call before it. Everyone else gets `false`. Creates the flag if it does not exist. Fails with `RulesWouldBeLost` if the flag has rules that only `changeFlag` can make, or rules and exceptions for another value. */
  readonly turnOn: (
    flag: FlagDefinition<boolean>,
    options?: ServeOptions<WhereFor<Described>>
  ) => Effect.Effect<void, ChangeFailure | RulesWouldBeLost>;
  /** Turns a flag off. Everyone gets its value for "off": what `turnOn` or `serve` gave to everyone else. The rules stay, but the next `turnOn` or `serve` replaces them. */
  readonly turnOff: (
    flag: FlagDefinition<unknown>
  ) => Effect.Effect<void, ChangeFailure>;
  /** Like `turnOn`, for a flag with other values. Everyone else gets the default value of the flag, or `false` if you serve `true` and the flag accepts `false`. A flag has at most 50 variants. One that already has more keeps them, but gets no more. If there is no room for a new value, the oldest values of earlier calls go, unless the flag still uses them, or `changeFlag` gave them an id that `serve` does not use. It uses the value itself, `on` and `off` for `true` and `false`, and `value-` with a number. If none can go, it fails with an `InvalidChange`. Fails with `RulesWouldBeLost` if the flag has rules that only `changeFlag` can make, or rules and exceptions for another value. */
  readonly serve: <Value>(
    flag: FlagDefinition<Value>,
    value: NoInfer<Value>,
    options?: ServeOptions<WhereFor<Described>>
  ) => Effect.Effect<void, ChangeFailure | RulesWouldBeLost>;
  /** Changes everything else: the name, description, tags, rules, exceptions and values, and if browsers can read the flag. `edit` gets a copy and returns the whole flag. It can run more than once, because Louver repeats it if somebody else was faster. Creates the flag if it does not exist. A new flag gives everyone its default value. A flag has at most 50 variants. One that already has more keeps them, but gets no more. */
  readonly changeFlag: (
    flag: FlagDefinition<unknown>,
    edit: (flag: SavedFlag) => SavedFlag
  ) => Effect.Effect<void, ChangeFailure>;
  /** Deletes a flag. The app gets the default value again. */
  readonly deleteFlag: (
    flag: string | Pick<FlagDefinition<unknown>, "key">
  ) => Effect.Effect<void, ChangeFailure>;
  /** Changes a segment, a group of users for the rules of several flags. `edit` works as in `changeFlag`. Creates the segment if it does not exist. */
  readonly changeSegment: (
    key: string,
    edit: (segment: SavedSegment) => SavedSegment
  ) => Effect.Effect<void, ChangeFailure>;
  /** Deletes a segment. Fails with `InvalidChange` while a flag uses it. */
  readonly deleteSegment: (key: string) => Effect.Effect<void, ChangeFailure>;
  /**
   * Removes the key of a user from all flags and segments, for example when a person deletes the account. Only an admin can do it. Fails with `InvalidChange` if the key is empty or not a text, or if `options` does not fit, for example because of another name than `kind` and `attributes`, a wrong type, an empty text, or an option that is `undefined`.
   *
   * It removes the key from the exceptions, the lists of the segments and the rules about the key. A rule that only matched this user is deleted. Everybody else keeps the same values. If the user looked after a flag, nobody does then: the ids of the people in your app and the keys of users count as the same.
   *
   * It returns the flags and segments with a rule that still has the same text. Louver cannot know whether `level: "3"` means the user with the key "3", so check each one:
   *
   * - The attribute holds the user's own key: call it again, for example with `{ attributes: ["userId"] }`. Never name an attribute such as `managerId`. Its rules are about other users, and they would get another value.
   * - The rule means the user in another way, for example with `contains` or for another `kind`: change it with `changeFlag` or `changeSegment`.
   * - The rule does not mean the user: leave it.
   *
   * With `kind`, it removes the key of another kind, such as a device, and nobody stops looking after a flag. Louver cannot notice a kind that is spelled wrong: it then removes nothing, without an error.
   *
   * Not checked and not returned: other data about the user, such as an email address, entries of other kinds with the same key, rules that compare numbers, names, descriptions, tags, ids, and the values of flags. Old copies that your app keeps do not change. If people delete their own account, call `as` with an id for your system, because `save` gets the id of the person in `change.by`.
   */
  readonly deleteUser: (
    key: string,
    options?: DeleteUserOptions
  ) => Effect.Effect<readonly Lookalike[], ChangeFailure>;
  /** Creates a key for browsers or other services and returns its secret. Only an admin can do it. Show the secret now, because nobody can read it later. A key of the kind `client` is public: it only reads the values of flags with `clientSide: true`. A key of the kind `server` reads all rules with the keys of users in them, so keep it secret. */
  readonly createSdkKey: (
    key: Pick<SavedSdkKey, "kind" | "name">
  ) => Effect.Effect<Redacted.Redacted, ChangeFailure>;
  /** Deletes an SDK key, and ends its connections. Other processes end theirs after `refreshSeconds`. Only an admin can do it. The ids are in `read`. Fails with `InvalidChange` if there is no key with this id. */
  readonly deleteSdkKey: (id: string) => Effect.Effect<void, ChangeFailure>;
  /** Loads everything for a page of your app that shows the flags. Every role can read. */
  readonly read: Effect.Effect<VisibleFlags, DamagedFlags | DatabaseFailed>;
}
