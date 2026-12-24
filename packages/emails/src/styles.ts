export const palette = {
  accent: "#19a337",
  background: "#fafafa",
  border: "#ededed",
  eyebrow: "#a3a3a3",
  foreground: "#000000",
  mutedForeground: "#666666",
  surface: "#ffffff",
  tertiaryForeground: "#888888",
} as const;

export const fontStack =
  "'Geist', 'Space Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, sans-serif";

export const main = {
  backgroundColor: palette.background,
  color: palette.foreground,
  fontFamily: fontStack,
  margin: "0",
  padding: "0",
};

export const container = {
  backgroundColor: palette.surface,
  border: `1px solid ${palette.border}`,
  borderRadius: "10px",
  margin: "40px auto",
  maxWidth: "480px",
  padding: "32px",
};

export const brandRow = {
  paddingBottom: "8px",
};

export const logoMark = {
  display: "inline-block",
  marginRight: "10px",
  verticalAlign: "middle",
} as const;

export const wordmark = {
  color: palette.foreground,
  display: "inline-block",
  fontFamily: "'Space Grotesk', " + fontStack,
  fontSize: "22px",
  fontWeight: 700,
  letterSpacing: "-0.03em",
  lineHeight: "1",
  margin: "0",
  verticalAlign: "middle",
};

export const heading = {
  color: palette.foreground,
  fontFamily: "'Space Grotesk', " + fontStack,
  fontSize: "22px",
  fontWeight: 700,
  letterSpacing: "-0.02em",
  lineHeight: "1.3",
  margin: "24px 0 12px",
};

export const paragraph = {
  color: palette.mutedForeground,
  fontSize: "14px",
  lineHeight: "1.6",
  margin: "0 0 14px",
};

export const fieldLabel = {
  color: palette.eyebrow,
  fontSize: "12px",
  fontWeight: 500,
  letterSpacing: "0.02em",
  lineHeight: "1.5",
  margin: "0 0 2px",
};

export const messageBlock = {
  ...paragraph,
  color: palette.foreground,
  whiteSpace: "pre-wrap",
} as const;

export const button = {
  backgroundColor: palette.accent,
  borderRadius: "8px",
  color: palette.surface,
  display: "inline-block",
  fontSize: "14px",
  fontWeight: 600,
  padding: "11px 20px",
  textDecoration: "none",
};

export const ctaLink = {
  color: palette.accent,
  fontSize: "14px",
  fontWeight: 500,
  textDecoration: "none",
};

const strangersText = {
  overflowWrap: "anywhere",
  wordBreak: "break-word",
} as const;

export const topLeadName = {
  ...heading,
  ...strangersText,
  margin: "24px 0 4px",
};

export const leadName = {
  ...strangersText,
  color: palette.foreground,
  fontSize: "16px",
  fontWeight: 600,
  lineHeight: "1.4",
  margin: "20px 0 2px",
};

export const leadWhyNow = {
  ...paragraph,
  ...strangersText,
  margin: "0 0 4px",
};

export const leadSource = {
  ...paragraph,
  margin: "0",
};

export const moreLeads = {
  ...paragraph,
  margin: "20px 0 0",
};

export const nextStep = {
  ...paragraph,
  color: palette.foreground,
  margin: "24px 0 14px",
};

export const divider = {
  borderColor: palette.border,
  borderStyle: "solid",
  borderWidth: "1px 0 0",
  margin: "28px 0 16px",
};

export const footerText = {
  color: palette.tertiaryForeground,
  fontSize: "12px",
  lineHeight: "1.5",
  margin: "0 0 4px",
};

export const footerLink = {
  color: palette.tertiaryForeground,
  fontSize: "12px",
  textDecoration: "underline",
};

export const fontImport = `@import url('https://fonts.googleapis.com/css2?family=Geist:wght@400;500;700&family=Space+Grotesk:wght@500;700&display=swap');`;
