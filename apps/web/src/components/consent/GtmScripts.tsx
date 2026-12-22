import Script from "next/script";
import { buildConsentInitScript, buildGtmLoaderScript, resolveGtmConfig } from "../../lib/gtm";

const gtmConfig = resolveGtmConfig();

const gtmScripts = gtmConfig ? (
  <>
    <Script id="consent-init" strategy="afterInteractive">
      {buildConsentInitScript()}
    </Script>
    <Script id="gtm-loader" strategy="afterInteractive">
      {buildGtmLoaderScript(gtmConfig)}
    </Script>
  </>
) : null;

export function GtmScripts() {
  return gtmScripts;
}
