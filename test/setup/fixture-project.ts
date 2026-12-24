import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Record from "effect/Record";

export const repositoryRoot = Effect.gen(function* () {
  const path = yield* Path.Path;

  return path.join(import.meta.dirname, "../..");
});

export const writeProject = Effect.fnUntraced(function* (
  files: Readonly<Record<string, string>>
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const project = yield* fs.makeTempDirectoryScoped();

  yield* Effect.forEach(
    Record.toEntries(files),
    ([file, content]) => {
      const target = path.join(project, file);

      return fs
        .makeDirectory(path.dirname(target), { recursive: true })
        .pipe(Effect.andThen(fs.writeFileString(target, content)));
    },
    { concurrency: 1, discard: true }
  );

  return project;
});
