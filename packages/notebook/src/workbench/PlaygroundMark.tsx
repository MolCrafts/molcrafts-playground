/** The playground's product mark: a hexagonal ring around a run triangle. */

import { tokens } from "@fluentui/react-components";

export function PlaygroundMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <polygon
        points="10,1.5 17.4,5.75 17.4,14.25 10,18.5 2.6,14.25 2.6,5.75"
        style={{ fill: "none", stroke: tokens.colorBrandForeground1 }}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <polygon points="8,6.6 14,10 8,13.4" style={{ fill: tokens.colorBrandForeground1 }} />
    </svg>
  );
}
