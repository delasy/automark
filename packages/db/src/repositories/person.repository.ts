import type { Person, Prisma } from "@prisma/client";

export type PersonData = Pick<
  Person,
  "company" | "email" | "enrichedAt" | "location" | "name" | "role"
>;

export interface PersonDelegate {
  deleteMany(args: { where: { profileUrl: string } }): Promise<{ count: number }>;
  findUnique(args: { where: { profileUrl: string } }): Promise<Person | null>;
  upsert(args: {
    where: { profileUrl: string };
    create: Prisma.PersonCreateManyInput;
    update: Prisma.PersonUncheckedUpdateManyInput;
  }): Promise<Person>;
}

export interface PersonRepositoryParams {
  person: PersonDelegate;
}

export class PersonRepository {
  public constructor(private readonly prisma: PersonRepositoryParams) {}

  public async findByProfileUrl(
    profileUrl: string,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<Person | null> {
    return tx.person.findUnique({ where: { profileUrl } });
  }

  public async upsert(
    profileUrl: string,
    data: PersonData,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<Person> {
    return tx.person.upsert({
      where: { profileUrl },
      create: { ...data, profileUrl },
      update: data,
    });
  }

  public async createIfMissing(
    profileUrl: string,
    data: PersonData,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<Person> {
    return tx.person.upsert({
      where: { profileUrl },
      create: { ...data, profileUrl },
      // With an empty update Prisma reads and then inserts, instead of one atomic statement.
      update: { profileUrl },
    });
  }

  public async deleteByProfileUrl(
    profileUrl: string,
    tx: PersonRepositoryParams = this.prisma,
  ): Promise<void> {
    await tx.person.deleteMany({ where: { profileUrl } });
  }
}
