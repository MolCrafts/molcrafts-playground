/**
 * The answer to `input()`, through shared memory.
 *
 * Python's `input()` is synchronous and the worker has one thread, so the
 * answer cannot arrive as a message. The worker clears the control word,
 * asks the page, and sleeps on it with `Atomics.wait`; the page writes the
 * UTF-8 text into the data buffer, its length and a status into the
 * control words, and wakes it.
 */

/** Control word values. */
export const INPUT_WAITING = 0;
export const INPUT_OK = 1;
export const INPUT_INTERRUPTED = 2;

/** Longest answer, in UTF-8 bytes. */
export const INPUT_CAPACITY = 1 << 20;

export interface InputBuffers {
  readonly control: SharedArrayBuffer;
  readonly data: SharedArrayBuffer;
}

export function createInputBuffers(capacity = INPUT_CAPACITY): InputBuffers {
  return { control: new SharedArrayBuffer(8), data: new SharedArrayBuffer(capacity) };
}

/** Page side: answer the request the worker is blocked on. */
export function answerInput(buffers: InputBuffers, status: typeof INPUT_OK | typeof INPUT_INTERRUPTED, text = ""): void {
  const control = new Int32Array(buffers.control);
  const bytes = new TextEncoder().encode(text);
  if (bytes.length > buffers.data.byteLength) {
    throw new RangeError(`input is longer than ${buffers.data.byteLength} bytes`);
  }
  new Uint8Array(buffers.data).set(bytes);
  Atomics.store(control, 1, bytes.length);
  Atomics.store(control, 0, status);
  Atomics.notify(control, 0);
}

/** Worker side: block until the page answers. `ask` sends the request. */
export function waitForInput(buffers: InputBuffers, ask: () => void): [number, string] {
  const control = new Int32Array(buffers.control);
  Atomics.store(control, 0, INPUT_WAITING);
  ask();
  Atomics.wait(control, 0, INPUT_WAITING);
  const status = Atomics.load(control, 0);
  const length = Atomics.load(control, 1);
  // TextDecoder refuses views of shared memory; `slice` copies out.
  const text = new TextDecoder().decode(new Uint8Array(buffers.data).slice(0, length));
  return [status, text];
}
