/**
 * ipywidgets on the page: one {@link WidgetModel} per `jupyter.widget`
 * comm, kept in step with Python over widget message protocol 2.
 *
 * The manager also does the parts of ipywidgets that run in the front end
 * without a view: the Output widget records the output of the request its
 * `msg_id` names (`with out:`), and `jslink` / `jsdlink` copy values
 * between models. A kernel restart closes every model.
 */

import type { CommMessage, CommTransport } from "../kernel/comm.ts";
import { parseOutput } from "../notebook/ipynb.ts";
import type { Output } from "../notebook/nbformat.ts";
import { reduceOutputs, type IopubEvent } from "../notebook/outputs.ts";
import { putBuffers, readBufferPaths } from "./buffers.ts";
import { modelRefId, WidgetModel, type ModelChange, type WidgetState } from "./model.ts";

export const WIDGET_TARGET = "jupyter.widget";
export const WIDGET_VIEW_MIME = "application/vnd.jupyter.widget-view+json";
export const WIDGET_PROTOCOL_VERSION = "2.1.0";

const OUTPUT_MODULE = "@jupyter-widgets/output";
const LINK_MODELS: ReadonlySet<string> = new Set(["LinkModel", "DirectionalLinkModel"]);

/** The `model_id` a widget-view bundle shows, or null. */
export function widgetViewModelId(bundle: Readonly<Record<string, unknown>>): string | null {
  const view = bundle[WIDGET_VIEW_MIME];
  if (typeof view !== "object" || view === null) return null;
  const id = (view as Record<string, unknown>).model_id;
  return typeof id === "string" && id !== "" ? id : null;
}

export function isOutputModel(model: WidgetModel): boolean {
  return model.modelModule === OUTPUT_MODULE && model.modelName === "OutputModel";
}

/** The Output widget's outputs, read defensively. */
export function outputsOf(model: WidgetModel): readonly Output[] {
  const value = model.get("outputs");
  if (!Array.isArray(value)) return [];
  return value.map(parseOutput).filter((output): output is Output => output !== null);
}

function stateOf(value: unknown): WidgetState {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as WidgetState) : {};
}

interface LinkEnd {
  readonly model: WidgetModel;
  readonly attr: string;
}

export class WidgetManager {
  private readonly models = new Map<string, WidgetModel>();
  /** Model id → unhook for each live link model. */
  private readonly links = new Map<string, () => void>();
  /** Output models that got `clear_output(wait=True)`. */
  private readonly clearPending = new Set<string>();
  /** Models Python closed (`widget.close()`), as opposed to lost in a restart. */
  private readonly closedByKernel = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private changes = 0;
  private readonly transport: CommTransport;
  private readonly stop: () => void;

  constructor(transport: CommTransport) {
    this.transport = transport;
    const stopComms = transport.subscribeComms({
      onMessage: (message) => this.onMessage(message),
      onReset: () => this.closeAll(),
    });
    const stopCapture = transport.captureOutput((parentId, event) => this.capture(parentId, event));
    this.stop = () => {
      stopComms();
      stopCapture();
    };
  }

  /** Bumps when a model opens or closes. */
  get version(): number {
    return this.changes;
  }

  get(id: string): WidgetModel | null {
    return this.models.get(id) ?? null;
  }

  /** Whether Python closed this model. Its views should disappear. */
  wasClosed(id: string): boolean {
    return this.closedByKernel.has(id);
  }

  /** A model from an `IPY_MODEL_<id>` reference or a bare id. */
  resolve(ref: unknown): WidgetModel | null {
    const id = modelRefId(ref) ?? (typeof ref === "string" ? ref : null);
    return id ? this.get(id) : null;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  dispose(): void {
    this.stop();
    this.closeAll();
  }

  private onMessage(message: CommMessage): void {
    switch (message.type) {
      case "comm_open":
        if (message.targetName === WIDGET_TARGET) this.open(message);
        return;
      case "comm_msg":
        this.receive(message);
        return;
      case "comm_close":
        if (this.models.has(message.commId)) this.closedByKernel.add(message.commId);
        this.close(message.commId);
        return;
    }
  }

  private open(message: CommMessage): void {
    const { commId, data, buffers } = message;
    this.close(commId);
    const state = putBuffers(stateOf(data.state), readBufferPaths(data.buffer_paths), buffers);
    const model = new WidgetModel(commId, state, (payload, sendBuffers) =>
      this.transport.sendComm("comm_msg", commId, payload, {
        buffers: sendBuffers,
        metadata: { version: WIDGET_PROTOCOL_VERSION },
      }),
    );
    this.models.set(commId, model);
    if (LINK_MODELS.has(model.modelName)) this.link(model);
    this.emit();
  }

  private receive(message: CommMessage): void {
    const model = this.models.get(message.commId);
    if (!model) return;
    const { data } = message;
    if (data.method === "update" || data.method === "echo_update") {
      const state = putBuffers(stateOf(data.state), readBufferPaths(data.buffer_paths), message.buffers);
      if ("outputs" in state) this.clearPending.delete(model.id);
      model.applyRemote(state, { echo: data.method === "echo_update", parentId: message.parentId });
      if (LINK_MODELS.has(model.modelName) && ("source" in state || "target" in state)) this.link(model);
    } else if (data.method === "custom") {
      model.receiveCustom(data.content, message.buffers);
    }
  }

  private close(id: string): void {
    const model = this.models.get(id);
    if (!model) return;
    this.links.get(id)?.();
    this.links.delete(id);
    this.clearPending.delete(id);
    this.models.delete(id);
    model.close();
    this.emit();
  }

  private closeAll(): void {
    for (const id of [...this.models.keys()]) this.close(id);
  }

  /** Output for a request an Output widget is recording goes into that widget. */
  private capture(parentId: string, event: IopubEvent): boolean {
    for (const model of this.models.values()) {
      if (!isOutputModel(model) || model.get("msg_id") !== parentId) continue;
      const before = outputsOf(model);
      const area = reduceOutputs({ outputs: before, clearPending: this.clearPending.has(model.id) }, event);
      if (area.clearPending) this.clearPending.add(model.id);
      else this.clearPending.delete(model.id);
      if (area.outputs !== before) model.update({ outputs: area.outputs });
      return true;
    }
    return false;
  }

  private link(model: WidgetModel): void {
    this.links.get(model.id)?.();
    this.links.delete(model.id);
    const source = this.linkEnd(model.get("source"));
    const target = this.linkEnd(model.get("target"));
    if (!source || !target) return;
    const follow = (from: LinkEnd, to: LinkEnd) => (change: ModelChange) => {
      if (change.keys.includes(from.attr)) copyValue(from, to);
    };
    copyValue(source, target);
    const unhooks = [source.model.subscribe(follow(source, target))];
    if (model.modelName === "LinkModel") unhooks.push(target.model.subscribe(follow(target, source)));
    this.links.set(model.id, () => unhooks.forEach((unhook) => unhook()));
  }

  private linkEnd(value: unknown): LinkEnd | null {
    if (!Array.isArray(value) || value.length !== 2 || typeof value[1] !== "string") return null;
    const model = this.resolve(value[0]);
    return model ? { model, attr: value[1] } : null;
  }

  private emit(): void {
    this.changes += 1;
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (err) {
        console.error("[playground] widget manager listener failed", err);
      }
    }
  }
}

function copyValue(from: LinkEnd, to: LinkEnd): void {
  const value = from.model.get(from.attr);
  if (!Object.is(to.model.get(to.attr), value)) to.model.update({ [to.attr]: value });
}
