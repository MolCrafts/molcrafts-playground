/**
 * The ColorPicker widget on Fluent's ColorPicker (area and hue slider, no
 * alpha: ipywidgets colors are opaque), opened from a swatch button, with
 * the color's text beside it unless `concise`. The widget's value is any
 * CSS color text; the picker edits `#rrggbb`, and a value it cannot read
 * (a named color) shows as black in the picker until it is picked.
 */

import { useState } from "react";

import {
  Button,
  ColorArea,
  ColorPicker,
  ColorSlider,
  Input,
  makeStyles,
  Popover,
  PopoverSurface,
  PopoverTrigger,
  tokens,
  Tooltip,
} from "@fluentui/react-components";

import { text } from "../layout.ts";
import { accessibleName, Described, keepKeys, useDraft, type ViewProps } from "./common.tsx";

interface Hsv {
  readonly h: number;
  readonly s: number;
  readonly v: number;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** Where the picker starts for a value it cannot read (a named color): black. */
const START: Hsv = { h: 0, s: 0, v: 0 };

/** `#rrggbb` → hue in degrees, saturation and value in [0, 1]. */
function hexToHsv(hex: string): Hsv {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  const hue =
    delta === 0 ? 0 : max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return { h: (hue * 60 + 360) % 360, s: max === 0 ? 0 : delta / max, v: max };
}

function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

const useColorStyles = makeStyles({
  row: { flex: "1 1 auto", display: "flex", alignItems: "center", gap: tokens.spacingHorizontalS, minWidth: 0 },
  swatch: {
    display: "block",
    width: "16px",
    height: "16px",
    borderRadius: tokens.borderRadiusSmall,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    boxSizing: "border-box",
  },
  text: { flex: "1 1 auto", minWidth: 0 },
});

export function ColorPickerView({ model, state }: ViewProps) {
  const styles = useColorStyles();
  const draft = useDraft(model, "value", text(state.value), state.continuous_update !== false);
  // The picker's own HSV while it is open, so hue survives grey and black (which have none in hex).
  const [picking, setPicking] = useState<Hsv | null>(null);
  const disabled = state.disabled === true;
  const name = accessibleName(state, "Color");
  // The swatch shows any CSS color, named ones too; the picker edits `#rrggbb`.
  const swatch = draft.value;
  const start = HEX.test(draft.value) ? hexToHsv(draft.value) : START;
  const commitIfEditing = () => {
    if (draft.editing) draft.commit();
  };
  return (
    <Described state={state}>
      <div className={styles.row}>
        <Popover
          trapFocus
          onOpenChange={(_, data) => {
            if (data.open) return;
            setPicking(null);
            commitIfEditing();
          }}
        >
          <PopoverTrigger disableButtonEnhancement>
            <Tooltip content={`${name}: choose color`} relationship="label">
              <Button
                size="small"
                aria-label={`${name}: choose color`}
                disabled={disabled}
                icon={<span className={styles.swatch} style={{ backgroundColor: swatch }} />}
              />
            </Tooltip>
          </PopoverTrigger>
          <PopoverSurface aria-label={name} onKeyDown={keepKeys}>
            <ColorPicker
              color={picking ?? start}
              onColorChange={(_, data) => {
                const next = { h: data.color.h, s: data.color.s, v: data.color.v };
                setPicking(next);
                draft.edit(hsvToHex(next));
              }}
            >
              <ColorArea aria-label={`${name}: saturation and brightness`} />
              <ColorSlider aria-label={`${name}: hue`} />
            </ColorPicker>
          </PopoverSurface>
        </Popover>
        {state.concise === true ? null : (
          <Input
            appearance="underline"
            size="small"
            className={styles.text}
            value={draft.value}
            disabled={disabled}
            aria-label={`${name} value`}
            onChange={(_, data) => draft.edit(data.value)}
            onKeyDown={(event) => {
              keepKeys(event);
              if (event.key === "Enter") draft.commit();
            }}
            onBlur={commitIfEditing}
          />
        )}
      </div>
    </Described>
  );
}
