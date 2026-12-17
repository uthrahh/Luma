/** Deep copy of JSON data. Used instead of structuredClone, which isn't available on every React Native engine. */
export function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}
