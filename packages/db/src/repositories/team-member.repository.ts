import type { TeamMember as TeamMemberRow, TeamRole } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { collectChunked } from "../d1-columns.js";

export type TeamMember = TeamMemberRow;

type TeamMemberWithUserRow = Prisma.TeamMemberGetPayload<{
  include: { user: { select: { id: true; name: true; email: true; image: true } } };
}>;

export type TeamMemberWithUser = TeamMemberWithUserRow;

export interface TeamMemberDelegate {
  count(args: { where: { teamId: string } }): Promise<number>;
  create(args: {
    data: Prisma.TeamMemberCreateInput | Prisma.TeamMemberUncheckedCreateInput;
  }): Promise<TeamMemberRow>;
  delete(args: {
    where: { teamId_userId: { teamId: string; userId: string } };
  }): Promise<TeamMemberRow>;
  deleteMany(args: { where: { teamId: string } }): Promise<{ count: number }>;
  findMany<T extends Prisma.TeamMemberFindManyArgs>(
    args?: Prisma.SelectSubset<T, Prisma.TeamMemberFindManyArgs>,
  ): Promise<Array<Prisma.TeamMemberGetPayload<T>>>;
  findUnique(args: {
    where: { teamId_userId: { teamId: string; userId: string } };
  }): Promise<TeamMemberRow | null>;
  update(args: {
    where: { teamId_userId: { teamId: string; userId: string } };
    data: Prisma.TeamMemberUncheckedUpdateInput;
  }): Promise<TeamMemberRow>;
}

export interface TeamMemberRepositoryParams {
  $executeRaw(query: Prisma.Sql): Promise<number>;
  teamMember: TeamMemberDelegate;
}

export class TeamMemberRepository {
  public constructor(private readonly prisma: TeamMemberRepositoryParams) {}

  public async create(
    data: Prisma.TeamMemberUncheckedCreateInput,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<TeamMember> {
    return tx.teamMember.create({ data });
  }

  public async createWithinLimit(
    data: Prisma.TeamMemberUncheckedCreateInput & { id: string },
    limit: number | null,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<TeamMember | null> {
    const capacityPredicate =
      limit === null
        ? Prisma.sql`1 = 1`
        : Prisma.sql`(SELECT count(*) FROM "team_member" WHERE "teamId" = ${data.teamId}) < ${limit}`;

    await tx.$executeRaw(Prisma.sql`
      INSERT INTO "team_member" ("id", "teamId", "userId", "role", "createdAt")
      SELECT ${data.id}, ${data.teamId}, ${data.userId}, ${data.role}, CURRENT_TIMESTAMP
      WHERE ${capacityPredicate}
      ON CONFLICT ("teamId", "userId") DO NOTHING
    `);

    const row = await tx.teamMember.findUnique({
      where: { teamId_userId: { teamId: data.teamId, userId: data.userId } },
    });

    return row;
  }

  public async countForTeam(
    teamId: string,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<number> {
    return tx.teamMember.count({ where: { teamId } });
  }

  public async findByTeamAndUser(
    teamId: string,
    userId: string,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<TeamMember | null> {
    const row = await tx.teamMember.findUnique({ where: { teamId_userId: { teamId, userId } } });
    return row;
  }

  public async findOwnerByPaddleCustomerId(
    teamId: string,
    paddleCustomerId: string,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<TeamMember | null> {
    const [owner] = await tx.teamMember.findMany({
      where: { teamId, role: "owner", user: { paddleCustomerId } },
      take: 1,
    });

    return owner ?? null;
  }

  public async findTrialEligibleTeamIds(
    teamIds: string[],
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<Set<string>> {
    const rows = await collectChunked(teamIds, async (chunk) =>
      tx.teamMember.findMany({
        where: { teamId: { in: chunk }, role: "owner", user: { trialUsedAt: null } },
        select: { teamId: true },
      }),
    );

    return new Set(rows.map((row) => row.teamId));
  }

  public async findOwnerWithUser(
    teamId: string,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<TeamMemberWithUser | null> {
    const [owner] = await tx.teamMember.findMany({
      where: { teamId, role: "owner" },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
      take: 1,
    });

    return owner ?? null;
  }

  public async listForTeam(
    teamId: string,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<TeamMemberWithUser[]> {
    const rows = await tx.teamMember.findMany({
      where: { teamId },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { id: true, name: true, email: true, image: true } } },
    });

    return rows;
  }

  public async updateRole(
    teamId: string,
    userId: string,
    role: TeamRole,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<TeamMember> {
    return tx.teamMember.update({
      where: { teamId_userId: { teamId, userId } },
      data: { role },
    });
  }

  public async deleteByTeamAndUser(
    teamId: string,
    userId: string,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.teamMember.delete({ where: { teamId_userId: { teamId, userId } } });
  }

  public async deleteByTeam(
    teamId: string,
    tx: TeamMemberRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.teamMember.deleteMany({ where: { teamId } });
  }
}
