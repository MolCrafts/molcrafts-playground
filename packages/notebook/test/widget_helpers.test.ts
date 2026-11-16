import assert from "node:assert/strict";
import { test } from "node:test";

import { formatNumber } from "../src/widgets/format.ts";
import { cssLength, layoutStyle } from "../src/widgets/layout.ts";

test("readout formats ipywidgets uses", () => {
  assert.equal(formatNumber(3.14159, ".2f"), "3.14");
  assert.equal(formatNumber(7.6, "d"), "8");
  assert.equal(formatNumber(1234567, ",d"), "1,234,567");
  assert.equal(formatNumber(0.000123456, ".3g"), "0.000123");
  assert.equal(formatNumber(0.25, ".0%"), "25%");
  assert.equal(formatNumber(1.5, ".3~f"), "1.5");
  assert.equal(formatNumber(12345, ".2e"), "1.23e+4");
  assert.equal(formatNumber(1500, ".2s"), "1.5k");
});

test("an unreadable format falls back to the plain number", () => {
  assert.equal(formatNumber(2.5, "nonsense"), "2.5");
  assert.equal(formatNumber(2.5, ""), "2.5");
  assert.equal(formatNumber(Number.NaN, ".2f"), "NaN");
});

test("layout traits become CSS; unset traits are skipped", () => {
  assert.deepEqual(layoutStyle({ width: "50%", flex_flow: "row wrap", grid_gap: "4px", height: null, border: "" }), {
    width: "50%",
    flexFlow: "row wrap",
    gap: "4px",
  });
  assert.deepEqual(layoutStyle({ unrelated: "x" }), {});
});

test("lengths accept numbers, bare numbers and CSS strings", () => {
  assert.equal(cssLength(120), "120px");
  assert.equal(cssLength("80"), "80px");
  assert.equal(cssLength("10em"), "10em");
  assert.equal(cssLength(""), undefined);
  assert.equal(cssLength(null), undefined);
});
