import { billingCountryCodes } from "@huglead/shared/constants";
import {
  ApiError,
  Environment,
  Paddle,
  type CreateAddressRequestBody,
  type EventEntity,
  type Price,
  type Subscription,
  type Transaction,
} from "@paddle/paddle-node-sdk";
import * as z from "zod";
import { env } from "../../env.js";
import {
  OrganizationPlanCustomDataSchema,
  type OrganizationPlanCustomData,
} from "./organization-plan-custom-data.js";

export interface PaddleCustomerSummary {
  id: string;
  email: string;
}

export type PaddleProviderErrorKind =
  "unconfigured" | "conflict" | "rate_limited" | "unavailable" | "timeout" | "failed";

export class PaddleProviderError extends Error {
  public constructor(
    public readonly kind: PaddleProviderErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "PaddleProviderError";
  }
}

export interface PaddleAddressInput {
  countryCode: string;
  firstLine: string;
  secondLine: string | null;
  city: string;
  region: string | null;
  postalCode: string;
}

export interface PaddleCustomerUpdate {
  email: string;
}

export interface PaddleSubscriptionCheckoutInput {
  customerId: string;
  addressId: string;
  organizationId: string;
  priceId: string;
}

const ORGANIZATION_PLAN_QUANTITY = 1;

export interface PaddleScheduledChange {
  effectiveAt: Date;
}

export type PaddleSubscriptionStatus = Subscription["status"];

export interface PaddleSubscriptionSummary {
  customerId: string;
  status: PaddleSubscriptionStatus;
  priceId: string | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  scheduledChange: PaddleScheduledChange | null;
}

export type PaddleTransactionStatus = Transaction["status"];

export interface PaddleTransactionSummary {
  id: string;
  status: PaddleTransactionStatus;
  charged: boolean;
}

export type EarlierCheckoutState = "closed" | "paying" | "paid";

export interface PaddlePortalSubscriptionUrls {
  id: string;
  updateSubscriptionPaymentMethod: string;
}

export interface PaddlePortalSession {
  overview: string;
  subscriptions: PaddlePortalSubscriptionUrls[];
}

export interface PaddlePeriod {
  interval: string;
  frequency: number;
}

export interface PaddlePriceSummary {
  id: string;
  lookupKey: string | null;
  amountMinor: number;
  currency: string;
  countryPriceCount: number;
  billingCycle: PaddlePeriod | null;
  trialPeriod: PaddlePeriod | null;
  quantityMinimum: number;
  quantityMaximum: number;
}

const ENVIRONMENTS: Readonly<Record<"sandbox" | "production", Environment>> = {
  sandbox: Environment.sandbox,
  production: Environment.production,
};

function isConflictApiError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.code === "customer_already_exists";
}

function isNotFoundApiError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.code === "entity_not_found";
}

function isPaymentUnderwayApiError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.code === "transaction_immutable_while_processing_payment";
}

function isSettledTransactionApiError(err: unknown): err is ApiError {
  return err instanceof ApiError && err.code === "transaction_invalid_status_change";
}

function toProviderError(err: unknown): PaddleProviderError {
  if (err instanceof PaddleProviderError) {
    return err;
  }

  if (err instanceof ApiError) {
    if (err.code === "too_many_requests" || err.retryAfter !== null) {
      return new PaddleProviderError("rate_limited", err.message);
    }

    if (err.type === "service") {
      return new PaddleProviderError("unavailable", err.message);
    }

    return new PaddleProviderError("failed", err.message);
  }

  if (err instanceof Error) {
    if (err.name === "TimeoutError" || err.name === "AbortError") {
      return new PaddleProviderError("timeout", err.message);
    }

    return new PaddleProviderError("unavailable", err.message);
  }

  return new PaddleProviderError("unavailable", "request failed");
}

export class PaddleProvider {
  private readonly client: Paddle | null;

  public constructor(apiKey: string | undefined, environment: "sandbox" | "production") {
    this.client =
      apiKey === undefined ? null : new Paddle(apiKey, { environment: ENVIRONMENTS[environment] });
  }

  public isConfigured(): boolean {
    return this.client !== null;
  }

  public async createCustomer(email: string, name: string): Promise<string> {
    const client = this.requireClient();

    try {
      const customer = await client.customers.create({ email, name });
      return customer.id;
    } catch (err) {
      if (isConflictApiError(err)) {
        throw new PaddleProviderError("conflict", err.message);
      }

      throw toProviderError(err);
    }
  }

  public async getCustomer(customerId: string): Promise<PaddleCustomerSummary | null> {
    const client = this.requireClient();

    try {
      const customer = await client.customers.get(customerId);
      return { id: customer.id, email: customer.email };
    } catch (err) {
      if (isNotFoundApiError(err)) {
        return null;
      }

      throw toProviderError(err);
    }
  }

