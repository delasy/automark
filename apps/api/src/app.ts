import { OpenAPIHono } from "@hono/zod-openapi";
import { time } from "@huglead/shared/constants";
import { bodyLimit } from "hono/body-limit";
import { except } from "hono/combine";
import { cors } from "hono/cors";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { httpRequest } from "./constants/http-request.constant.js";
import { magicLink } from "./constants/magic-link.constant.js";
import { oauthServer } from "./constants/oauth-server.constant.js";
import { env } from "./env.js";
import { auth } from "./lib/auth.js";
import { requireUser } from "./lib/context.js";
import { makeCorsOriginCheck } from "./lib/cors.js";
import { applyErrorHandler } from "./lib/error-handler.js";
import { factory, type AppEnv } from "./lib/factory.js";
import { once } from "./lib/once.js";
import { validationDefaultHook } from "./lib/validation-hook.js";
import { authLimiter, clientIp, ipLimiter, userLimiter } from "./middlewares/limiter.middleware.js";
import { separateMcpHost } from "./middlewares/mcp-host.middleware.js";
import { requireMcpToken } from "./middlewares/mcp-token.middleware.js";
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
  makeOrganizationBillingAddressUpdateHandler,
  makeOrganizationBillingGetHandler,
  makeOrganizationPlanCancelHandler,
  makeOrganizationPlanCheckoutHandler,
  makeOrganizationPlanGetHandler,
  makeOrganizationPlanPaymentMethodHandler,
  makeOrganizationPlanPendingCancelHandler,
  organizationBillingAddressUpdateRoute,
  organizationBillingGetRoute,
  organizationCompaniesSearchHandler,
  organizationCompaniesSearchRoute,
  organizationCompanyXAccountHandler,
  organizationCompanyXAccountRoute,
  organizationInvitesCreateHandler,
  organizationInvitesCreateRoute,
  organizationInvitesResendHandler,
  organizationInvitesResendRoute,
  organizationInvitesRevokeHandler,
  organizationInvitesRevokeRoute,
  organizationLeadPreviewGetHandler,
  organizationLeadPreviewGetRoute,
  organizationLeadPreviewStartHandler,
  organizationLeadPreviewStartRoute,
  organizationLeadsCountHandler,
  organizationLeadsCountRoute,
  organizationLeadsGetHandler,
  organizationLeadsGetRoute,
  organizationLeadsListHandler,
  organizationLeadsListRoute,
  organizationLeadsMarkSentHandler,
  organizationLeadsMarkSentRoute,
  organizationLeadsRejectHandler,
  organizationLeadsRejectRoute,
  organizationLeadsUndoRejectionHandler,
  organizationLeadsUndoRejectionRoute,
  organizationLeadsUndoSentHandler,
  organizationLeadsUndoSentRoute,
  organizationLogoConfirmHandler,
  organizationLogoConfirmRoute,
  organizationLogoDeleteHandler,
  organizationLogoDeleteRoute,
  organizationLogoPresignHandler,
  organizationLogoPresignRoute,
  organizationMembersListHandler,
  organizationMembersListRoute,
  organizationMembersRemoveHandler,
  organizationMembersRemoveRoute,
  organizationMembersUpdateHandler,
  organizationMembersUpdateRoute,
  organizationMessagePreviewHandler,
  organizationMessagePreviewRoute,
  organizationMessageStyleGetHandler,
  organizationMessageStyleGetRoute,
  organizationMessageStyleSaveHandler,
  organizationMessageStyleSaveRoute,
  organizationOnboardingStepHandler,
  organizationOnboardingStepRoute,
  organizationPlanCancelRoute,
  organizationPlanCheckoutRoute,
  organizationPlanGetRoute,
  organizationPlanPaymentMethodRoute,
  organizationPlanPendingCancelRoute,
  organizationProductAnalysisHandler,
  organizationProductAnalysisRoute,
  organizationProductCustomerHandler,
  organizationProductCustomerRoute,
  organizationProductGetHandler,
  organizationProductGetRoute,
  organizationProductKeywordSuggestionsHandler,
  organizationProductKeywordSuggestionsRoute,
  organizationProductKeywordsWithoutRoomHandler,
  organizationProductKeywordsWithoutRoomRoute,
  organizationProductManualHandler,
  organizationProductManualRoute,
  organizationProductProfileDraftHandler,
  organizationProductProfileDraftRoute,
  organizationProductSetupRetryHandler,
  organizationProductSetupRetryRoute,
  organizationProductTargetingDraftHandler,
  organizationProductTargetingDraftRoute,
  organizationProductUpdateHandler,
  organizationProductUpdateRoute,
  organizationsCreateHandler,
  organizationsCreateRoute,
  organizationsDeleteHandler,
  organizationsDeleteRoute,
  organizationsEnsureHandler,
  organizationsEnsureRoute,
  organizationsLastHandler,
  organizationsLastRoute,
  organizationsLeaveHandler,
  organizationsLeaveRoute,
  organizationsListHandler,
  organizationsListRoute,
  organizationsMarkSeenHandler,
  organizationsMarkSeenRoute,
  organizationsMembershipHandler,
  organizationsMembershipRoute,
  organizationsSlugAvailableHandler,
  organizationsSlugAvailableRoute,
  organizationsStartHandler,
  organizationsStartRoute,
  organizationsUpdateHandler,
  organizationsUpdateRoute,
  pingHandler,
  pingRoute,
  readyHandler,
  readyRoute,
} from "./routes/index.js";
import { registerInviteTokenE2eRoute } from "./routes/invite-token-e2e.route.js";
import { registerOrganizationAccessE2eRoute } from "./routes/organization-access-e2e.route.js";
import { registerOrganizationLeadsE2eRoute } from "./routes/organization-leads-e2e.route.js";
import { registerOrganizationProductE2eRoute } from "./routes/organization-product-e2e.route.js";
import { registerContextDevWebhookRoute } from "./routes/webhooks-context-dev.route.js";
import { registerPaddleWebhookRoute } from "./routes/webhooks-paddle.route.js";
import { accountService } from "./services/account.service.js";
import { avatarService } from "./services/avatar.service.js";
import {
  organizationBillingService,
  organizationPlanBillingService,
  organizationPlanService,
  paddleWebhookService,
} from "./services/index.js";

