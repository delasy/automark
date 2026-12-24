import type { Prisma } from "@prisma/client";
import { AccountRepository } from "./account.repository.js";
import { BillingAddressRepository } from "./billing-address.repository.js";
import { LeadEventRepository } from "./lead-event.repository.js";
import { LeadReportRepository } from "./lead-report.repository.js";
import { LeadRepository } from "./lead.repository.js";
import { MessageTemplateRepository } from "./message-template.repository.js";
import { OauthClientRepository } from "./oauth-client.repository.js";
import { OauthConsentRepository } from "./oauth-consent.repository.js";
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
import { TeamInviteRepository } from "./team-invite.repository.js";
import { TeamMemberRepository } from "./team-member.repository.js";
import { TeamSubscriptionRepository } from "./team-subscription.repository.js";
import { TeamRepository } from "./team.repository.js";
import { UserRepository } from "./user.repository.js";

export function createRepositories(client: Prisma.TransactionClient) {
  return {
    account: new AccountRepository(client),
    billingAddress: new BillingAddressRepository(client),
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
    team: new TeamRepository(client),
    teamInvite: new TeamInviteRepository(client),
    teamMember: new TeamMemberRepository(client),
    teamSubscription: new TeamSubscriptionRepository(client),
    user: new UserRepository(client),
  };
}

export { AccountRepository } from "./account.repository.js";
export { BillingAddressRepository, type BillingAddress } from "./billing-address.repository.js";
export { LeadEventRepository } from "./lead-event.repository.js";
export {
  LeadReportRepository,
  type LeadOutcomeCounts,
  type SentMessage,
} from "./lead-report.repository.js";
export {
  LeadRepository,
  type Lead,
  type LeadListInput,
  type LeadUpdate,
  type LeadUpsert,
  type LeadWindow,
  type LeadWithContext,
} from "./lead.repository.js";
export {
  MessageTemplateRepository,
  type MessageTemplateCreate,
} from "./message-template.repository.js";
export { OauthClientRepository } from "./oauth-client.repository.js";
export { OauthConsentRepository } from "./oauth-consent.repository.js";
export { PaddleAddressRepository, type PaddleAddress } from "./paddle-address.repository.js";
export { PersonRepository, type PersonData } from "./person.repository.js";
export {
  ProductQueryRepository,
  type BuyerSearch,
  type DeadSearchLimits,
  type ProductQueryWithQuery,
} from "./product-query.repository.js";
export {
  ProductRepository,
  type Product,
  type ProductCreate,
  type ProductUpdate,
} from "./product.repository.js";
export { ProviderHealthRepository } from "./provider-health.repository.js";
export { ProviderUsageRepository } from "./provider-usage.repository.js";
export { RemovedPersonRepository } from "./removed-person.repository.js";
export {
  SignalGradeRepository,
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
export {
  TeamInviteRepository,
  type TeamInvitePreview,
  type TeamInviteSendFields,
  type TeamInviteWithInviter,
  type TeamInviteWithInviterAndTeam,
} from "./team-invite.repository.js";
export { TeamMemberRepository, type TeamMemberWithUser } from "./team-member.repository.js";
export {
  TeamSubscriptionRepository,
  type TeamSubscription,
  type TeamSubscriptionCreate,
  type TeamSubscriptionUpdate,
} from "./team-subscription.repository.js";
export {
  TeamRepository,
  type TeamAccessProjection,
  type TeamCapAccessProjection,
  type TeamCreate,
  type TeamMembershipAccess,
  type TeamsWithViewerAccess,
  type TeamUpdate,
  type TeamWithViewerAccess,
  type TeamWithViewerRole,
} from "./team.repository.js";
export { UserRepository } from "./user.repository.js";
