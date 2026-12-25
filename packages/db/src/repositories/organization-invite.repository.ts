import type { OrganizationInvite as OrganizationInviteRow, Prisma } from "@prisma/client";

export type OrganizationInvite = OrganizationInviteRow;

type OrganizationInviteWithInviterRow = Prisma.OrganizationInviteGetPayload<{
  include: { invitedBy: { select: { id: true; name: true } } };
}>;
export type OrganizationInviteWithInviter = OrganizationInviteWithInviterRow;

type OrganizationInviteWithInviterAndOrganizationRow = Prisma.OrganizationInviteGetPayload<{
  include: {
    invitedBy: { select: { id: true; name: true } };
    organization: { select: { name: true } };
  };
}>;
export type OrganizationInviteWithInviterAndOrganization =
  OrganizationInviteWithInviterAndOrganizationRow;

type OrganizationInvitePreviewRow = Prisma.OrganizationInviteGetPayload<{
  include: {
    invitedBy: { select: { name: true } };
    organization: { select: { name: true } };
  };
}>;
export type OrganizationInvitePreview = OrganizationInvitePreviewRow;

export type OrganizationInviteSendFields = Pick<
  Prisma.OrganizationInviteUncheckedUpdateManyInput,
  "role" | "expiresAt" | "lastSentAt"
>;

export interface OrganizationInviteDelegate {
  count(args: { where: Prisma.OrganizationInviteWhereInput }): Promise<number>;
  create(args: {
    data: Prisma.OrganizationInviteCreateInput | Prisma.OrganizationInviteUncheckedCreateInput;
  }): Promise<OrganizationInviteRow>;
  delete(args: { where: { id: string } }): Promise<OrganizationInviteRow>;
  deleteMany(args: { where: Prisma.OrganizationInviteWhereInput }): Promise<{ count: number }>;
  findFirst<T extends Prisma.OrganizationInviteFindFirstArgs>(
    args: Prisma.SelectSubset<T, Prisma.OrganizationInviteFindFirstArgs>,
  ): Promise<Prisma.OrganizationInviteGetPayload<T> | null>;
  findMany<T extends Prisma.OrganizationInviteFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.OrganizationInviteFindManyArgs>,
  ): Promise<Array<Prisma.OrganizationInviteGetPayload<T>>>;
  update(args: {
    where: { id: string };
    data: Prisma.OrganizationInviteUpdateInput | Prisma.OrganizationInviteUncheckedUpdateInput;
  }): Promise<OrganizationInviteRow>;
  updateMany(args: {
    where: Prisma.OrganizationInviteWhereInput;
    data: Prisma.OrganizationInviteUncheckedUpdateManyInput;
  }): Promise<{ count: number }>;
}

export interface OrganizationInviteRepositoryParams {
  organizationInvite: OrganizationInviteDelegate;
}

export class OrganizationInviteRepository {
  public constructor(private readonly prisma: OrganizationInviteRepositoryParams) {}

  public async create(
    data: Prisma.OrganizationInviteUncheckedCreateInput,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<OrganizationInvite> {
    return tx.organizationInvite.create({ data });
  }

  public async findById(
    id: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<OrganizationInvite | null> {
    const row = await tx.organizationInvite.findFirst({ where: { id } });
    return row;
  }

  public async findByIdWithInviterAndOrganization(
    id: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<OrganizationInviteWithInviterAndOrganization | null> {
    const row = await tx.organizationInvite.findFirst({
      where: { id },
      include: {
        invitedBy: { select: { id: true, name: true } },
        organization: { select: { name: true } },
      },
    });

    return row;
  }

  public async findPendingByOrganizationAndEmail(
    organizationId: string,
    email: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<OrganizationInvite | null> {
    const row = await tx.organizationInvite.findFirst({
      where: { organizationId, email, acceptedAt: null },
    });
    return row;
  }

  public async countUnexpiredPendingForOrganization(
    organizationId: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.organizationInvite.count({
      where: { organizationId, acceptedAt: null, expiresAt: { gt: new Date() } },
    });
  }

  public async countOtherUnexpiredPendingForOrganization(
    organizationId: string,
    exceptEmail: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.organizationInvite.count({
      where: {
        organizationId,
        email: { not: exceptEmail },
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  public async hasUnexpiredPendingForEmail(
    email: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const row = await tx.organizationInvite.findFirst({
      where: { email, acceptedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });

    return row !== null;
  }

  public async findByToken(
    token: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<OrganizationInvitePreview | null> {
    const row = await tx.organizationInvite.findFirst({
      where: { token },
      include: {
        invitedBy: { select: { name: true } },
        organization: { select: { name: true } },
      },
    });

    return row;
  }

  public async listPendingForOrganization(
    organizationId: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<OrganizationInviteWithInviter[]> {
    const rows = await tx.organizationInvite.findMany({
      where: { organizationId, acceptedAt: null },
      orderBy: { createdAt: "desc" },
      include: { invitedBy: { select: { id: true, name: true } } },
    });

    return rows;
  }

  public async update(
    id: string,
    data: Prisma.OrganizationInviteUncheckedUpdateInput,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<OrganizationInvite> {
    return tx.organizationInvite.update({ where: { id }, data });
  }

  public async claimResend(
    id: string,
    organizationId: string,
    cutoff: Date,
    data: Prisma.OrganizationInviteUncheckedUpdateManyInput,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<boolean> {
    const { count } = await tx.organizationInvite.updateMany({
      where: { id, organizationId, acceptedAt: null, lastSentAt: { lte: cutoff } },
      data,
    });

    return count === 1;
  }

  public async deleteById(
    id: string,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organizationInvite.delete({ where: { id } });
  }

  public async deleteUnsent(
    id: string,
    sentAt: Date,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organizationInvite.deleteMany({ where: { id, acceptedAt: null, lastSentAt: sentAt } });
  }

  public async restoreUnsent(
    id: string,
    sentAt: Date,
    overwritten: OrganizationInviteSendFields,
    tx: OrganizationInviteRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organizationInvite.updateMany({
      where: { id, acceptedAt: null, lastSentAt: sentAt },
      data: overwritten,
    });
  }
}
