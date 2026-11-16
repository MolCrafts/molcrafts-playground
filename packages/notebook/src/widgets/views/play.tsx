/**
 * The Play widget: a timer in the page that steps `value` from `min` to
 * `max`, every `interval` ms, while `playing`. Usually jslinked to a slider.
 */

import { useEffect } from "react";

import { ArrowRepeatAllRegular, PauseRegular, PlayRegular, StopRegular } from "@fluentui/react-icons";

import { num } from "../layout.ts";
import { accessibleName, Described, IconButton, type ViewProps, type WidgetViewComponent } from "./common.tsx";

function PlayView({ model, state }: ViewProps) {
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
      <div className="mcnb-w-play" role="group" aria-label={name}>
        <IconButton
          label={playing ? "Pause" : "Play"}
          selected={playing}
          disabled={disabled}
          onClick={() => {
            const atEnd = num(state.value, 0) >= num(state.max, 100);
            model.update(atEnd && !playing ? { value: num(state.min, 0), playing: true } : { playing: !playing });
          }}
        >
          {playing ? <PauseRegular aria-hidden /> : <PlayRegular aria-hidden />}
        </IconButton>
        <IconButton
          label="Stop and rewind"
          disabled={disabled}
          onClick={() => model.update({ playing: false, value: num(state.min, 0) })}
        >
          <StopRegular aria-hidden />
        </IconButton>
        {state.show_repeat !== false ? (
          <IconButton
            label="Repeat"
            selected={repeat}
            aria-pressed={repeat}
            disabled={disabled}
            onClick={() => model.update({ repeat: !repeat })}
          >
            <ArrowRepeatAllRegular aria-hidden />
          </IconButton>
        ) : null}
      </div>
    </Described>
  );
}

export const PLAY_VIEWS: Readonly<Record<string, WidgetViewComponent>> = { PlayView };
