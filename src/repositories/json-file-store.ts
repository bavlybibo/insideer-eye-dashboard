import "server-only";

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export class JsonFileStore<T> {
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly filePath: string,
    private readonly createDefault: () => T,
  ) {}

  async read(): Promise<T> {
    await this.writeQueue;
    return this.readWithoutQueue(true);
  }

  async write(value: T): Promise<void> {
    const operation = this.enqueue(async () => {
      await this.writeWithoutQueue(value);
    });
    await operation;
  }

  async update(mutator: (current: T) => T | Promise<T>): Promise<T> {
    let result!: T;
    const operation = this.enqueue(async () => {
      const current = await this.readWithoutQueue(false);
      result = await mutator(current);
      await this.writeWithoutQueue(result);
    });
    await operation;
    return result;
  }

  private enqueue(operation: () => Promise<void>): Promise<void> {
    const currentOperation = this.writeQueue.then(operation, operation);
    // Keep serialization alive after a domain/IO failure while returning the
    // original rejection to the caller that initiated the failed operation.
    this.writeQueue = currentOperation.then(
      () => undefined,
      () => undefined,
    );
    return currentOperation;
  }

  private async readWithoutQueue(createIfMissing: boolean): Promise<T> {
    try {
      return JSON.parse(await readFile(this.filePath, "utf8")) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const initial = this.createDefault();
      if (createIfMissing) await this.writeWithoutQueue(initial);
      return initial;
    }
  }

  private async writeWithoutQueue(value: T): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
    await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    await rename(temporaryPath, this.filePath);
  }
}
