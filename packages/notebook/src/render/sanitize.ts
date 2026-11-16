/**
 * HTML from outputs and Markdown goes through DOMPurify before it reaches
 * the page. Scripts and event handlers are removed; tables, styles, SVG
 * and KaTeX's MathML stay. Links open in a new tab.
 */

import DOMPurify from "dompurify";

let hooked = false;

function purifier() {
  if (!hooked) {
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "A" && node.getAttribute("href")?.startsWith("http")) {
        node.setAttribute("target", "_blank");
        node.setAttribute("rel", "noopener noreferrer");
      }
    });
    hooked = true;
  }
  return DOMPurify;
}

export function sanitizeHtml(html: string): string {
  return purifier().sanitize(html, { USE_PROFILES: { html: true, svg: true, svgFilters: true, mathMl: true } });
}

export function sanitizeSvg(svg: string): string {
  return purifier().sanitize(svg, { USE_PROFILES: { svg: true, svgFilters: true } });
}
