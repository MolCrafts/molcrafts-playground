/**
 * Slider readouts: the part of d3-format that ipywidgets' `readout_format`
 * uses in practice — `[,][.precision][~][type]` with types d, f, e, g, %
 * and s. Fill, alignment, sign and width are accepted and ignored. An
 * unreadable format falls back to `String(value)`.
 */

const SPEC = /^(?:.?[<>=^])?[-+ (]?[$#]?0?\d*(,)?(?:\.(\d+))?(~)?([defgs%])?$/;
const SI_PREFIXES = ["y", "z", "a", "f", "p", "n", "µ", "m", "", "k", "M", "G", "T", "P", "E", "Z", "Y"];

function trimZeros(text: string): string {
  return text.replace(/(\.\d*?)0+(?=$|e)/, "$1").replace(/\.(?=$|e)/, "");
}

function group(text: string): string {
  const [whole = "", fraction] = text.split(".");
  const sign = whole.startsWith("-") ? "-" : "";
  const digits = sign ? whole.slice(1) : whole;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? `${sign}${grouped}` : `${sign}${grouped}.${fraction}`;
}

function si(value: number, precision: number): string {
  if (value === 0) return (0).toPrecision(precision);
  const exponent = Math.max(-8, Math.min(8, Math.floor(Math.log10(Math.abs(value)) / 3)));
  const scaled = value / 10 ** (exponent * 3);
  return `${scaled.toPrecision(precision)}${SI_PREFIXES[exponent + 8]}`;
}

export function formatNumber(value: number, format: string): string {
  if (!Number.isFinite(value)) return String(value);
  const match = SPEC.exec(format.trim());
  if (!match) return String(value);
  const [, comma, digits, tilde, type] = match;
  const precision = digits === undefined ? undefined : Number(digits);
  let text: string;
  switch (type) {
    case "d":
      text = Math.round(value).toString();
      break;
    case "f":
      text = value.toFixed(precision ?? 6);
      break;
    case "e":
      text = value.toExponential(precision ?? 6);
      break;
    case "g":
      text = value.toPrecision(Math.max(1, precision ?? 6));
      break;
    case "%":
      text = (value * 100).toFixed(precision ?? 6);
      break;
    case "s":
      text = si(value, Math.max(1, precision ?? 6));
      break;
    default:
      text = precision === undefined ? String(value) : value.toPrecision(Math.max(1, precision));
  }
  if (tilde || type === undefined) text = trimZeros(text);
  if (comma && type !== "e" && type !== "s") text = group(text);
  return type === "%" ? `${text}%` : text;
}
