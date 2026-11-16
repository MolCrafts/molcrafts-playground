import assert from "node:assert/strict";
import { test } from "node:test";

import { parseAnsi } from "../src/render/ansi.ts";

const ESC = "\u001b";

test("plain text is one unstyled segment", () => {
  assert.deepEqual(parseAnsi("hello"), [{ text: "hello", style: {} }]);
  assert.deepEqual(parseAnsi(""), []);
});

test("the 16 colors map to named slots and reset clears them", () => {
  assert.deepEqual(parseAnsi(`${ESC}[31mred${ESC}[0m plain ${ESC}[1;92mbold green`), [
    { text: "red", style: { fg: "red" } },
    { text: " plain ", style: {} },
    { text: "bold green", style: { bold: true, fg: "bright-green" } },
  ]);
  assert.deepEqual(parseAnsi(`${ESC}[44mbg${ESC}[49mnone`), [
    { text: "bg", style: { bg: "blue" } },
    { text: "none", style: {} },
  ]);
});

test("256-color and truecolor become rgb values", () => {
  assert.deepEqual(parseAnsi(`${ESC}[38;5;196mx`)[0]?.style, { fg: "rgb(255,0,0)" });
  assert.deepEqual(parseAnsi(`${ESC}[38;5;244mx`)[0]?.style, { fg: "rgb(128,128,128)" });
  assert.deepEqual(parseAnsi(`${ESC}[48;2;10;20;30mx`)[0]?.style, { bg: "rgb(10,20,30)" });
  assert.deepEqual(parseAnsi(`${ESC}[38;5;3mx`)[0]?.style, { fg: "yellow" });
});

test("attribute resets turn off only their attribute", () => {
  const [a, b, c] = parseAnsi(`${ESC}[1;3;4ma${ESC}[22mb${ESC}[23;24mc`);
  assert.deepEqual(a?.style, { bold: true, italic: true, underline: true });
  assert.deepEqual(b?.style, { italic: true, underline: true });
  assert.deepEqual(c?.style, {});
});

test("an empty SGR is a reset; other escapes are dropped", () => {
  assert.deepEqual(parseAnsi(`${ESC}[31ma${ESC}[mb`), [
    { text: "a", style: { fg: "red" } },
    { text: "b", style: {} },
  ]);
  assert.deepEqual(parseAnsi(`a${ESC}[2Kb${ESC}[1Ac${ESC}]0;title\u0007d`), [{ text: "abcd", style: {} }]);
});

test("inverse swaps the colors it has", () => {
  assert.deepEqual(parseAnsi(`${ESC}[31;7mx`)[0]?.style, { fg: "red", inverse: true });
});
