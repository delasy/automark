import { OpenAPIHono } from "@hono/zod-openapi";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { httpRequest } from "./constants/http-request.constant.js";
import { magicLink } from "./constants/magic-link.constant.js";
import { env } from "./env.js";
import { auth } from "./lib/auth.js";
import { makeCorsOriginCheck } from "./lib/cors.js";
import { applyErrorHandler } from "./lib/error-handler.js";
import type { AppEnv } from "./lib/factory.js";
import { getPlanPricesOrE2eFixture } from "./lib/payments/paddle-price-catalog.js";
import { validationDefaultHook } from "./lib/validation-hook.js";
import { authLimiter } from "./middlewares/limiter.middleware.js";
import { requestLog } from "./middlewares/request-log.middleware.js";
import { attachSession } from "./middlewares/session.middleware.js";
import { registerAccountE2eRoutes } from "./routes/account-e2e.route.js";
import { registerEmailE2eRoutes } from "./routes/email-e2e.route.js";
import { registerEmailUnsubscribeRoutes } from "./routes/email-unsubscribe.route.js";
import {
  accountGoogleDisconnectRoute,
  accountPasswordSetRoute,
  avatarConfirmRoute,
  avatarDeleteRoute,
  avatarPresignRoute,
  healthHandler,
  healthRoute,
  invitesAcceptHandler,
  invitesAcceptRoute,
  invitesPreviewHandler,
  invitesPreviewRoute,
  loginMethodRoute,
  makeAccountGoogleDisconnectHandler,
  makeAccountPasswordSetHandler,
  makeAvatarConfirmHandler,
  makeAvatarDeleteHandler,
  makeAvatarPresignHandler,
  makeLoginMethodHandler,
  makeTeamBillingAddressUpdateHandler,
  makeTeamBillingGetHandler,
  makeTeamPlanCancelHandler,
  makeTeamPlanChangeHandler,
  makeTeamPlanCheckoutHandler,
  makeTeamPlanGetHandler,
  makeTeamPlanIntervalChangeHandler,
  makeTeamPlanOnboardingSelectHandler,
  makeTeamPlanPaymentMethodHandler,
  makeTeamPlanPendingCancelHandler,
  pingHandler,
  pingRoute,
  plansListHandler,
  plansListRoute,
  readyHandler,
  readyRoute,
  teamBillingAddressUpdateRoute,
  teamBillingGetRoute,
  teamInvitesCreateHandler,
  teamInvitesCreateRoute,
  teamInvitesResendHandler,
  teamInvitesResendRoute,
  teamInvitesRevokeHandler,
  teamInvitesRevokeRoute,
  teamMembersListHandler,
  teamMembersListRoute,
  teamMembersRemoveHandler,
  teamMembersRemoveRoute,
  teamMembersUpdateHandler,
  teamMembersUpdateRoute,
  teamPlanCancelRoute,
  teamPlanChangeRoute,
  teamPlanCheckoutRoute,
  teamPlanGetRoute,
  teamPlanIntervalChangeRoute,
  teamPlanOnboardingSelectRoute,
  teamPlanPaymentMethodRoute,
  teamPlanPendingCancelRoute,
  teamsCreateHandler,
  teamsCreateRoute,
  teamsDeleteHandler,
  teamsDeleteRoute,
  teamsLastHandler,
  teamsLastRoute,
  teamsLeaveHandler,
  teamsLeaveRoute,
  teamsListHandler,
  teamsListRoute,
  teamsMarkSeenHandler,
  teamsMarkSeenRoute,
  teamsMembershipHandler,
  teamsMembershipRoute,
  teamsSlugAvailableHandler,
  teamsSlugAvailableRoute,
  teamsUpdateHandler,
  teamsUpdateRoute,
} from "./routes/index.js";
import { registerInviteTokenE2eRoute } from "./routes/invite-token-e2e.route.js";
import {
  onboardingTeamSuggestionHandler,
  onboardingTeamSuggestionRoute,
} from "./routes/onboarding-team-suggestion.route.js";
import { registerTeamAccessE2eRoute } from "./routes/team-access-e2e.route.js";
import { registerContextDevWebhookRoute } from "./routes/webhooks-context-dev.route.js";
import { registerPaddleWebhookRoute } from "./routes/webhooks-paddle.route.js";
import { accountService } from "./services/account.service.js";
import { avatarService } from "./services/avatar.service.js";
import {
  paddleWebhookService,
  teamBillingService,
  teamPlanBillingService,
  teamPlanService,
} from "./services/index.js";

const CORS_PREFLIGHT_MAX_AGE_SECONDS = 7200;

const baseApp = new OpenAPIHono<AppEnv>({ defaultHook: validationDefaultHook });

