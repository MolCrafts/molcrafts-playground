/**
 * The Play widget: a timer in the page that steps `value` from `min` to
 * `max`, every `interval` ms, while `playing`. Usually jslinked to a slider.
 */

import { useEffect } from "react";

import { makeStyles, ToggleButton, tokens, Tooltip } from "@fluentui/react-components";
import { ArrowRepeatAllRegular, PauseRegular, PlayRegular, StopRegular } from "@fluentui/react-icons";

import { num } from "../layout.ts";
import { accessibleName, Described, IconButton, type ViewProps, type WidgetViewComponent } from "./common.tsx";

const usePlayStyles = makeStyles({
  group: { display: "flex", gap: tokens.spacingHorizontalXS },
});

function PlayView({ model, state }: ViewProps) {
  const styles = usePlayStyles();
  const playing = state.playing === true;
  const repeat = state.repeat === true;
  const disabled = state.disabled === true;
  const interval = Math.max(10, num(state.interval, 100));

  useEffect(() => {
    if (!playing || disabled) return undefined;
    const timer = setInterval(() => {
      const min = num(model.get("min"), 0);
      const max = num(model.get("max"), 100);
      const step = num(model.get("step"), 1) || 1;
      const next = num(model.get("value"), min) + step;
      if (next <= max) model.update({ value: next });
      else if (model.get("repeat") === true) model.update({ value: min });
      else model.update({ playing: false });
    }, interval);
    return () => clearInterval(timer);
  }, [model, playing, disabled, interval]);

  const name = accessibleName(state, "Animation");
  return (
    <Described state={state}>
      <div className={styles.group} role="group" aria-label={name}>
        <IconButton
          label={playing ? "Pause" : "Play"}
          appearance={playing ? "primary" : "secondary"}
          icon={playing ? <PauseRegular /> : <PlayRegular />}
          disabled={disabled}
          onClick={() => {
            const atEnd = num(state.value, 0) >= num(state.max, 100);
            model.update(atEnd && !playing ? { value: num(state.min, 0), playing: true } : { playing: !playing });
          }}
        />
        <IconButton
          label="Stop and rewind"
          icon={<StopRegular />}
          disabled={disabled}
          onClick={() => model.update({ playing: false, value: num(state.min, 0) })}
        />
        {state.show_repeat !== false ? (
          <Tooltip content="Repeat" relationship="label">
            <ToggleButton
              size="small"
              aria-label="Repeat"
              icon={<ArrowRepeatAllRegular />}
              checked={repeat}
              disabled={disabled}
              onClick={() => model.update({ repeat: !repeat })}
            />
          </Tooltip>
        ) : null}
      </div>
    </Described>
  );
}

export const PLAY_VIEWS: Readonly<Record<string, WidgetViewComponent>> = { PlayView };
