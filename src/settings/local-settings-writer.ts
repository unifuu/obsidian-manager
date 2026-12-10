/** Serialize local patches so unrelated settings saves preserve fields owned by other controls. */
export class LocalSettingsWriter {
  private pending = Promise.resolve();

  constructor(private read: () => Promise<unknown>, private write: (settings: object) => Promise<void>) {}

  save(patch: object): Promise<void> {
    const operation = this.pending.then(async () => {
      const current = await this.read();
      const stored = current && typeof current === "object" && !Array.isArray(current) ? current : {};
      await this.write({ ...stored, ...patch });
    });
    this.pending = operation.catch(() => {});
    return operation;
  }
}
