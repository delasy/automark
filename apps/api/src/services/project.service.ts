import { type Product, type ProductUpdate, repositories } from "@huglead/db";
import { errors, httpStatus } from "@huglead/shared/constants";
import type { CreateProjectBody, UpdateProjectBody } from "@huglead/shared/validators";
import { HTTPException } from "hono/http-exception";
import { findOrCreateProduct } from "../engine/profile/find-or-create-product.js";
import { publicWebsite } from "../engine/profile/public-website.js";
import {
  findByWebsite,
  isNamedAfterHost,
  teamWebsite,
  type TeamWebsite,
} from "../engine/profile/website.js";
import { type SlugAvailability, slugAvailability } from "../lib/slug-availability.js";

type ProjectConflict =
  "PROJECT_BUILDING" | "PROJECT_LIMIT_REACHED" | "PROJECT_SLUG_TAKEN" | "PROJECT_WEBSITE_TAKEN";

const UPDATE_TRIES = 10;

const CREATE_CONFLICTS = {
  found: errors.PROJECT_WEBSITE_TAKEN,
  limit_reached: errors.PROJECT_LIMIT_REACHED,
  slug_taken: errors.PROJECT_SLUG_TAKEN,
} as const;

const WEBSITE_REFUSALS = {
  not_found: errors.WEBSITE_NOT_FOUND,
  not_public: errors.WEBSITE_NOT_PUBLIC,
} as const;

function conflict(message: ProjectConflict): HTTPException {
  return new HTTPException(httpStatus.CONFLICT, { message });
}

async function requireWebsite(
  teamId: string,
  website: string,
  hasDescription: boolean,
): Promise<TeamWebsite> {
  const checked = await publicWebsite(website, hasDescription);

  if (!checked.ok) {
    throw new HTTPException(httpStatus.BAD_REQUEST, { message: WEBSITE_REFUSALS[checked.refusal] });
  }

  return teamWebsite(teamId, checked.url);
}

export class ProjectService {
  public async checkSlugAvailability(slug: string, exceptId?: string): Promise<SlugAvailability> {
    return slugAvailability(slug, (candidate) =>
      repositories.product.isSlugTaken(candidate, exceptId),
    );
  }

  public async listByTeamIds(teamIds: readonly string[]): Promise<Product[]> {
    return repositories.product.listByTeamIds(teamIds);
  }

  public async create({
    description,
    name,
    slug,
    teamId,
    website,
  }: CreateProjectBody): Promise<Product> {
    const site =
      website === undefined
        ? null
        : await requireWebsite(teamId, website, description !== undefined);
    const { outcome, product } = await findOrCreateProduct({
      description,
      name,
      site,
      slug,
      status: "needs_description",
      teamId,
    });

    if (outcome !== "created") {
      throw conflict(CREATE_CONFLICTS[outcome]);
    }

    return product;
  }

  public async update(project: Product, changes: UpdateProjectBody): Promise<Product> {
    let current = project;

    for (let attempt = 0; attempt < UPDATE_TRIES; attempt += 1) {
      const updated = await this.updateIfUnchanged(current, changes);

      if (updated !== null) {
        return updated;
      }

      const stored = await repositories.product.findById(project.id);

      if (stored === null) {
        throw new HTTPException(httpStatus.NOT_FOUND, { message: errors.NOT_FOUND });
      }

      current = stored;
    }

    throw new Error(`Project ${project.id} kept changing`);
  }

  public async delete(projectId: string): Promise<void> {
    await repositories.product.delete(projectId);
  }

  private async updateIfUnchanged(
    project: Product,
    changes: UpdateProjectBody,
  ): Promise<Product | null> {
    if (project.status === "building") {
      throw conflict(errors.PROJECT_BUILDING);
    }

    await this.requireFreeSlug(project, changes.slug);
    const data: ProductUpdate = {
      ...(await this.websiteAndName(project, changes)),
      slug: changes.slug,
      description: changes.description,
      offer: changes.offer,
      icp: changes.idealCustomer,
      voice: changes.voice,
      painPoints: changes.painPoints,
      exclusions: changes.exclusions,
      industry: changes.industry,
      keyFeatures: changes.keyFeatures,
      socialProof: changes.socialProof,
    };

    try {
      return await repositories.product.updateIfUnchanged(project, data);
    } catch (err) {
      await this.requireFreeSlug(project, changes.slug);
      throw err;
    }
  }

  private async requireFreeSlug(project: Product, slug: string | undefined): Promise<void> {
    if (slug === undefined || slug === project.slug) {
      return;
    }

    const { available } = await this.checkSlugAvailability(slug, project.id);

    if (!available) {
      throw conflict(errors.PROJECT_SLUG_TAKEN);
    }
  }

  private async websiteAndName(
    project: Product,
    { description = project.description, name, website }: UpdateProjectBody,
  ): Promise<Pick<ProductUpdate, "name" | "url">> {
    if (website === undefined || website === null) {
      return { name, url: website };
    }

    const { id: projectId, teamId } = project;
    const site = await requireWebsite(teamId, website, description !== null);
    const projects = await repositories.product.listByTeamId(teamId);

    if (
      findByWebsite(
        projects.filter(({ id }) => id !== projectId),
        site,
      ) !== undefined
    ) {
      throw conflict(errors.PROJECT_WEBSITE_TAKEN);
    }

    return { name: name ?? (isNamedAfterHost(project) ? site.name : undefined), url: site.url };
  }
}

export const projectService = new ProjectService();
