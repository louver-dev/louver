import type { DeletedUser, Lookalike } from "@louver/core/change/delete-user";
import { deleteUser, lookalikes } from "@louver/core/change/delete-user";
import { changeFlag, deleteFlag } from "@louver/core/change/flag-steps";
import { addSdkKey, deleteSdkKey } from "@louver/core/change/sdk-key-steps";
import {
  changeSegment,
  deleteSegment,
} from "@louver/core/change/segment-steps";
import type { ServeOptions } from "@louver/core/change/serve";
import { serve } from "@louver/core/change/serve";
import type { Step } from "@louver/core/change/step";
import type { FlagDefinition } from "@louver/core/definition";
import type {
  SavedFlag,
  SavedFlags,
  SavedSdkKey,
  SavedSegment,
} from "@louver/core/saved";

import type { Descriptions, WhereFor } from "./description.ts";
import { newSdkKey } from "./sdk-key.ts";

/** The saved flags, without the hashes of the SDK keys. */
export interface VisibleFlags extends Omit<SavedFlags, "sdkKeys"> {
  readonly sdkKeys: Readonly<Record<string, Omit<SavedSdkKey, "hash">>>;
}

/**
 * What a person can do with the flags. Each change waits until the database has it. Wait for it with `await`, because some platforms stop the work after an answer. The changes of one `createLouver` are stored in the order of your calls, as long as each takes less than 30 seconds.
 *
 * All errors with a name are in `@louver/js/errors`. Each change can fail with:
 *
 * - `ForbiddenError`: the role of the person is too low.
 * - `InvalidChangeError`: the change does not fit, and `problems` says where.
 * - `NeverSavedError`: `save` returned `false` again and again.
 * - `DamagedFlagsError`: `load` returned something that Louver cannot read.
 * - Any error of your `load` or `save`.
 * - An error without a name of its own: `load` or `save` did not answer for 30 seconds, or `load` returned older flags than before.
 *
 * If you described your users, write `ReturnType<typeof louver.as>` for its type.
 *
 * @typeParam Described - The attributes of each kind, if you described them.
 */
export interface Editor<
  Described extends Descriptions | undefined = undefined,
> {
  /** Turns a flag on for everyone, for a part of the users, for a group, or for single users. Each call says completely who gets `true`, and replaces the call before it. Everyone else gets `false`. Creates the flag if it does not exist. Fails with a `RulesWouldBeLostError` from `@louver/js/errors` if the flag has rules that only `changeFlag` can make, or rules and exceptions for another value. */
  readonly turnOn: (
    flag: FlagDefinition<boolean>,
    options?: ServeOptions<WhereFor<Described>>
  ) => Promise<void>;
  /** Turns a flag off. Everyone gets its value for "off": what `turnOn` or `serve` gave to everyone else. The rules stay, but the next `turnOn` or `serve` replaces them. */
  readonly turnOff: (flag: FlagDefinition<unknown>) => Promise<void>;
  /** Like `turnOn`, for a flag with other values. Everyone else gets the default value of the flag, or `false` if you serve `true` and the flag accepts `false`. Fails with a `RulesWouldBeLostError` from `@louver/js/errors` if the flag has rules that only `changeFlag` can make, or rules and exceptions for another value. */
  readonly serve: <Value>(
    flag: FlagDefinition<Value>,
    value: NoInfer<Value>,
    options?: ServeOptions<WhereFor<Described>>
  ) => Promise<void>;
  /** Changes everything else: the name, description, tags, rules, exceptions and values, and if browsers can read the flag. `edit` gets a copy and returns the whole flag. It can run more than once, because Louver repeats it if somebody else was faster. Creates the flag if it does not exist. A new flag gives everyone its default value. */
  readonly changeFlag: (
    flag: FlagDefinition<unknown>,
    edit: (flag: SavedFlag) => SavedFlag
  ) => Promise<void>;
  /** Deletes a flag. The app gets the default value again. */
  readonly deleteFlag: (
    flag: string | Pick<FlagDefinition<unknown>, "key">
  ) => Promise<void>;
  /** Changes a segment, a group of users for the rules of several flags. `edit` works as in `changeFlag`. Creates the segment if it does not exist. */
  readonly changeSegment: (
    key: string,
    edit: (segment: SavedSegment) => SavedSegment
  ) => Promise<void>;
  /** Deletes a segment. Fails with an `InvalidChangeError` from `@louver/js/errors` while a flag uses it. */
  readonly deleteSegment: (key: string) => Promise<void>;
  /**
   * Removes the key of a user from all flags and segments, for example when a person deletes the account. Only an admin can do it. Fails with an `InvalidChangeError` from `@louver/js/errors` if the key is empty or not a text.
   *
   * It removes the key from the exceptions, the lists of the segments and the rules about the key. A rule that only matched this user is deleted. Everybody else keeps the same values. If the user looked after a flag, nobody does then: the ids of the people in your app and the keys of users count as the same.
   *
   * It returns the flags and segments with a rule that still has the same text. Louver cannot know whether `level: "3"` means the user with the key "3", so check each one:
   *
   * - The attribute holds the user's own key: call it again, for example with `{ attributes: ["userId"] }`. Never name an attribute such as `managerId`. Its rules are about other users, and they would get another value.
   * - The rule means the user in another way, for example with `contains` or for another `kind`: change it with `changeFlag` or `changeSegment`.
   * - The rule does not mean the user: leave it.
   *
   * With `kind`, it removes the key of another kind, such as a device, and nobody stops looking after a flag.
   *
   * Not checked and not returned: other data about the user, such as an email address, entries of other kinds with the same key, rules that compare numbers, names, descriptions, tags, ids, and the values of flags. Old copies that your app keeps do not change. If people delete their own account, call `as` with an id for your system, because `save` gets the id of the person in `change.by`.
   */
  readonly deleteUser: (
    key: string,
    options?: Partial<Omit<DeletedUser, "key">>
  ) => Promise<readonly Lookalike[]>;
  /** Creates a key for `handler` and returns its secret. Only an admin can do it. Show the secret now, because nobody can read it later. A key of the kind `client` is public: it only reads the values of flags with `clientSide: true`. A key of the kind `server` reads all rules with the keys of users in them, so keep it secret. */
  readonly createSdkKey: (
    key: Pick<SavedSdkKey, "kind" | "name">
  ) => Promise<string>;
  /** Deletes an SDK key, and ends its connections. Other processes end theirs after `refreshSeconds`. Only an admin can do it. The ids are in `read`. Fails with an `InvalidChangeError` from `@louver/js/errors` if there is no key with this id. */
  readonly deleteSdkKey: (id: string) => Promise<void>;
  /** Loads everything for a page of your app that shows the flags. Every role can read. */
  readonly read: () => Promise<VisibleFlags>;
}

