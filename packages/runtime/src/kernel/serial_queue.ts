/**
 * Runs async tasks one after another.
 *
 * Kernel executions must not overlap: the worker has one interpreter and
 * outputs are routed per request. A task that is skipped (queue cleared on
 * restart, or its signal aborted) returns its `skipped` value instead of
 * running.
 */
export class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private generation = 0;
  private waiting = 0;

  /** Tasks queued or running. */
  get size(): number {
    return this.waiting;
  }

  run<T>(task: () => Promise<T>, skipped: () => T, signal?: AbortSignal): Promise<T> {
    const generation = this.generation;
    this.waiting += 1;
    const turn = this.tail.then(() => {
      if (generation !== this.generation || signal?.aborted) return skipped();
      return task();
    });
    const done = turn.finally(() => {
      this.waiting -= 1;
    });
    this.tail = done.catch(() => undefined);
    return done;
  }

  /** Skip every task that has not started yet. */
  skipPending(): void {
    this.generation += 1;
  }
}
