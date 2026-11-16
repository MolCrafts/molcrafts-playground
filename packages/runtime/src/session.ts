/**
 * Open documents and their panes, over one {@link DocumentStore}.
 *
 * The layout is an immutable snapshot replaced on every change, so a view
 * can subscribe and compare by identity. Tabs follow the store: a file
 * deleted anywhere (file browser or Python) closes its tab, and a folder
 * renamed through the session carries its open tabs along.
 *
 * One session per page sits on `globalThis` under a shared symbol, so
 * separately bundled plugins on the same page share it.
 */

import { DocumentError, DocumentStore } from "./documents.ts";
import { normalizePath } from "./paths.ts";

export type DocumentMove = { paneId: string; index: number } | { newPane: true };

export interface SessionPane {
  readonly id: string;
  readonly order: readonly string[];
  readonly activeId: string | null;
}

export interface SessionLayout {
  readonly panes: readonly SessionPane[];
  readonly focusedPaneId: string;
}

const FIRST_PANE: SessionPane = { id: "pane-1", order: [], activeId: null };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function without(pane: SessionPane, path: string): SessionPane {
  const order = pane.order.filter((id) => id !== path);
  return { ...pane, order, activeId: pane.activeId === path ? (order[0] ?? null) : pane.activeId };
}

/** Rewrite `path` when it is `from` or inside the folder `from`. */
function remap(path: string, from: string, to: string): string {
  if (path === from) return to;
  return path.startsWith(`${from}/`) ? to + path.slice(from.length) : path;
}

export class PlaygroundSession {
  readonly store: DocumentStore;
  private state: SessionLayout = { panes: [FIRST_PANE], focusedPaneId: FIRST_PANE.id };
  private nextPane = 2;
  private renaming = false;
  private readonly listeners = new Set<() => void>();
  private readonly unsubscribe: () => void;

  constructor(store: DocumentStore = new DocumentStore()) {
    this.store = store;
    this.unsubscribe = store.subscribe(() => {
      if (!this.renaming) this.closeMissing();
    });
  }

  get layout(): SessionLayout {
    return this.state;
  }

  get panes(): readonly SessionPane[] {
    return this.state.panes;
  }

  get focusedPaneId(): string {
    return this.state.focusedPaneId;
  }