const CORS_PREFLIGHT_MAX_AGE_SECONDS = 7200;
const MACHINE_LIMIT_PER_TEN_SECONDS = 120;
const MCP_LIMIT_PER_MINUTE = 60;
const REGISTRATION_LIMIT_PER_MINUTE = 30;

const ANY_ORIGIN_PATHS = [
  ...oauthServer.MACHINE_PATHS,
  oauthServer.REGISTER_PATH,
  oauthServer.MCP_PATH,
];

const authHandler = factory.createMiddleware(async (c) => auth.handler(c.req.raw));

const loadMcp = once(async () => (await import("./mcp/handler.js")).answerMcpRequest);

const baseApp = new OpenAPIHono<AppEnv>({ defaultHook: validationDefaultHook });

baseApp.use("*", requestId());
baseApp.use("*", requestLog);
baseApp.use("*", secureHeaders());
baseApp.use("*", separateMcpHost);
baseApp.use(
  "*",
  except(
    ANY_ORIGIN_PATHS,
    cors({
      origin: makeCorsOriginCheck(env.CORS_ORIGIN),
      allowMethods: ["DELETE", "GET", "PATCH", "POST", "PUT", "OPTIONS"],
      exposeHeaders: [httpRequest.REQUEST_ID_HEADER],
      credentials: true,
      maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
    }),
  ),
);
baseApp.on(
  "ALL",
  ANY_ORIGIN_PATHS,
  cors({
    origin: "*",
    allowMethods: ["DELETE", "GET", "POST", "OPTIONS"],
    allowHeaders: [
      "Authorization",
      "Content-Type",
      "Mcp-Method",
      "Mcp-Name",
      "Mcp-Protocol-Version",
      "Mcp-Session-Id",
    ],
    exposeHeaders: [httpRequest.REQUEST_ID_HEADER, "WWW-Authenticate"],
    maxAge: CORS_PREFLIGHT_MAX_AGE_SECONDS,
  }),
);
baseApp.use("/api/*", bodyLimit({ maxSize: httpRequest.BODY_LIMIT_BYTES }));

