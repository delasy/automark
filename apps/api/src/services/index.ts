import { paddleProvider } from "../lib/payments/paddle-provider.js";
import { CompanySearchService } from "./company-search.service.js";
import { DeletedOrganizationService } from "./deleted-organization.service.js";
import { emailService } from "./email.service.js";
import { KeywordIdeasService } from "./keyword-ideas.service.js";
import { LeadPreviewService } from "./lead-preview.service.js";
import { LeadService } from "./lead.service.js";
import { MessageStyleService } from "./message-style.service.js";
import { OrganizationBillingService } from "./organization-billing.service.js";
import { OrganizationLogoService } from "./organization-logo.service.js";
import { OrganizationPlanBillingService } from "./organization-plan-billing.service.js";
import { organizationPlanService } from "./organization-plan.service.js";
import { OrganizationRosterService } from "./organization-roster.service.js";
import { OrganizationSubscriptionSyncService } from "./organization-subscription-sync.service.js";
import { OrganizationService } from "./organization.service.js";
import { PaddleAccountService } from "./paddle-account.service.js";
import { PaddleWebhookService } from "./paddle-webhook.service.js";
import { PreviewService } from "./preview.service.js";
import { ProductDraftService } from "./product-draft.service.js";
import { ProductService } from "./product.service.js";
import { storageService } from "./storage.service.js";

export const companySearchService = new CompanySearchService({
  lookUpXAccount: async (company, productId) =>
    (await import("../engine/profile/competitors.js")).lookUpXAccount(company, productId),
  searchCompanies: async (query, productId) =>
    (await import("../engine/profile/company-search.js")).searchCompanies(query, productId),
});
export const keywordIdeasService = new KeywordIdeasService({
  writeKeywordIdeas: async (product) =>
    (await import("../engine/profile/write-customer.js")).writeKeywordIdeas(product),
});
export const productDraftService = new ProductDraftService({
  draftProfile: async (product) =>
    (await import("../engine/profile/draft-profile.js")).draftProfile(product),
  draftTargets: async (product) =>
    (await import("../engine/profile/write-customer.js")).draftTargets(product),
});
export const leadPreviewService = new LeadPreviewService();
export const leadService = new LeadService();
export const messageStyleService = new MessageStyleService();
export const previewService = new PreviewService();
export const organizationBillingService = new OrganizationBillingService();
export const organizationLogoService = new OrganizationLogoService(storageService);
export const deletedOrganizationService = new DeletedOrganizationService({
  organizationLogo: organizationLogoService,
  paddle: paddleProvider,
});
export const organizationService = new OrganizationService({
  finishDeletion: (organizationId) => deletedOrganizationService.finish(organizationId),
});
export const productService = new ProductService({
  nameOrganizationAfter: (organizationId, companyName) =>
    organizationService.nameAfterCompany(organizationId, companyName),
});
const paddleAccountService = new PaddleAccountService(paddleProvider);

const organizationSubscriptionSyncService = new OrganizationSubscriptionSyncService({
  paddle: paddleProvider,
  resumePaidWork: async (organizationId) =>
    (await import("../engine/preview/resume-paid-work.js")).resumePaidWork(organizationId),
});

export const organizationPlanBillingService = new OrganizationPlanBillingService({
  paddle: paddleProvider,
  paddleAccount: paddleAccountService,
  cancelOrganizationSubscription: (input) =>
    organizationSubscriptionSyncService.applyCancellation(input),
});

export const paddleWebhookService = new PaddleWebhookService({
  verifyWebhook: (rawBody, secret, signature) =>
    paddleProvider.verifyAndParseWebhook(rawBody, secret, signature),
  applyOrganizationSubscription: (input) => organizationSubscriptionSyncService.apply(input),
  cancelOrganizationSubscription: (input) =>
    organizationSubscriptionSyncService.applyCancellation(input),
});

export const organizationRosterService = new OrganizationRosterService({
  sendInviteEmail: (params) => emailService.sendOrganizationInvite(params),
});

export { organizationPlanService };
