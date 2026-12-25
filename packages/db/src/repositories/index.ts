import type { Prisma } from "@prisma/client";
import { AccountRepository } from "./account.repository.js";
import { BillingAddressRepository } from "./billing-address.repository.js";
import { CompanyRepository } from "./company.repository.js";
import { EngineAccessRepository } from "./engine-access.repository.js";
import { LeadEventRepository } from "./lead-event.repository.js";
import { LeadReportRepository } from "./lead-report.repository.js";
import { LeadRepository } from "./lead.repository.js";
import { MessageTemplateRepository } from "./message-template.repository.js";
import { OauthClientRepository } from "./oauth-client.repository.js";
import { OauthConsentRepository } from "./oauth-consent.repository.js";
import { OrganizationInviteRepository } from "./organization-invite.repository.js";
import { OrganizationMemberRepository } from "./organization-member.repository.js";
import { OrganizationSubscriptionRepository } from "./organization-subscription.repository.js";
import { OrganizationRepository } from "./organization.repository.js";
import { PaddleAddressRepository } from "./paddle-address.repository.js";
import { PersonRepository } from "./person.repository.js";
import { ProductQueryRepository } from "./product-query.repository.js";
import { ProductRepository } from "./product.repository.js";
import { ProviderHealthRepository } from "./provider-health.repository.js";
import { ProviderUsageRepository } from "./provider-usage.repository.js";
import { RemovedPersonRepository } from "./removed-person.repository.js";
import { SignalGradeRepository } from "./signal-grade.repository.js";
import { SignalQueryRepository } from "./signal-query.repository.js";
import { SignalRepository } from "./signal.repository.js";
import { SystemRepository } from "./system.repository.js";
import { UserRepository } from "./user.repository.js";

export function createRepositories(client: Prisma.TransactionClient) {
  return {
    account: new AccountRepository(client),
    billingAddress: new BillingAddressRepository(client),
    company: new CompanyRepository(client),
    engineAccess: new EngineAccessRepository(client),
    lead: new LeadRepository(client),
    leadEvent: new LeadEventRepository(client),
    leadReport: new LeadReportRepository(client),
    messageTemplate: new MessageTemplateRepository(client),
    oauthClient: new OauthClientRepository(client),
    oauthConsent: new OauthConsentRepository(client),
    paddleAddress: new PaddleAddressRepository(client),
    person: new PersonRepository(client),
    product: new ProductRepository(client),
    productQuery: new ProductQueryRepository(client),
    providerHealth: new ProviderHealthRepository(client),
    providerUsage: new ProviderUsageRepository(client),
    removedPerson: new RemovedPersonRepository(client),
    signal: new SignalRepository(client),
    signalGrade: new SignalGradeRepository(client),
    signalQuery: new SignalQueryRepository(client),
    system: new SystemRepository(client),
    organization: new OrganizationRepository(client),
    organizationInvite: new OrganizationInviteRepository(client),
    organizationMember: new OrganizationMemberRepository(client),
    organizationSubscription: new OrganizationSubscriptionRepository(client),
    user: new UserRepository(client),
  };
}

export { AccountRepository } from "./account.repository.js";
export { BillingAddressRepository, type BillingAddress } from "./billing-address.repository.js";
export {
  CompanyRepository,
  type CompanyFacts,
  type CompanyIdentity,
  type CompanyKeys,
} from "./company.repository.js";
export { EngineAccessRepository, type ProductAccess } from "./engine-access.repository.js";
export { LeadEventRepository } from "./lead-event.repository.js";
export {
  LeadReportRepository,
  type LeadOutcomeCounts,
  type SentMessage,
} from "./lead-report.repository.js";
export {
  LeadRepository,
  type HiddenLead,
  type Lead,
  type LeadListInput,
  type LeadText,
  type LeadUpdate,
  type LeadUpsert,
  type LeadWindow,
  type LeadWithContext,
  type UnsentLead,
} from "./lead.repository.js";
export {
  MessageTemplateRepository,
  type MessageTemplateCreate,
} from "./message-template.repository.js";
export { OauthClientRepository } from "./oauth-client.repository.js";
export { OauthConsentRepository } from "./oauth-consent.repository.js";
export {
  OrganizationInviteRepository,
  type OrganizationInvitePreview,
  type OrganizationInviteSendFields,
  type OrganizationInviteWithInviter,
  type OrganizationInviteWithInviterAndOrganization,
} from "./organization-invite.repository.js";
export {
  OrganizationMemberRepository,
  type OrganizationMemberWithUser,
} from "./organization-member.repository.js";
export {
  OrganizationSubscriptionRepository,
  type OrganizationSubscription,
  type OrganizationSubscriptionCreate,
  type OrganizationSubscriptionUpdate,
} from "./organization-subscription.repository.js";
export {
  OrganizationRepository,
  type OrganizationAccessProjection,
  type OrganizationCapAccessProjection,
  type OrganizationCreate,
  type OrganizationMembershipAccess,
  type OrganizationsWithViewerAccess,
  type OrganizationUpdate,
  type OrganizationWithViewerAccess,
  type OrganizationWithViewerRole,
  type PreviewUseInput,
  type UnfinishedDeletion,
} from "./organization.repository.js";
export { PaddleAddressRepository, type PaddleAddress } from "./paddle-address.repository.js";
export { PersonRepository, type PersonData } from "./person.repository.js";
export {
  ProductQueryRepository,
  type BuyerSearch,
  type DeadSearchLimits,
  type ProductQueryWithQuery,
} from "./product-query.repository.js";
export {
  isOnboarding,
  isSetUp,
  ProductRepository,
  type Product,
  type ProductCreate,
  type ProductUpdate,
} from "./product.repository.js";
export { ProviderHealthRepository } from "./provider-health.repository.js";
export {
  ProviderUsageRepository,
  type CostReservation,
  type UnpaidRunCost,
  type UnpaidRunKind,
} from "./provider-usage.repository.js";
export { RemovedPersonRepository } from "./removed-person.repository.js";
export {
  SignalGradeRepository,
  type GradeCounts,
  type PendingGrade,
  type ScoredGradeWithSignal,
  type SignalGradeResult,
  type SignalGradeWithSignal,
} from "./signal-grade.repository.js";
export {
  SignalQueryRepository,
  type SignalQuery,
  type SignalQueryCreate,
} from "./signal-query.repository.js";
export {
  SignalRepository,
  type HandleAuthor,
  type SignalAuthor,
  type SignalCreate,
} from "./signal.repository.js";
export { SystemRepository } from "./system.repository.js";
export { UserRepository } from "./user.repository.js";
