export function isRootLevelVaultPath(path: string): boolean {
  return !path.includes("/");
}

export function isVaultPathInFolder(path: string, folder: string): boolean {
  return path.startsWith(`${folder.replace(/\/+$/, "")}/`);
}

export function timestampImageName(timestamp: number, extension: string): string {
  return `${new Date(timestamp).toISOString().replace(/[:.]/g, "-")}.${extension}`;
}
