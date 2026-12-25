import { paddleProvider } from "../lib/payments/paddle-provider.js";
import { emailService } from "./email.service.js";
import { PaddleAccountService } from "./paddle-account.service.js";
import { PaddleWebhookService } from "./paddle-webhook.service.js";
import { ProductService } from "./product.service.js";
import { storageService } from "./storage.service.js";
import { TeamBillingService } from "./team-billing.service.js";
import { TeamLogoService } from "./team-logo.service.js";
import { TeamPlanBillingService } from "./team-plan-billing.service.js";
import { teamPlanService } from "./team-plan.service.js";
import { TeamRosterService } from "./team-roster.service.js";
import { TeamSubscriptionSyncService } from "./team-subscription-sync.service.js";
import { TeamService } from "./team.service.js";

export const productService = new ProductService();
export const teamBillingService = new TeamBillingService();
export const teamLogoService = new TeamLogoService(storageService);
export const teamService = new TeamService({ paddle: paddleProvider, teamLogo: teamLogoService });
const paddleAccountService = new PaddleAccountService(paddleProvider);

const teamSubscriptionSyncService = new TeamSubscriptionSyncService({
  paddle: paddleProvider,
});

export const teamPlanBillingService = new TeamPlanBillingService({
  paddle: paddleProvider,
  paddleAccount: paddleAccountService,
  cancelTeamSubscription: (input) => teamSubscriptionSyncService.applyCancellation(input),
});

export const paddleWebhookService = new PaddleWebhookService({
  verifyWebhook: (rawBody, secret, signature) =>
    paddleProvider.verifyAndParseWebhook(rawBody, secret, signature),
  applyTeamSubscription: (input) => teamSubscriptionSyncService.apply(input),
  cancelTeamSubscription: (input) => teamSubscriptionSyncService.applyCancellation(input),
});

export const teamRosterService = new TeamRosterService({
  sendInviteEmail: (params) => emailService.sendTeamInvite(params),
});

export { teamPlanService };
