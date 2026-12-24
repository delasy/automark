import { brandSlogan } from "@huglead/shared/constants";
import type { ReactNode } from "react";
import { Body, Container, Head, Hr, Html, Img, Link, Preview, Section, Text } from "react-email";
import {
  band,
  container,
  content,
  divider,
  fontImport,
  footerLink,
  footerText,
  lightOnly,
  logo,
  main,
  outlookFontFallback,
} from "./styles.js";

export const CDN_URL_TOKEN = "{{cdnUrl}}";

/**
 * Outlook on Windows ignores `max-width`, so it needs a fixed-width table around the card, in
 * comments only it reads. React can't write comments: `scripts/render.ts` puts them here.
 */
export const OUTLOOK_CARD_OPEN_TOKEN = "{{outlookCardOpen}}";
export const OUTLOOK_CARD_CLOSE_TOKEN = "{{outlookCardClose}}";

export interface BaseEmailLayoutProps {
  preview: string;
  footerLinkHref: string;
  footerLinkLabel: string;
  children: ReactNode;
}

export function BaseEmailLayout(props: BaseEmailLayoutProps): React.ReactElement {
  return (
    <Html lang="en">
      <Head>
        <meta content="width=device-width, initial-scale=1" name="viewport" />
        <meta content="light only" name="color-scheme" />
        <meta content="light only" name="supported-color-schemes" />
        <style>{fontImport}</style>
        <style>{outlookFontFallback}</style>
        <style>{lightOnly}</style>
      </Head>
      <Preview>{props.preview}</Preview>
      <Body style={main}>
        {OUTLOOK_CARD_OPEN_TOKEN}
        <Container style={container}>
          <Section style={band}>
            <Img
              alt="Huglead"
              height="34"
              src={`${CDN_URL_TOKEN}/email/logo.png?v=20261223`}
              style={logo}
              width="114"
            />
          </Section>

          <Section style={content}>
            {props.children}

            <Hr style={divider} />

            <Text style={footerText}>{brandSlogan}</Text>

            <Text style={footerText}>
              <Link href={props.footerLinkHref} style={footerLink}>
                {props.footerLinkLabel}
              </Link>
            </Text>
          </Section>
        </Container>
        {OUTLOOK_CARD_CLOSE_TOKEN}
      </Body>
    </Html>
  );
}
