/**
 * Styles shared by outputs, Markdown cells and Markdown files: monospace
 * text at the code font size, and prose for HTML and Markdown. Everything
 * is Griffel and Fluent tokens, so it works inside a shadow root too.
 */

import { makeStyles, tokens } from "@fluentui/react-components";

/** Set on the workbench root from the "Code font size" setting. */
export const CODE_FONT_SIZE = "var(--playground-code-font-size, 13px)";

export const useTextStyles = makeStyles({
  text: {
    margin: 0,
    fontFamily: tokens.fontFamilyMonospace,
    fontSize: CODE_FONT_SIZE,
    lineHeight: "1.5",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    color: tokens.colorNeutralForeground1,
  },
  stderr: {
    backgroundColor: tokens.colorStatusDangerBackground1,
    paddingInline: tokens.spacingHorizontalXS,
    borderRadius: tokens.borderRadiusSmall,
  },
  note: { color: tokens.colorNeutralForeground3 },
  link: { color: tokens.colorBrandForegroundLink },
});

export const useProseStyles = makeStyles({
  prose: {
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    color: tokens.colorNeutralForeground1,
    overflowWrap: "anywhere",
    "& > :first-child": { marginTop: 0 },
    "& > :last-child": { marginBottom: 0 },
    "& h1": { fontSize: tokens.fontSizeHero700, lineHeight: tokens.lineHeightHero700, fontWeight: tokens.fontWeightSemibold, margin: `${tokens.spacingVerticalL} 0 ${tokens.spacingVerticalS}` },
    "& h2": { fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500, fontWeight: tokens.fontWeightSemibold, margin: `${tokens.spacingVerticalL} 0 ${tokens.spacingVerticalS}` },
    "& h3": { fontSize: tokens.fontSizeBase400, lineHeight: tokens.lineHeightBase400, fontWeight: tokens.fontWeightSemibold, margin: `${tokens.spacingVerticalM} 0 ${tokens.spacingVerticalXS}` },
    "& h4, & h5, & h6": { fontSize: tokens.fontSizeBase300, fontWeight: tokens.fontWeightSemibold, margin: `${tokens.spacingVerticalM} 0 ${tokens.spacingVerticalXS}` },
    "& p": { margin: `0 0 ${tokens.spacingVerticalS}` },
    "& ul, & ol": { margin: `0 0 ${tokens.spacingVerticalS}`, paddingLeft: tokens.spacingHorizontalXXL },
    "& a": { color: tokens.colorBrandForegroundLink },
    "& code": {
      fontFamily: tokens.fontFamilyMonospace,
      fontSize: "0.92em",
      padding: `0 ${tokens.spacingHorizontalXXS}`,
      borderRadius: tokens.borderRadiusSmall,
      backgroundColor: tokens.colorNeutralBackground3,
    },
    "& pre": {
      margin: `0 0 ${tokens.spacingVerticalS}`,
      padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalM}`,
      borderRadius: tokens.borderRadiusMedium,
      backgroundColor: tokens.colorNeutralBackground3,
      overflowX: "auto",
    },
    "& pre code": { padding: 0, backgroundColor: "transparent" },
    "& blockquote": {
      margin: `0 0 ${tokens.spacingVerticalS}`,
      paddingLeft: tokens.spacingHorizontalM,
      borderLeft: `${tokens.strokeWidthThick} solid ${tokens.colorNeutralStroke1}`,
      color: tokens.colorNeutralForeground2,
    },
    "& hr": { border: "none", borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`, margin: `${tokens.spacingVerticalM} 0` },
    "& img, & svg, & video": { maxWidth: "100%", height: "auto" },
    "& table": {
      borderCollapse: "collapse",
      fontSize: tokens.fontSizeBase200,
      fontVariantNumeric: "tabular-nums",
      margin: `0 0 ${tokens.spacingVerticalS}`,
      display: "block",
      overflowX: "auto",
      maxWidth: "100%",
    },
    "& th, & td": {
      padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalM}`,
      textAlign: "right",
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    },
    "& th": { fontWeight: tokens.fontWeightSemibold },
    "& math[display=block]": { margin: `${tokens.spacingVerticalS} 0`, overflowX: "auto" },
  },
});
