import type { OrganizationMember as OrganizationMemberRow, OrganizationRole } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { collectChunked } from "../d1-columns.js";

export type OrganizationMember = OrganizationMemberRow;

type OrganizationMemberWithUserRow = Prisma.OrganizationMemberGetPayload<{
  include: { user: { select: { id: true; name: true; email: true; image: true } } };
}>;

export type OrganizationMemberWithUser = OrganizationMemberWithUserRow;

export interface OrganizationMemberDelegate {
  count(args: { where: { organizationId: string } }): Promise<number>;
  create(args: {
    data: Prisma.OrganizationMemberCreateInput | Prisma.OrganizationMemberUncheckedCreateInput;
  }): Promise<OrganizationMemberRow>;
  delete(args: {
    where: { organizationId_userId: { organizationId: string; userId: string } };
  }): Promise<OrganizationMemberRow>;
  deleteMany(args: { where: { organizationId: string } }): Promise<{ count: number }>;
  findMany<T extends Prisma.OrganizationMemberFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.OrganizationMemberFindManyArgs>,
  ): Promise<Array<Prisma.OrganizationMemberGetPayload<T>>>;
  findUnique(args: {
    where: { organizationId_userId: { organizationId: string; userId: string } };
  }): Promise<OrganizationMemberRow | null>;
  update(args: {
    where: { organizationId_userId: { organizationId: string; userId: string } };
    data: Prisma.OrganizationMemberUncheckedUpdateInput;
  }): Promise<OrganizationMemberRow>;
}

export interface OrganizationMemberRepositoryParams {
  $executeRaw(query: Prisma.Sql): Promise<number>;
  organizationMember: OrganizationMemberDelegate;
}

export class OrganizationMemberRepository {
  public constructor(private readonly prisma: OrganizationMemberRepositoryParams) {}

  public async create(
    data: Prisma.OrganizationMemberUncheckedCreateInput,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<OrganizationMember> {
    return tx.organizationMember.create({ data });
  }

  public async createWithinLimit(
    data: Prisma.OrganizationMemberUncheckedCreateInput & { id: string },
    limit: number | null,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<OrganizationMember | null> {
    const capacityPredicate =
      limit === null
        ? Prisma.sql`1 = 1`
        : Prisma.sql`(
            SELECT count(*) FROM "organization_member" WHERE "organizationId" = ${data.organizationId}
          ) < ${limit}`;

    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "organization_member" ("id", "organizationId", "userId", "role", "createdAt")
      SELECT ${data.id}, ${data.organizationId}, ${data.userId}, ${data.role}, CURRENT_TIMESTAMP
      WHERE ${capacityPredicate}
      ON CONFLICT ("organizationId", "userId") DO NOTHING
    `);

    const row = await tx.organizationMember.findUnique({
      where: {
        organizationId_userId: { organizationId: data.organizationId, userId: data.userId },
      },
    });

    return row;
  }

  public async countForOrganization(
    organizationId: string,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.organizationMember.count({ where: { organizationId } });
  }

  public async findByOrganizationAndUser(
    organizationId: string,
    userId: string,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<OrganizationMember | null> {
    const row = await tx.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    return row;
  }

  public async findOwnerByPaddleCustomerId(
    organizationId: string,
    paddleCustomerId: string,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<OrganizationMember | null> {
    const [owner] = await tx.organizationMember.findMany({
      where: { organizationId, role: "owner", user: { paddleCustomerId } },
      take: 1,
    });

    return owner ?? null;
  }

  public async findTrialEligibleOrganizationIds(
    organizationIds: string[],
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<Set<string>> {
    const rows = await collectChunked(organizationIds, async (chunk) =>
      tx.organizationMember.findMany({
        where: { organizationId: { in: chunk }, role: "owner", user: { trialUsedAt: null } },
        select: { organizationId: true },
      }),
    );

    return new Set(rows.map((row) => row.organizationId));
  }

  public async findOwnerWithUser(
    organizationId: string,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<OrganizationMemberWithUser | null> {
    const [owner] = await tx.organizationMember.findMany({
      where: { organizationId, role: "owner" },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
      take: 1,
    });

    return owner ?? null;
  }

  public async listForOrganization(
    organizationId: string,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<OrganizationMemberWithUser[]> {
    const rows = await tx.organizationMember.findMany({
      where: { organizationId },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
    });

    return rows;
  }

  public async updateRole(
    organizationId: string,
    userId: string,
    role: OrganizationRole,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<OrganizationMember> {
    return tx.organizationMember.update({
      where: { organizationId_userId: { organizationId, userId } },
      data: { role },
    });
  }

  public async deleteByOrganizationAndUser(
    organizationId: string,
    userId: string,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organizationMember.delete({
      where: { organizationId_userId: { organizationId, userId } },
    });
  }

  public async deleteByOrganization(
    organizationId: string,
    tx: OrganizationMemberRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.organizationMember.deleteMany({ where: { organizationId } });
  }
}