const withoutHash = ({
  createdAt,
  kind,
  lastCharacters,
  name,
}: SavedSdkKey) => ({ createdAt, kind, lastCharacters, name });

const newSalt = () => crypto.randomUUID();

/**
 * Turns the calls of a person into steps.
 *
 * @param change - Makes a change for this person, and returns the flags after it. It takes a function for a step that needs time.
 * @param loadSaved - Loads the saved flags.
 * @returns What the person can do.
 */
export const editorOf = (
  change: (step: Step | (() => Promise<Step>)) => Promise<SavedFlags>,
  loadSaved: () => Promise<SavedFlags>
) =>
  ({
    changeFlag: async (flag, edit) => {
      await change(changeFlag(flag, newSalt(), edit));
    },
    changeSegment: async (key, edit) => {
      await change(changeSegment(key, edit));
    },
    createSdkKey: async (key) => {
      const { id, secret, toSave } = newSdkKey(key);

      await change(async () => addSdkKey(id, await toSave()));

      return secret;
    },
    deleteFlag: async (flag) => {
      await change(deleteFlag(flag));
    },
    deleteSdkKey: async (id) => {
      await change(deleteSdkKey(id));
    },
    deleteSegment: async (key) => {
      await change(deleteSegment(key));
    },
    deleteUser: async (key, { attributes = [], kind = "user" } = {}) => {
      const user = { attributes, key, kind };

      return lookalikes(await change(deleteUser(user)), user);
    },
    read: async () => {
      const { sdkKeys, ...rest } = structuredClone(await loadSaved());

      return {
        ...rest,
        sdkKeys: Object.fromEntries(
          Object.entries(sdkKeys).map(([id, key]) => [id, withoutHash(key)])
        ),
      };
    },
    serve: async (flag, value, options = {}) => {
      await change(serve(flag, { options, value, salt: newSalt() }));
    },
    turnOff: async (flag) => {
      await change(
        changeFlag(flag, newSalt(), (before) => ({ ...before, on: false }))
      );
    },
    turnOn: async (flag, options = {}) => {
      await change(serve(flag, { options, salt: newSalt(), value: true }));
    },
  }) satisfies Editor;
