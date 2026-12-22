import type { Prisma } from "@prisma/client";
import { AccountRepository } from "./account.repository.js";
import { BillingAddressRepository } from "./billing-address.repository.js";
import { PaddleAddressRepository } from "./paddle-address.repository.js";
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
    paddleAddress: new PaddleAddressRepository(client),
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
export { PaddleAddressRepository, type PaddleAddress } from "./paddle-address.repository.js";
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
