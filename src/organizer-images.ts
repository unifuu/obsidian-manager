export function isRootLevelVaultPath(path: string): boolean {
  return !path.includes("/");
}
