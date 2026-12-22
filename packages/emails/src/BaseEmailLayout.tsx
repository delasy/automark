import { brandSlogan } from "@automark/shared/constants";
import type { ReactNode } from "react";
import { Body, Container, Head, Hr, Html, Img, Link, Preview, Section, Text } from "react-email";
import {
  brandRow,
  container,
  divider,
  fontImport,
  footerLink,
  footerText,
  logoMark,
  main,
  wordmark,
} from "./styles.js";

export const CDN_URL_TOKEN = "{{cdnUrl}}";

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
        <style>{fontImport}</style>
      </Head>
      <Preview>{props.preview}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={brandRow}>
            <Img
              alt="Automark"
              height="40"
              src={`${CDN_URL_TOKEN}/email/logo.png?v=20261120`}
              style={logoMark}
              width="40"
            />

            <span style={wordmark}>automark</span>
          </Section>

          {props.children}

          <Hr style={divider} />

          <Text style={footerText}>{brandSlogan}</Text>

          <Text style={footerText}>
            <Link href={props.footerLinkHref} style={footerLink}>
              {props.footerLinkLabel}
            </Link>
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
