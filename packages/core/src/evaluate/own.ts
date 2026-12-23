export const own = <Value>(
  record: Readonly<Record<string, Value>>,
  key: string
) => (Object.hasOwn(record, key) ? record[key] : undefined);