baseApp.use("*", requestId());
baseApp.use("*", requestLog);
baseApp.use("*", secureHeaders());
baseApp.use(
  "*",
  cors({
    origin: makeCorsOriginCheck(env.CORS_ORIGIN),
    allowMethods: ["DELETE", "GET", "PATCH", "POST", "PUT", "OPTIONS"],
    exposeHeaders: [httpRequest.REQUEST_ID_HEADER],
    credentials: true,
    maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
  }),
);
baseApp.use("/api/*", bodyLimit({ maxSize: httpRequest.BODY_LIMIT_BYTES }));

baseApp.post(magicLink.SEND_PATH, (c) => c.notFound());
baseApp.on(["GET", "POST"], "/api/auth/*", authLimiter(), (c) => auth.handler(c.req.raw));
baseApp.openapi(pingRoute, pingHandler);
baseApp.use("/api/*", attachSession);

registerPaddleWebhookRoute(baseApp, { paddleWebhookService });
registerContextDevWebhookRoute(baseApp);
registerEmailUnsubscribeRoutes(baseApp);
registerInviteTokenE2eRoute(baseApp);
registerEmailE2eRoutes(baseApp);
registerAccountE2eRoutes(baseApp);
registerTeamAccessE2eRoute(baseApp);

const accountDeps = { accountService };
const avatarDeps = { avatarService };
const teamBillingDeps = { teamBillingService };
const teamPlanDeps = {
  teamPlanService,
  teamPlanBillingService,
  getPlanPrices: getPlanPricesOrE2eFixture,
};

export const app = baseApp
  .openapi(healthRoute, healthHandler)
  .openapi(readyRoute, readyHandler)
  .openapi(loginMethodRoute, makeLoginMethodHandler(accountDeps))
  .openapi(accountPasswordSetRoute, makeAccountPasswordSetHandler(accountDeps))
  .openapi(accountGoogleDisconnectRoute, makeAccountGoogleDisconnectHandler(accountDeps))
  .openapi(avatarPresignRoute, makeAvatarPresignHandler(avatarDeps))
  .openapi(avatarConfirmRoute, makeAvatarConfirmHandler(avatarDeps))
  .openapi(avatarDeleteRoute, makeAvatarDeleteHandler(avatarDeps))
  .openapi(teamsListRoute, teamsListHandler)
  .openapi(teamsLastRoute, teamsLastHandler)
  .openapi(teamsSlugAvailableRoute, teamsSlugAvailableHandler)
  .openapi(teamsMembershipRoute, teamsMembershipHandler)
  .openapi(teamsCreateRoute, teamsCreateHandler)
  .openapi(teamsUpdateRoute, teamsUpdateHandler)
  .openapi(teamsDeleteRoute, teamsDeleteHandler)
  .openapi(teamsLeaveRoute, teamsLeaveHandler)
  .openapi(teamsMarkSeenRoute, teamsMarkSeenHandler)
  .openapi(teamMembersListRoute, teamMembersListHandler)
  .openapi(teamMembersUpdateRoute, teamMembersUpdateHandler)
  .openapi(teamMembersRemoveRoute, teamMembersRemoveHandler)
  .openapi(teamInvitesCreateRoute, teamInvitesCreateHandler)
  .openapi(teamInvitesResendRoute, teamInvitesResendHandler)
  .openapi(teamInvitesRevokeRoute, teamInvitesRevokeHandler)
  .openapi(teamBillingGetRoute, makeTeamBillingGetHandler(teamBillingDeps))
  .openapi(teamBillingAddressUpdateRoute, makeTeamBillingAddressUpdateHandler(teamBillingDeps))
  .openapi(teamPlanGetRoute, makeTeamPlanGetHandler(teamPlanDeps))
  .openapi(teamPlanCheckoutRoute, makeTeamPlanCheckoutHandler(teamPlanDeps))
  .openapi(teamPlanOnboardingSelectRoute, makeTeamPlanOnboardingSelectHandler(teamPlanDeps))
  .openapi(teamPlanChangeRoute, makeTeamPlanChangeHandler(teamPlanDeps))
  .openapi(teamPlanIntervalChangeRoute, makeTeamPlanIntervalChangeHandler(teamPlanDeps))
  .openapi(teamPlanCancelRoute, makeTeamPlanCancelHandler(teamPlanDeps))
  .openapi(teamPlanPendingCancelRoute, makeTeamPlanPendingCancelHandler(teamPlanDeps))
  .openapi(teamPlanPaymentMethodRoute, makeTeamPlanPaymentMethodHandler(teamPlanDeps))
  .openapi(invitesPreviewRoute, invitesPreviewHandler)
  .openapi(invitesAcceptRoute, invitesAcceptHandler)
  .openapi(plansListRoute, plansListHandler)
  .openapi(onboardingTeamSuggestionRoute, onboardingTeamSuggestionHandler);

app.get("/robots.txt", (c) => c.text("User-agent: *\nDisallow: /\n"));

applyErrorHandler(app);

export type AppType = typeof app;
