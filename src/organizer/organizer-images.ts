export function isRootLevelVaultPath(path: string): boolean {
  return !path.includes("/");
}

export function isVaultPathInFolder(path: string, folder: string): boolean {
  return path.startsWith(`${folder.replace(/\/+$/, "")}/`);
}
