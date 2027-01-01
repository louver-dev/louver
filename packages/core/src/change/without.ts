export const without = <Entry>(
  record: Readonly<Record<string, Entry>>,
  key: string
) =>
  Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
