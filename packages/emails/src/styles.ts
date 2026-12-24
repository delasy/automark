import type { CSSProperties } from "react";

interface EmailStyle extends CSSProperties {
  /** Padding for Outlook on Windows, which ignores it on links. */
  msoPaddingAlt?: string;
}

const palette = {
  accent: "#1656f0",
  band: "#dbe8ff",
  border: "#e4eaf4",
  foreground: "#0e1c33",
  mutedForeground: "#56657e",
  page: "#eef4ff",
  softForeground: "#33445f",
  surface: "#ffffff",
} as const;

export const CARD_WIDTH_PX = 520;

export const fontImport =
  "@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap');";

/** Without a named stand-in, Outlook on Windows shows Times New Roman for a font it doesn't have. */
export const outlookFontFallback = "@font-face { font-family: 'Geist'; mso-font-alt: 'Arial'; }";

export const lightOnly = ":root { color-scheme: light only; supported-color-schemes: light only; }";

/** On every text style, because Outlook on Windows doesn't pass a font down into nested tables. */
const fontFamily =
  "'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";

export const main = {
  backgroundColor: palette.page,
  color: palette.softForeground,
  fontFamily,
  letterSpacing: "-0.06px",
  margin: "0",
  padding: "40px 16px",
};

export const container = {
  backgroundColor: palette.surface,
  border: `1px solid ${palette.border}`,
  borderRadius: "16px",
  boxShadow: "0 1px 2px rgba(28,60,122,.05), 0 12px 32px -16px rgba(28,60,122,.2)",
  maxWidth: `${String(CARD_WIDTH_PX)}px`,
};

export const band = {
  backgroundColor: palette.band,
  borderRadius: "15px 15px 0 0",
  padding: "17px 28px",
};

/** The text styles show only while a mail program blocks the image. */
export const logo = {
  color: palette.foreground,
  fontFamily,
  fontSize: "22px",
  fontWeight: 600,
  lineHeight: "34px",
};

export const content = {
  padding: "26px 28px 24px",
};

export const heading = {
  color: palette.foreground,
  fontFamily,
  fontSize: "23px",
  fontWeight: 600,
  letterSpacing: "-0.035em",
  lineHeight: "28px",
  margin: "0 0 14px",
  wordBreak: "break-word",
} as const;

export const paragraph = {
  color: palette.softForeground,
  fontFamily,
  fontSize: "14.5px",
  lineHeight: "23px",
  margin: "0 0 14px",
  wordBreak: "break-word",
} as const;

export const strong = {
  color: palette.foreground,
  fontFamily,
  fontWeight: 500,
};

export const textLink = {
  color: palette.accent,
  fontFamily,
  fontWeight: 500,
  textDecoration: "none",
};

export const buttonRow = {
  padding: "4px 0",
};

export const buttonCell: EmailStyle = {
  backgroundColor: palette.accent,
  borderRadius: "11px",
  msoPaddingAlt: "12px 18px",
};

export const button: EmailStyle = {
  backgroundColor: palette.accent,
  borderRadius: "11px",
  boxShadow: "inset 0 1px 0 rgba(255,255,255,.25), 0 1px 2px rgba(11,44,122,.3)",
  color: palette.surface,
  display: "inline-block",
  fontFamily,
  fontSize: "15px",
  fontWeight: 500,
  lineHeight: "20px",
  msoPaddingAlt: "0px",
  padding: "12px 18px",
  textDecoration: "none",
};

export const note = {
  color: palette.mutedForeground,
  fontFamily,
  fontSize: "13.5px",
  lineHeight: "21px",
  margin: "14px 0",
};

export const divider = {
  borderTop: `1px solid ${palette.border}`,
  margin: "40px 0 14px",
};

export const footerText = {
  color: palette.mutedForeground,
  fontFamily,
  fontSize: "12px",
  lineHeight: "17px",
  margin: "2px 0 0",
};

export const footerLink = {
  color: palette.softForeground,
  fontFamily,
  fontSize: "12.5px",
  fontWeight: 500,
  lineHeight: "18px",
  textDecoration: "none",
};