  /** The active document of the focused pane. */
  get activePath(): string | null {
    return this.state.panes.find((pane) => pane.id === this.state.focusedPaneId)?.activeId ?? null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Stop following the store. */
  dispose(): void {
    this.unsubscribe();
    this.listeners.clear();
  }

  createNotebook(path?: string): string {
    const key = this.store.createNotebook(path);
    this.open(key);
    return key;
  }

  /** Show a file. Opening one that is already open activates its tab. */
  open(path: string, paneId?: string): void {
    const key = normalizePath(path);
    const entry = this.store.stat(key);
    if (!entry) throw new DocumentError(`not found: ${key}`);
    if (entry.kind === "directory") throw new DocumentError(`cannot open a folder: ${key}`);
    const existing = this.state.panes.find((pane) => pane.order.includes(key));
    if (existing) {
      this.setLayout(this.withPane(existing.id, (pane) => ({ ...pane, activeId: key })), existing.id);
      return;
    }
    const target = paneId ?? this.state.focusedPaneId;
    this.requirePane(target);
    this.setLayout(
      this.withPane(target, (pane) => ({ ...pane, order: [...pane.order, key], activeId: key })),
      target,
    );
  }

  close(path: string): void {
    const pane = this.state.panes.find((item) => item.order.includes(path));
    if (!pane) return;
    this.setLayout(this.dropEmpty(this.withPane(pane.id, (item) => without(item, path))));
  }

  activate(paneId: string, path: string): void {
    const pane = this.requirePane(paneId);
    if (!pane.order.includes(path)) throw new DocumentError(`not open in ${paneId}: ${path}`);
    this.setLayout(this.withPane(paneId, (item) => ({ ...item, activeId: path })), paneId);
  }

  focus(paneId: string): void {
    this.requirePane(paneId);
    this.setLayout(this.state.panes, paneId);
  }

  /**
   * Move an open document. `index` is its position in the destination after
   * it left its old pane. `{ newPane: true }` opens a pane to the right; the
   * only document in a pane stays put.
   */
  move(path: string, target: DocumentMove): void {
    const source = this.state.panes.find((pane) => pane.order.includes(path));
    if (!source) throw new DocumentError(`not open: ${path}`);

    if ("newPane" in target) {
      if (source.order.length < 2) return;
      const id = `pane-${this.nextPane++}`;
      const panes = [...this.withPane(source.id, (pane) => without(pane, path)), { id, order: [path], activeId: path }];
      this.setLayout(this.dropEmpty(panes), id);
      return;
    }

    const destination = this.requirePane(target.paneId);
    const removed = this.withPane(source.id, (pane) => without(pane, path));
    const panes = removed.map((pane) => {
      if (pane.id !== destination.id) return pane;
      const order = [...pane.order];
      order.splice(clamp(target.index, 0, order.length), 0, path);
      return { ...pane, order, activeId: path };
    });
    this.setLayout(this.dropEmpty(panes), destination.id);
  }

  /** Rename a file or folder; open tabs under it follow. */
  rename(from: string, to: string): string {
    const source = normalizePath(from);
    this.renaming = true;
    let target: string;
    try {
      target = this.store.rename(source, to);
    } finally {
      this.renaming = false;
    }
    const panes = this.state.panes.map((pane) => ({
      ...pane,
      order: pane.order.map((id) => remap(id, source, target)),
      activeId: pane.activeId === null ? null : remap(pane.activeId, source, target),
    }));
    this.setLayout(panes);
    this.closeMissing();
    return target;
  }

  delete(path: string): void {
    this.store.delete(path);
  }

  /**
   * Put back a saved layout. Tabs for missing files and folders are
   * dropped; pane ids carry on from the highest one restored.
   */
  restoreLayout(layout: SessionLayout): void {
    const panes = layout.panes.map((pane) => {
      const order = [...new Set(pane.order)].filter((path) => {
        const kind = this.store.stat(path)?.kind;
        return kind !== undefined && kind !== "directory";
      });
      const activeId = pane.activeId !== null && order.includes(pane.activeId) ? pane.activeId : (order[0] ?? null);
      return { id: pane.id, order, activeId };
    });
    const highest = Math.max(1, ...panes.map((pane) => Number(pane.id.replace(/^pane-/, "")) || 0));
    this.nextPane = highest + 1;
    this.setLayout(this.dropEmpty(panes.length > 0 ? panes : [FIRST_PANE]), layout.focusedPaneId);
  }

  /** Close tabs whose files are gone. */
  private closeMissing(): void {
    const open = this.state.panes.flatMap((pane) => pane.order);
    const gone = open.filter((path) => this.store.stat(path) === null);
    if (gone.length === 0) return;
    let panes = this.state.panes;
    for (const path of gone) {
      panes = panes.map((pane) => (pane.order.includes(path) ? without(pane, path) : pane));
    }
    this.setLayout(this.dropEmpty(panes));
  }

  private withPane(id: string, update: (pane: SessionPane) => SessionPane): SessionPane[] {
    return this.state.panes.map((pane) => (pane.id === id ? update(pane) : pane));
  }

  /** Remove empty panes, keeping one. */
  private dropEmpty(panes: readonly SessionPane[]): SessionPane[] {
    const filled = panes.filter((pane) => pane.order.length > 0);
    return filled.length > 0 ? filled : [panes[0] ?? FIRST_PANE];
  }

  private setLayout(panes: readonly SessionPane[], focus = this.state.focusedPaneId): void {
    const focusedPaneId = panes.some((pane) => pane.id === focus) ? focus : panes[0]!.id;
    this.state = { panes, focusedPaneId };
    for (const listener of this.listeners) {
      try {
        listener();
      } catch {
        /* one view must not break the others */
      }
    }
  }

  private requirePane(paneId: string): SessionPane {
    const pane = this.state.panes.find((item) => item.id === paneId);
    if (!pane) throw new DocumentError(`unknown pane: ${paneId}`);
    return pane;
  }
}

// ── one session per page ─────────────────────────────────────────────────

const SESSION_KEY = Symbol.for("molcrafts.playground.session");

interface SessionSlot {
  session: PlaygroundSession | null;
  listeners: Set<() => void>;
}

function slot(): SessionSlot {
  const host = globalThis as typeof globalThis & { [SESSION_KEY]?: SessionSlot };
  host[SESSION_KEY] ??= { session: null, listeners: new Set() };
  return host[SESSION_KEY];
}

function emitSlot(): void {
  for (const listener of slot().listeners) {
    try {
      listener();
    } catch {
      /* a listener must not break another plugin */
    }
  }
}

/** Hear the page session open and close. */
export function subscribeSession(listener: () => void): () => void {
  const current = slot();
  current.listeners.add(listener);
  return () => current.listeners.delete(listener);
}

/** The page session, created on first use (from `create` when given). */
export function openSession(create: () => PlaygroundSession = () => new PlaygroundSession()): PlaygroundSession {
  const current = slot();
  if (!current.session) {
    current.session = create();
    emitSlot();
  }
  return current.session;
}

export function currentSession(): PlaygroundSession | null {
  return slot().session;
}

/** Drop the page session. The next `openSession` starts a new one. */
export function closeSession(): void {
  const current = slot();
  current.session?.dispose();
  current.session = null;
  emitSlot();
}
