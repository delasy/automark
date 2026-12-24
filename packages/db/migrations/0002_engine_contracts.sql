-- CreateTable
CREATE TABLE "lead_event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lead_event_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "lead" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "lead_event_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "lead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "personKey" TEXT NOT NULL,
    "personId" TEXT,
    "topSignalId" TEXT,
    "topScore" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "statusChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "messages" JSONB NOT NULL,
    "channel" TEXT,
    "channelReason" TEXT,
    "sentChannel" TEXT,
    "sentText" TEXT,
    "rejectionReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "lead_personId_fkey" FOREIGN KEY ("personId") REFERENCES "person" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "lead_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "lead_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "lead_topSignalId_fkey" FOREIGN KEY ("topSignalId") REFERENCES "signal" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "message_template" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "instructions" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "message_template_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "message_template_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "person" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileUrl" TEXT NOT NULL,
    "name" TEXT,
    "role" TEXT,
    "company" TEXT,
    "location" TEXT,
    "email" TEXT,
    "enrichedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "product_query" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "queryId" TEXT NOT NULL,
    "gradedCount" INTEGER NOT NULL DEFAULT 0,
    "leadCount" INTEGER NOT NULL DEFAULT 0,
    "lastLeadAt" DATETIME,
    "subscribedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "droppedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "product_query_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_query_queryId_fkey" FOREIGN KEY ("queryId") REFERENCES "signal_query" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "product_query_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "offer" TEXT NOT NULL DEFAULT '',
    "icp" TEXT NOT NULL DEFAULT '',
    "competitors" JSONB NOT NULL,
    "painPoints" JSONB NOT NULL,
    "exclusions" JSONB NOT NULL,
    "voice" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'building',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "product_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "provider_health" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "suspendedUntil" DATETIME,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "provider_usage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "costMicros" INTEGER NOT NULL,
    "queryId" TEXT,
    "productId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "provider_usage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "provider_usage_queryId_fkey" FOREIGN KEY ("queryId") REFERENCES "signal_query" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "query_signal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "queryId" TEXT NOT NULL,
    "signalId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "query_signal_queryId_fkey" FOREIGN KEY ("queryId") REFERENCES "signal_query" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "query_signal_signalId_fkey" FOREIGN KEY ("signalId") REFERENCES "signal" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "removed_person" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "profileHash" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "signal_grade" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "signalId" TEXT NOT NULL,
    "queryId" TEXT,
    "leadId" TEXT,
    "intent" INTEGER,
    "fit" INTEGER,
    "score" INTEGER,
    "kind" TEXT,
    "whyNow" TEXT,
    "filterReason" TEXT,
    "queuedAt" DATETIME,
    "gradedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "signal_grade_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "lead" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "signal_grade_productId_fkey" FOREIGN KEY ("productId") REFERENCES "product" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "signal_grade_queryId_fkey" FOREIGN KEY ("queryId") REFERENCES "signal_query" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "signal_grade_signalId_fkey" FOREIGN KEY ("signalId") REFERENCES "signal" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "signal_grade_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "team" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "signal_query" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fingerprint" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "spec" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "intervalMinutes" INTEGER NOT NULL,
    "nextRunAt" DATETIME NOT NULL,
    "cursor" TEXT,
    "externalMonitorId" TEXT,
    "lastRunAt" DATETIME,
    "lastLeadAt" DATETIME,
    "runCount" INTEGER NOT NULL DEFAULT 0,
    "runsSinceLead" INTEGER NOT NULL DEFAULT 0,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "signalCount" INTEGER NOT NULL DEFAULT 0,
    "leadCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "signal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "authorName" TEXT,
    "authorHandle" TEXT,
    "authorProfileUrl" TEXT,
    "authorHeadline" TEXT,
    "companyName" TEXT,
    "companyDomain" TEXT,
    "text" TEXT NOT NULL,
    "parentUrl" TEXT,
    "postedAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "lead_event_leadId_createdAt_idx" ON "lead_event"("leadId", "createdAt");

-- CreateIndex
CREATE INDEX "lead_event_teamId_createdAt_idx" ON "lead_event"("teamId", "createdAt");

-- CreateIndex
CREATE INDEX "lead_teamId_status_topScore_idx" ON "lead"("teamId", "status", "topScore");

-- CreateIndex
CREATE INDEX "lead_personId_idx" ON "lead"("personId");

-- CreateIndex
CREATE INDEX "lead_personKey_idx" ON "lead"("personKey");

-- CreateIndex
CREATE INDEX "lead_topSignalId_idx" ON "lead"("topSignalId");

-- CreateIndex
CREATE UNIQUE INDEX "lead_productId_personKey_key" ON "lead"("productId", "personKey");

-- CreateIndex
CREATE INDEX "message_template_teamId_idx" ON "message_template"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "message_template_productId_channel_key" ON "message_template"("productId", "channel");

-- CreateIndex
CREATE UNIQUE INDEX "person_profileUrl_key" ON "person"("profileUrl");

-- CreateIndex
CREATE INDEX "product_query_queryId_idx" ON "product_query"("queryId");

-- CreateIndex
CREATE INDEX "product_query_teamId_idx" ON "product_query"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "product_query_productId_queryId_key" ON "product_query"("productId", "queryId");

-- CreateIndex
CREATE INDEX "product_teamId_idx" ON "product"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "provider_health_provider_key" ON "provider_health"("provider");

-- CreateIndex
CREATE INDEX "provider_usage_createdAt_idx" ON "provider_usage"("createdAt");

-- CreateIndex
CREATE INDEX "provider_usage_productId_createdAt_idx" ON "provider_usage"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "provider_usage_queryId_createdAt_idx" ON "provider_usage"("queryId", "createdAt");

-- CreateIndex
CREATE INDEX "query_signal_signalId_idx" ON "query_signal"("signalId");

-- CreateIndex
CREATE UNIQUE INDEX "query_signal_queryId_signalId_key" ON "query_signal"("queryId", "signalId");

-- CreateIndex
CREATE UNIQUE INDEX "removed_person_profileHash_key" ON "removed_person"("profileHash");

-- CreateIndex
CREATE INDEX "signal_grade_queryId_queuedAt_idx" ON "signal_grade"("queryId", "queuedAt");

-- CreateIndex
CREATE INDEX "signal_grade_signalId_idx" ON "signal_grade"("signalId");

-- CreateIndex
CREATE INDEX "signal_grade_leadId_idx" ON "signal_grade"("leadId");

-- CreateIndex
CREATE INDEX "signal_grade_teamId_idx" ON "signal_grade"("teamId");

-- CreateIndex
CREATE INDEX "signal_grade_gradedAt_idx" ON "signal_grade"("gradedAt");

-- CreateIndex
CREATE UNIQUE INDEX "signal_grade_productId_signalId_key" ON "signal_grade"("productId", "signalId");

-- CreateIndex
CREATE UNIQUE INDEX "signal_query_fingerprint_key" ON "signal_query"("fingerprint");

-- CreateIndex
CREATE INDEX "signal_query_status_nextRunAt_idx" ON "signal_query"("status", "nextRunAt");

-- CreateIndex
CREATE INDEX "signal_authorProfileUrl_idx" ON "signal"("authorProfileUrl");

-- CreateIndex
CREATE INDEX "signal_createdAt_idx" ON "signal"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "signal_source_externalId_key" ON "signal"("source", "externalId");
