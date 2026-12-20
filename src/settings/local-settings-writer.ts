/** Serialize local patches so unrelated settings saves preserve fields owned by other controls. */
export class LocalSettingsWriter {
  private pending = Promise.resolve();

  constructor(private read: () => Promise<unknown>, private write: (settings: object) => Promise<void>, private removedKeys: readonly string[] = []) {}

  save(patch: object): Promise<void> {
    const operation = this.pending.then(async () => {
      const current = await this.read();
      const stored = current && typeof current === "object" && !Array.isArray(current) ? current : {};
      const next: Record<string, unknown> = { ...stored, ...patch };
      for (const key of this.removedKeys) delete next[key];
      await this.write(next);
    });
    this.pending = operation.catch(() => {});
    return operation;
  }
}
