import * as z from "zod";
import { project } from "../constants/project.constant.js";
import { SlugAvailableQuerySchema, teamSlugSchema } from "./team.validator.js";
import { visibleTextListSchema, visibleTextSchema } from "./visible-text.validator.js";

const nameSchema = visibleTextSchema(project.name.MAX_LENGTH);
const websiteSchema = z.string().trim().min(1).max(project.website.MAX_LENGTH);
const descriptionSchema = visibleTextSchema(project.description.MAX_LENGTH);

export const CreateProjectBodySchema = z.object({
  teamId: z.uuid(),
  name: nameSchema,
  slug: teamSlugSchema.optional(),
  website: websiteSchema.optional(),
  description: descriptionSchema.optional(),
});

export type CreateProjectBody = z.infer<typeof CreateProjectBodySchema>;

export const UpdateProjectBodySchema = z
  .object({
    name: nameSchema.optional(),
    slug: teamSlugSchema.optional(),
    website: websiteSchema.nullable().optional(),
    description: descriptionSchema.nullable().optional(),
    offer: visibleTextSchema(project.offer.MAX_LENGTH).optional(),
    idealCustomer: visibleTextSchema(project.idealCustomer.MAX_LENGTH).optional(),
    voice: visibleTextSchema(project.voice.MAX_LENGTH).optional(),
    painPoints: visibleTextListSchema(project.painPoints).optional(),
    exclusions: visibleTextListSchema(project.exclusions).optional(),
    industry: visibleTextSchema(project.industry.MAX_LENGTH).nullable().optional(),
    keyFeatures: visibleTextListSchema(project.keyFeatures).optional(),
    socialProof: visibleTextListSchema(project.socialProof).optional(),
  })
  .refine((changes) => Object.values(changes).some((value) => value !== undefined), {
    error: "Provide at least one field to update",
  });

export type UpdateProjectBody = z.infer<typeof UpdateProjectBodySchema>;

export const ProjectSlugAvailableQuerySchema = SlugAvailableQuerySchema.pick({
  slug: true,
}).extend({ excludeProjectId: z.uuid().optional() });

export type ProjectSlugAvailableQuery = z.infer<typeof ProjectSlugAvailableQuerySchema>;
