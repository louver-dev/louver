export const mapValues = <Value, Mapped>(
  record: Readonly<Record<string, Value>>,
  map: (value: Value) => Mapped
) =>
  Object.fromEntries(
    Object.entries(record).map(([key, value]) => [key, map(value)])
  );