  public async updateCustomer(customerId: string, input: PaddleCustomerUpdate): Promise<void> {
    const client = this.requireClient();

    try {
      await client.customers.update(customerId, { email: input.email });
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async findCustomerByEmail(email: string): Promise<PaddleCustomerSummary | null> {
    const client = this.requireClient();

    try {
      const collection = client.customers.list({ email: [email] });

      for await (const customer of collection) {
        if (customer.email.toLowerCase() === email.toLowerCase()) {
          return { id: customer.id, email: customer.email };
        }
      }

      return null;
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async listPrices(productId: string): Promise<PaddlePriceSummary[]> {
    const client = this.requireClient();

    try {
      const collection = client.prices.list({
        productId: [productId],
        status: ["active"],
      });

      const summaries: PaddlePriceSummary[] = [];

      for await (const price of collection) {
        summaries.push(toPriceSummary(price));
      }

      return summaries;
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async createAddress(customerId: string, input: PaddleAddressInput): Promise<string> {
    const client = this.requireClient();

    try {
      const address = await client.addresses.create(customerId, toAddressBody(input));
      return address.id;
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async updateAddress(
    customerId: string,
    addressId: string,
    input: PaddleAddressInput,
  ): Promise<string | null> {
    const client = this.requireClient();

    try {
      const address = await client.addresses.update(customerId, addressId, toAddressBody(input));
      return address.id;
    } catch (err) {
      if (isNotFoundApiError(err)) {
        return null;
      }

      throw toProviderError(err);
    }
  }

  public async createSubscriptionTransaction(
    input: PaddleSubscriptionCheckoutInput,
  ): Promise<string> {
    const client = this.requireClient();

    try {
      const transaction = await client.transactions.create({
        customerId: input.customerId,
        addressId: input.addressId,
        customData: {
          kind: "organization_plan",
          organizationId: input.organizationId,
        } satisfies OrganizationPlanCustomData,
        items: [{ priceId: input.priceId, quantity: ORGANIZATION_PLAN_QUANTITY }],
      });

      return transaction.id;
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async closeUnpaidOrganizationCheckouts(
    customerId: string,
    organizationId: string,
  ): Promise<EarlierCheckoutState> {
    const client = this.requireClient();

    try {
      const collection = client.transactions.list({
        customerId: [customerId],
        origin: ["api"],
        status: ["draft", "ready", "paid"],
      });

      const checkouts: Transaction[] = [];

      for await (const transaction of collection) {
        if (namesOrganization(transaction, organizationId)) {
          checkouts.push(transaction);
        }
      }

      const states: EarlierCheckoutState[] = [];

      for (const { id, status } of checkouts) {
        states.push(status === "paid" ? "paid" : await closeUnpaidCheckout(client, id));
      }

      if (states.includes("paid")) {
        return "paid";
      }

      return states.includes("paying") ? "paying" : "closed";
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async hasOpenOrganizationSubscription(
    customerId: string,
    organizationId: string,
  ): Promise<boolean> {
    const client = this.requireClient();

    try {
      const collection = client.subscriptions.list({ customerId: [customerId] });

      for await (const subscription of collection) {
        if (subscription.status !== "canceled" && namesOrganization(subscription, organizationId)) {
          return true;
        }
      }

      return false;
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async getSubscription(subscriptionId: string): Promise<PaddleSubscriptionSummary | null> {
    const client = this.requireClient();

    try {
      const subscription = await client.subscriptions.get(subscriptionId);
      return toSubscriptionSummary(subscription);
    } catch (err) {
      if (isNotFoundApiError(err)) {
        return null;
      }

      throw toProviderError(err);
    }
  }

  public async cancelSubscription(subscriptionId: string): Promise<PaddleSubscriptionSummary> {
    const client = this.requireClient();

    try {
      const subscription = await client.subscriptions.cancel(subscriptionId, {
        effectiveFrom: "next_billing_period",
      });

      return toSubscriptionSummary(subscription);
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async cancelSubscriptionImmediately(
    subscriptionId: string,
  ): Promise<PaddleSubscriptionSummary> {
    const client = this.requireClient();

    try {
      const subscription = await client.subscriptions.cancel(subscriptionId, {
        effectiveFrom: "immediately",
      });

      return toSubscriptionSummary(subscription);
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async listPaidTransactions(subscriptionId: string): Promise<PaddleTransactionSummary[]> {
    const client = this.requireClient();

    try {
      const collection = client.transactions.list({
        subscriptionId: [subscriptionId],
        status: ["paid", "completed"],
      });

      const summaries: PaddleTransactionSummary[] = [];

      for await (const transaction of collection) {
        summaries.push(toTransactionSummary(transaction));
      }

      return summaries;
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async refundTransaction(transactionId: string, reason: string): Promise<void> {
    const client = this.requireClient();

    try {
      await client.adjustments.create({
        action: "refund",
        type: "full",
        transactionId,
        reason,
      });
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async removeScheduledChange(subscriptionId: string): Promise<PaddleSubscriptionSummary> {
    const client = this.requireClient();

    try {
      const subscription = await client.subscriptions.update(subscriptionId, {
        scheduledChange: null,
      });

      return toSubscriptionSummary(subscription);
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async createCustomerPortalSession(
    customerId: string,
    subscriptionIds: string[],
  ): Promise<PaddlePortalSession> {
    const client = this.requireClient();

    try {
      const session = await client.customerPortalSessions.create(customerId, subscriptionIds);

      return {
        overview: session.urls.general.overview,
        subscriptions: session.urls.subscriptions.map((subscription) => ({
          id: subscription.id,
          updateSubscriptionPaymentMethod: subscription.updateSubscriptionPaymentMethod,
        })),
      };
    } catch (err) {
      throw toProviderError(err);
    }
  }

  public async verifyAndParseWebhook(
    rawBody: string,
    secret: string,
    signature: string,
  ): Promise<EventEntity> {
    const client = this.requireClient();
    return client.webhooks.unmarshal(rawBody, secret, signature);
  }

  private requireClient(): Paddle {
    if (this.client === null) {
      throw new PaddleProviderError("unconfigured", "Paddle API key is not configured");
    }

    return this.client;
  }
}

function toAddressBody(input: PaddleAddressInput): CreateAddressRequestBody {
  const body: CreateAddressRequestBody = {
    countryCode: toCountryCode(input.countryCode),
    firstLine: input.firstLine,
    city: input.city,
    postalCode: input.postalCode,
  };

  if (input.secondLine !== null) {
    body.secondLine = input.secondLine;
  }

  if (input.region !== null) {
    body.region = input.region;
  }

  return body;
}

const PriceCustomDataSchema = z.object({ lookup_key: z.string().min(1) });

function toPriceSummary(price: Price): PaddlePriceSummary {
  const customData = PriceCustomDataSchema.safeParse(price.customData);

  return {
    id: price.id,
    lookupKey: customData.success ? customData.data.lookup_key : null,
    amountMinor: Number(price.unitPrice.amount),
    currency: price.unitPrice.currencyCode,
    countryPriceCount: price.unitPriceOverrides.length,
    billingCycle: toPeriod(price.billingCycle),
    trialPeriod: toPeriod(price.trialPeriod),
    quantityMinimum: price.quantity.minimum,
    quantityMaximum: price.quantity.maximum,
  };
}

function toPeriod(period: PaddlePeriod | null): PaddlePeriod | null {
  return period === null ? null : { interval: period.interval, frequency: period.frequency };
}

function namesOrganization(
  entity: Pick<Subscription, "customData">,
  organizationId: string,
): boolean {
  const customData = OrganizationPlanCustomDataSchema.safeParse(entity.customData);

  return customData.success && customData.data.organizationId === organizationId;
}

function toEarlierCheckoutState(status: PaddleTransactionStatus): EarlierCheckoutState {
  switch (status) {
    case "canceled":
      return "closed";
    case "paid":
    case "completed":
      return "paid";
    default:
      return "paying";
  }
}

async function closeUnpaidCheckout(
  client: Paddle,
  transactionId: string,
): Promise<EarlierCheckoutState> {
  try {
    await client.transactions.update(transactionId, { status: "canceled" });
    return "closed";
  } catch (err) {
    if (isPaymentUnderwayApiError(err)) {
      return "paying";
    }

    if (isSettledTransactionApiError(err)) {
      const transaction = await client.transactions.get(transactionId);
      return toEarlierCheckoutState(transaction.status);
    }

    throw err;
  }
}

function toSubscriptionSummary(subscription: Subscription): PaddleSubscriptionSummary {
  const period = subscription.currentBillingPeriod;
  const scheduledChange = subscription.scheduledChange;

  return {
    customerId: subscription.customerId,
    status: subscription.status,
    priceId: subscription.items[0]?.price.id ?? null,
    currentPeriodStart: period === null ? null : new Date(period.startsAt),
    currentPeriodEnd: period === null ? null : new Date(period.endsAt),
    scheduledChange:
      scheduledChange === null ? null : { effectiveAt: new Date(scheduledChange.effectiveAt) },
  };
}

function toTransactionSummary(transaction: Transaction): PaddleTransactionSummary {
  const grandTotal = transaction.details?.totals?.grandTotal ?? null;

  return {
    id: transaction.id,
    status: transaction.status,
    charged: grandTotal === null || Number(grandTotal) !== 0,
  };
}

function toCountryCode(value: string): CreateAddressRequestBody["countryCode"] {
  const codes: ReadonlyArray<CreateAddressRequestBody["countryCode"]> = COUNTRY_CODES;

  for (const code of codes) {
    if (code === value) {
      return code;
    }
  }

  throw new PaddleProviderError("failed", `unsupported country code: ${value}`);
}

const COUNTRY_CODES = billingCountryCodes satisfies ReadonlyArray<
  CreateAddressRequestBody["countryCode"]
>;

export const paddleProvider = new PaddleProvider(env.PADDLE_API_KEY, env.PADDLE_ENVIRONMENT);
