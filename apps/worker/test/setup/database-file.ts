import * as Arr from "effect/Array";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Str from "effect/String";

const alarmsFile = "metadata.sqlite";

/** Finds the SQLite database of an app with this `resourcePersistencePath`, and the one in which workerd keeps the time of its alarm. */
export const databaseFilesIn = Effect.fnUntraced(function* (folder: string) {
  const files = yield* FileSystem.FileSystem;
  const objects = `${folder}/do/-Louver`;
  const names = yield* files.readDirectory(objects);

  const name = yield* Arr.findFirst(
    names,
    (file) => Str.endsWith(file, ".sqlite") && file !== alarmsFile
  ).pipe(Effect.fromOption);

  return {
    alarms: `${objects}/${alarmsFile}`,
    data: `${objects}/${name}`,
  };
});
