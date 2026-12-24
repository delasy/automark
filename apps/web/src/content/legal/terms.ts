import { emails, routes } from "@huglead/shared/constants";
import { PLAN_MONTHLY_PRICE } from "../plan-price";

export const TERMS_CONTENT = `Huglead is operated and sold by Aaron Delasy, an individual based in Ukraine ("we", "us"). These terms are an agreement between you and Aaron Delasy. You accept them when you create an account or use the service.

## 1. What Huglead does

Huglead finds public signs of buying interest, prepares leads and messages, and hands them to an AI assistant you connect.

## 2. You send your own messages

Huglead does not send messages for you. You decide whom to write to. You are responsible for what you send, yourself or through your assistant, and for following the laws and platform rules that apply, including those on marketing messages.

## 3. Your assistant

Your assistant is a separate service with its own terms. What it does with leads is governed by your agreement with its provider.

## 4. Leads

Leads come from public sources and may be wrong or out of date. We do not promise a number of leads or replies.

## 5. Acceptable use

You may not:

- send spam, harass or discriminate against people, or profile them unlawfully;
- resell the data;
- use Huglead in a way that breaks another service's rules;
- try to break or overload the service.

## 6. Price and payment

Huglead costs ${PLAN_MONTHLY_PRICE}, charged in advance every month until you cancel. Tax may be added at checkout.

Paddle is our reseller and the merchant of record. It sells you the subscription, takes the payment, handles tax and sends the invoice. Aaron Delasy provides Huglead to you under these terms.

You can cancel in billing at any time. Cancelling takes effect at the end of the month you have paid for.

We announce a price change by email at least 30 days ahead.

## 7. Refunds

The [refund policy](${routes.refunds}) says when you get your money back and how to ask.

## 8. Ending your account

To close your account, email ${emails.support}. We may suspend an account that breaks these terms.

## 9. Your content

You keep your content. You let us store and process it to run the service for you.

## 10. Liability

The service is provided "as is". Our liability is limited as far as the law allows.

## 11. Changes to these terms

We announce changes by email and update the date at the top of this page.

## 12. Contact

Write to Aaron Delasy at ${emails.legal}.
`;

export const TERMS_TITLE = "Huglead Terms of Service";
export const TERMS_PAGE_TITLE = "Terms of Service · Huglead";
export const TERMS_PAGE_DESCRIPTION =
  "What Huglead does, what it costs, how to cancel, and what you are responsible for.";
export const TERMS_LAST_UPDATED = "December 24, 2026";