baseApp.post(magicLink.SEND_PATH, (c) => c.notFound());
baseApp.on(
  ["GET", "POST"],
  [...oauthServer.MACHINE_PATHS],
  ipLimiter(time.TEN_SECONDS, MACHINE_LIMIT_PER_TEN_SECONDS),
  authHandler,
);
baseApp.post(
  oauthServer.REGISTER_PATH,
  ipLimiter(time.ONE_MINUTE, REGISTRATION_LIMIT_PER_MINUTE),
  authHandler,
);
baseApp.on(["GET", "POST"], "/api/auth/*", authLimiter(), authHandler);
baseApp.all(
  oauthServer.MCP_PATH,
  bodyLimit({ maxSize: httpRequest.BODY_LIMIT_BYTES }),
  requireMcpToken,
  userLimiter(time.ONE_MINUTE, MCP_LIMIT_PER_MINUTE),
  async (c) => {
    const answerMcpRequest = await loadMcp();
    return answerMcpRequest(c.req.raw, { ipAddress: clientIp(c), user: requireUser(c) });
  },
);
baseApp.openapi(pingRoute, pingHandler);
baseApp.use("/api/*", attachSession);

registerPaddleWebhookRoute(baseApp, { paddleWebhookService });
registerContextDevWebhookRoute(baseApp);
registerEmailUnsubscribeRoutes(baseApp);
registerInviteTokenE2eRoute(baseApp);
registerEmailE2eRoutes(baseApp);
registerAccountE2eRoutes(baseApp);
registerOrganizationAccessE2eRoute(baseApp);
registerOrganizationLeadsE2eRoute(baseApp);
registerOrganizationProductE2eRoute(baseApp);

const accountDeps = { accountService };
const avatarDeps = { avatarService };
const organizationBillingDeps = { organizationBillingService };
const organizationPlanDeps = { organizationPlanService, organizationPlanBillingService };

