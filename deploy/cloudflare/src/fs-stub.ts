// Edge has no disk: uploads are parsed in memory and persisted to D1.
export async function mkdir(): Promise<void> {}
export async function writeFile(): Promise<void> {}
export async function readFile(): Promise<never> {
  throw new Error('ENOENT');
}
export async function rm(): Promise<void> {}
export default { mkdir, writeFile, readFile, rm };
