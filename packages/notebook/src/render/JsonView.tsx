/**
 * `application/json` outputs as a collapsible tree. Top-level containers
 * open; nested ones start closed when they are large.
 */

const OPEN_LIMIT = 20;

function Leaf({ value }: { value: unknown }) {
  if (value === null) return <span className="mcnb-json-null">null</span>;
  if (typeof value === "string") return <span className="mcnb-json-string">{JSON.stringify(value)}</span>;
  if (typeof value === "number") return <span className="mcnb-json-number">{String(value)}</span>;
  if (typeof value === "boolean") return <span className="mcnb-json-boolean">{String(value)}</span>;
  return <span>{String(value)}</span>;
}

function Node({ name, value, depth }: { name?: string; value: unknown; depth: number }) {
  const label = name === undefined ? null : <span className="mcnb-json-key">{name}: </span>;
  if (typeof value !== "object" || value === null) {
    return (
      <div className="mcnb-json-row">
        {label}
        <Leaf value={value} />
      </div>
    );
  }
  const entries = Array.isArray(value) ? value.map((item, index) => [String(index), item] as const) : Object.entries(value);
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  const summary = `${open}${entries.length} ${entries.length === 1 ? "item" : "items"}${close}`;
  return (
    <details className="mcnb-json-node" open={depth === 0 || entries.length <= OPEN_LIMIT}>
      <summary>
        {label}
        <span className="mcnb-json-summary">{summary}</span>
      </summary>
      <div className="mcnb-json-children">
        {entries.map(([key, item]) => (
          <Node key={key} name={key} value={item} depth={depth + 1} />
        ))}
      </div>
    </details>
  );
}

export function JsonView({ value }: { value: unknown }) {
  return (
    <div className="mcnb-json">
      <Node value={value} depth={0} />
    </div>
  );
}