export const app = baseApp
  .openapi(healthRoute, healthHandler)
  .openapi(readyRoute, readyHandler)
  .openapi(loginMethodRoute, makeLoginMethodHandler(accountDeps))
  .openapi(accountPasswordSetRoute, makeAccountPasswordSetHandler(accountDeps))
  .openapi(accountGoogleDisconnectRoute, makeAccountGoogleDisconnectHandler(accountDeps))
  .openapi(avatarPresignRoute, makeAvatarPresignHandler(avatarDeps))
  .openapi(avatarConfirmRoute, makeAvatarConfirmHandler(avatarDeps))
  .openapi(avatarDeleteRoute, makeAvatarDeleteHandler(avatarDeps))
  .openapi(organizationsListRoute, organizationsListHandler)
  .openapi(organizationsLastRoute, organizationsLastHandler)
  .openapi(organizationsSlugAvailableRoute, organizationsSlugAvailableHandler)
  .openapi(organizationsMembershipRoute, organizationsMembershipHandler)
  .openapi(organizationsCreateRoute, organizationsCreateHandler)
  .openapi(organizationsEnsureRoute, organizationsEnsureHandler)
  .openapi(organizationsStartRoute, organizationsStartHandler)
  .openapi(organizationsUpdateRoute, organizationsUpdateHandler)
  .openapi(organizationsDeleteRoute, organizationsDeleteHandler)
  .openapi(organizationsLeaveRoute, organizationsLeaveHandler)
  .openapi(organizationLogoPresignRoute, organizationLogoPresignHandler)
  .openapi(organizationLogoConfirmRoute, organizationLogoConfirmHandler)
  .openapi(organizationLogoDeleteRoute, organizationLogoDeleteHandler)
  .openapi(organizationsMarkSeenRoute, organizationsMarkSeenHandler)
  .openapi(organizationMembersListRoute, organizationMembersListHandler)
  .openapi(organizationMembersUpdateRoute, organizationMembersUpdateHandler)
  .openapi(organizationMembersRemoveRoute, organizationMembersRemoveHandler)
  .openapi(organizationInvitesCreateRoute, organizationInvitesCreateHandler)
  .openapi(organizationInvitesResendRoute, organizationInvitesResendHandler)
  .openapi(organizationInvitesRevokeRoute, organizationInvitesRevokeHandler)
  .openapi(organizationBillingGetRoute, makeOrganizationBillingGetHandler(organizationBillingDeps))
  .openapi(
    organizationBillingAddressUpdateRoute,
    makeOrganizationBillingAddressUpdateHandler(organizationBillingDeps),
  )
  .openapi(organizationPlanGetRoute, makeOrganizationPlanGetHandler(organizationPlanDeps))
  .openapi(organizationPlanCheckoutRoute, makeOrganizationPlanCheckoutHandler(organizationPlanDeps))
  .openapi(organizationPlanCancelRoute, makeOrganizationPlanCancelHandler(organizationPlanDeps))
  .openapi(
    organizationPlanPendingCancelRoute,
    makeOrganizationPlanPendingCancelHandler(organizationPlanDeps),
  )
  .openapi(
    organizationPlanPaymentMethodRoute,
    makeOrganizationPlanPaymentMethodHandler(organizationPlanDeps),
  )
  .openapi(organizationOnboardingStepRoute, organizationOnboardingStepHandler)
  .openapi(organizationProductGetRoute, organizationProductGetHandler)
  .openapi(
    organizationProductKeywordsWithoutRoomRoute,
    organizationProductKeywordsWithoutRoomHandler,
  )
  .openapi(organizationProductUpdateRoute, organizationProductUpdateHandler)
  .openapi(organizationProductAnalysisRoute, organizationProductAnalysisHandler)
  .openapi(organizationProductCustomerRoute, organizationProductCustomerHandler)
  .openapi(organizationLeadPreviewGetRoute, organizationLeadPreviewGetHandler)
  .openapi(organizationLeadPreviewStartRoute, organizationLeadPreviewStartHandler)
  .openapi(organizationProductKeywordSuggestionsRoute, organizationProductKeywordSuggestionsHandler)
  .openapi(organizationProductManualRoute, organizationProductManualHandler)
  .openapi(organizationProductProfileDraftRoute, organizationProductProfileDraftHandler)
  .openapi(organizationProductTargetingDraftRoute, organizationProductTargetingDraftHandler)
  .openapi(organizationProductSetupRetryRoute, organizationProductSetupRetryHandler)
  .openapi(organizationCompaniesSearchRoute, organizationCompaniesSearchHandler)
  .openapi(organizationCompanyXAccountRoute, organizationCompanyXAccountHandler)
  .openapi(organizationLeadsListRoute, organizationLeadsListHandler)
  .openapi(organizationLeadsCountRoute, organizationLeadsCountHandler)
  .openapi(organizationLeadsGetRoute, organizationLeadsGetHandler)
  .openapi(organizationLeadsMarkSentRoute, organizationLeadsMarkSentHandler)
  .openapi(organizationLeadsRejectRoute, organizationLeadsRejectHandler)
  .openapi(organizationLeadsUndoRejectionRoute, organizationLeadsUndoRejectionHandler)
  .openapi(organizationLeadsUndoSentRoute, organizationLeadsUndoSentHandler)
  .openapi(organizationMessageStyleGetRoute, organizationMessageStyleGetHandler)
  .openapi(organizationMessageStyleSaveRoute, organizationMessageStyleSaveHandler)
  .openapi(organizationMessagePreviewRoute, organizationMessagePreviewHandler)
  .openapi(invitesPreviewRoute, invitesPreviewHandler)
  .openapi(invitesAcceptRoute, invitesAcceptHandler);

app.get(httpRequest.ROBOTS_PATH, (c) => c.text("User-agent: *\nDisallow: /\n"));

applyErrorHandler(app);

export type AppType = typeof app;
