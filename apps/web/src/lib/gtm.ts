import { time } from "@automark/shared/constants";
import { clientEnv } from "../env/client";
import {
  CONSENT_COOKIE_MAX_AGE_SECONDS,
  CONSENT_COOKIE_NAME,
  CONSENT_REGION_COOKIE_NAME,
  CONSENT_REGION_OPT_OUT_VALUE,
  CONSENT_VERSION,
  consentSignalStates,
  FULL_CONSENT,
  NECESSARY_ONLY_CONSENT,
} from "./consent";

export interface GtmConfig {
  containerId: string;
  gatewayPath: string;
}

const EDGE_SLASHES = /^\/+|\/+$/g;

export function resolveGtmConfig(): GtmConfig | null {
  const containerId = clientEnv.NEXT_PUBLIC_GTM_CONTAINER_ID;
  const rawPath = clientEnv.NEXT_PUBLIC_TAG_GATEWAY_PATH;

  if (containerId === undefined || rawPath === undefined) {
    return null;
  }

  return { containerId, gatewayPath: rawPath.replace(EDGE_SLASHES, "") };
}

export function buildConsentInitScript(): string {
  const deniedDefaults = JSON.stringify(consentSignalStates(NECESSARY_ONLY_CONSENT));
  const grantedDefaults = JSON.stringify(consentSignalStates(FULL_CONSENT));
  const consentCookieName = JSON.stringify(CONSENT_COOKIE_NAME);
  const regionCookieName = JSON.stringify(CONSENT_REGION_COOKIE_NAME);
  const regionOptOutValue = JSON.stringify(CONSENT_REGION_OPT_OUT_VALUE);
  const consentMaxAgeMs = CONSENT_COOKIE_MAX_AGE_SECONDS * time.ONE_SECOND;

  return [
    "(function(){",
    "window.dataLayer=window.dataLayer||[];",
    "function gtag(){dataLayer.push(arguments);}",
    "window.gtag=gtag;",
    'function readCookie(name){var parts=document.cookie.split("; ");for(var i=0;i<parts.length;i++){var eq=parts[i].indexOf("=");if(eq!==-1&&parts[i].slice(0,eq)===name){return parts[i].slice(eq+1);}}return null;}',
    `gtag("consent","default",readCookie(${regionCookieName})===${regionOptOutValue}?${grantedDefaults}:${deniedDefaults});`,
    `var raw=readCookie(${consentCookieName});`,
    "if(raw!==null){",
    "try{",
    "var stored=JSON.parse(decodeURIComponent(raw));",
    'var valid=!!stored&&typeof stored==="object"&&typeof stored.analytics==="boolean"&&typeof stored.marketing==="boolean"&&typeof stored.preference==="boolean"&&typeof stored.ts==="number"&&typeof stored.v==="number";',
    `if(valid&&stored.v>=${CONSENT_VERSION}&&stored.ts+${consentMaxAgeMs}>Date.now()){`,
    'var state=function(granted){return granted?"granted":"denied";};',
    'gtag("consent","update",{ad_personalization:state(stored.marketing),ad_storage:state(stored.marketing),ad_user_data:state(stored.marketing),analytics_storage:state(stored.analytics),functionality_storage:state(stored.preference),personalization_storage:state(stored.preference),security_storage:"granted"});',
    "}",
    "}catch(e){}",
    "}",
    "})();",
  ].join("");
}

export function buildGtmLoaderScript(config: GtmConfig): string {
  const src = `/${config.gatewayPath}/gtm.js?id=${encodeURIComponent(config.containerId)}`;

  return [
    "(function(d,s){",
    'window.dataLayer.push({"gtm.start":new Date().getTime(),event:"gtm.js"});',
    "var j=d.createElement(s),f=d.getElementsByTagName(s)[0];",
    "j.async=true;",
    `j.src=${JSON.stringify(src)};`,
    "f.parentNode.insertBefore(j,f);",
    '})(document,"script");',
  ].join("");
}
