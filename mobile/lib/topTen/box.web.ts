// Where the Top 10 game lies in a browser. Undefined, or an error when it is used, where the browser allows no storage.
export function box(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined {
  return globalThis.localStorage
}
