import type { LeadPreviewDto, PreviewLeadDto } from "@huglead/shared/dtos";

export function previewLeadFixture(lead: Partial<PreviewLeadDto> = {}): PreviewLeadDto {
  return {
    company: "Orbit Studio",
    foundAt: "2026-06-01T08:00:00.000Z",
    id: "5b0f2c1e-2f0f-4a7b-8f55-0c3f1f1a7d10",
    industry: "Design Services",
    location: "Lisbon, Portugal",
    lacksContact: false,
    lacksMessage: false,
    name: "Robin Orbit",
    rejectionCode: null,
    role: "Studio owner",
    score: 82,
    signal: { kind: "complaining", source: "reddit" },
    signalCount: 1,
    status: "new",
    whyNow: "Waits weeks for clients to pay",
    ...lead,
  };
}

export function leadPreviewFixture(preview: Partial<LeadPreviewDto> = {}): LeadPreviewDto {
  return {
    leads: [],
    posts: { found: 0, read: 0 },
    retryAt: null,
    searches: { done: 0, planning: false, sources: ["linkedin", "reddit", "x"], total: 9 },
    status: "searching",
    ...preview,
  };
}
