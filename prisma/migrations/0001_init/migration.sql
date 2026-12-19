-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rate" (
    "id" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "startMonth" INTEGER NOT NULL DEFAULT 4,
    "threshold" INTEGER NOT NULL DEFAULT 500000,
    "early" INTEGER NOT NULL DEFAULT 15,
    "grace" INTEGER NOT NULL DEFAULT 15,
    "block" BOOLEAN NOT NULL DEFAULT true,
    "closed" TEXT[],
    "reportTemplate" TEXT NOT NULL DEFAULT '進捗・課題・次の予定',
    "positions" TEXT[],
    "resume" BOOLEAN NOT NULL DEFAULT false,
    "aiLimit" INTEGER NOT NULL DEFAULT 30,
    "demo" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("orgId")
);

-- CreateTable
CREATE TABLE "Member" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "from" TIMESTAMPTZ NOT NULL,
    "until" TIMESTAMPTZ,

    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Invite" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "digest" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "role" TEXT NOT NULL,
    "position" TEXT,
    "used" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Form" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "route" TEXT[],
    "extra" TEXT,
    "fields" JSONB NOT NULL DEFAULT '[]',
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Form_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Budget" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Entry" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "budgetId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "Entry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Application" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "values" JSONB NOT NULL,
    "fields" JSONB NOT NULL,
    "budgetId" TEXT,
    "bookingId" TEXT,
    "status" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "step" INTEGER NOT NULL DEFAULT 0,
    "external" BOOLEAN NOT NULL DEFAULT false,
    "file" TEXT,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Resource" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "training" BOOLEAN NOT NULL,
    "approval" BOOLEAN NOT NULL,
    "minutes" INTEGER NOT NULL,
    "memberId" TEXT NOT NULL,

    CONSTRAINT "Resource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Qualification" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resourceId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "until" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Qualification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "start" TIMESTAMPTZ NOT NULL,
    "end" TIMESTAMPTZ NOT NULL,
    "actualStart" TIMESTAMPTZ,
    "actualEnd" TIMESTAMPTZ,
    "status" TEXT NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Meeting" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "start" TIMESTAMPTZ NOT NULL,
    "presenters" TEXT[],
    "absent" TEXT[],

    CONSTRAINT "Meeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Report" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "week" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "draft" BOOLEAN NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "Report_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Due" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "name" TEXT NOT NULL,
    "base" TEXT NOT NULL,
    "offset" INTEGER NOT NULL,
    "unit" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "reminded" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "Due_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notice" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT NOT NULL,
    "seen" BOOLEAN NOT NULL DEFAULT false,
    "mailed" BOOLEAN NOT NULL DEFAULT false,
    "key" TEXT,

    CONSTRAINT "Notice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Audit" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "before" TEXT NOT NULL,
    "after" TEXT NOT NULL,

    CONSTRAINT "Audit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Replay" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "response" JSONB NOT NULL,

    CONSTRAINT "Replay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiRun" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "memberId" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "tokens" INTEGER NOT NULL,
    "ms" INTEGER NOT NULL,
    "ok" BOOLEAN NOT NULL,

    CONSTRAINT "AiRun_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Session_token_key" ON "Session"("token");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "Member_orgId_id_key" ON "Member"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Member_orgId_userId_key" ON "Member"("orgId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Assignment_orgId_id_key" ON "Assignment"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Invite_digest_key" ON "Invite"("digest");

-- CreateIndex
CREATE UNIQUE INDEX "Invite_orgId_id_key" ON "Invite"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Form_orgId_id_key" ON "Form"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Budget_orgId_id_key" ON "Budget"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Entry_orgId_id_key" ON "Entry"("orgId", "id");

-- CreateIndex
CREATE INDEX "Application_orgId_status_createdAt_idx" ON "Application"("orgId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Application_orgId_id_key" ON "Application"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Event_orgId_id_key" ON "Event"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Resource_orgId_id_key" ON "Resource"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Qualification_orgId_id_key" ON "Qualification"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Qualification_orgId_resourceId_memberId_key" ON "Qualification"("orgId", "resourceId", "memberId");

-- CreateIndex
CREATE INDEX "Booking_orgId_resourceId_start_idx" ON "Booking"("orgId", "resourceId", "start");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_orgId_id_key" ON "Booking"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Meeting_orgId_id_key" ON "Meeting"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Report_orgId_id_key" ON "Report"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Report_orgId_memberId_week_key" ON "Report"("orgId", "memberId", "week");

-- CreateIndex
CREATE UNIQUE INDEX "Due_orgId_id_key" ON "Due"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Notice_orgId_id_key" ON "Notice"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Notice_orgId_key_key" ON "Notice"("orgId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Audit_orgId_id_key" ON "Audit"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Replay_orgId_id_key" ON "Replay"("orgId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Replay_orgId_memberId_key_key" ON "Replay"("orgId", "memberId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "AiRun_orgId_id_key" ON "AiRun"("orgId", "id");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='campus_app') THEN
    CREATE ROLE campus_app LOGIN NOBYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO campus_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "User","Account","Session","Verification","Rate" TO campus_app;
ALTER TABLE "Member" ADD FOREIGN KEY ("userId") REFERENCES "User"(id);
ALTER TABLE "Booking" ADD CONSTRAINT valid_slot CHECK ("end" > "start"),
 ADD COLUMN during tstzrange GENERATED ALWAYS AS (tstzrange("start","end",'[)')) STORED,
 ADD CONSTRAINT no_overlap EXCLUDE USING gist ("orgId" WITH =, "resourceId" WITH =, tstzrange("start","end",'[)') WITH &&)
 WHERE (status IN ('pending','confirmed','checked_in'));
CREATE INDEX resource_search ON "Resource" USING gin(name gin_trgm_ops);
CREATE INDEX member_search ON "Member" USING gin(name gin_trgm_ops);
ALTER TABLE "Organization" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Organization" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Organization" TO campus_app;
ALTER TABLE "Member" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Member" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Member" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Member" TO campus_app;
ALTER TABLE "Assignment" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Assignment" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Assignment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Assignment" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Assignment" TO campus_app;
ALTER TABLE "Invite" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Invite" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Invite" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Invite" TO campus_app;
ALTER TABLE "Form" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Form" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Form" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Form" TO campus_app;
ALTER TABLE "Budget" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Budget" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Budget" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Budget" TO campus_app;
ALTER TABLE "Entry" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Entry" ADD FOREIGN KEY ("orgId","requestId") REFERENCES "Application"("orgId",id);
ALTER TABLE "Entry" ADD FOREIGN KEY ("orgId","budgetId") REFERENCES "Budget"("orgId",id);
ALTER TABLE "Entry" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Entry" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT ON "Entry" TO campus_app;
ALTER TABLE "Application" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Application" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Application" ADD FOREIGN KEY ("orgId","formId") REFERENCES "Form"("orgId",id);
ALTER TABLE "Application" ADD FOREIGN KEY ("orgId","budgetId") REFERENCES "Budget"("orgId",id);
ALTER TABLE "Application" ADD FOREIGN KEY ("orgId","bookingId") REFERENCES "Booking"("orgId",id);
ALTER TABLE "Application" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Application" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Application" TO campus_app;
ALTER TABLE "Event" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Event" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Event" ADD FOREIGN KEY ("orgId","requestId") REFERENCES "Application"("orgId",id);
ALTER TABLE "Event" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Event" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT ON "Event" TO campus_app;
ALTER TABLE "Resource" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Resource" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Resource" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Resource" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Resource" TO campus_app;
ALTER TABLE "Qualification" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Qualification" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Qualification" ADD FOREIGN KEY ("orgId","resourceId") REFERENCES "Resource"("orgId",id);
ALTER TABLE "Qualification" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Qualification" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Qualification" TO campus_app;
ALTER TABLE "Booking" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Booking" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Booking" ADD FOREIGN KEY ("orgId","resourceId") REFERENCES "Resource"("orgId",id);
ALTER TABLE "Booking" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Booking" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Booking" TO campus_app;
ALTER TABLE "Meeting" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Meeting" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Meeting" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Meeting" TO campus_app;
ALTER TABLE "Report" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Report" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Report" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Report" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Report" TO campus_app;
ALTER TABLE "Due" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Due" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Due" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Due" TO campus_app;
ALTER TABLE "Notice" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Notice" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Notice" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Notice" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE ON "Notice" TO campus_app;
ALTER TABLE "Audit" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Audit" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Audit" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Audit" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT ON "Audit" TO campus_app;
ALTER TABLE "Replay" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "Replay" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "Replay" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Replay" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT ON "Replay" TO campus_app;
ALTER TABLE "AiRun" ADD FOREIGN KEY ("orgId") REFERENCES "Organization"("orgId");
ALTER TABLE "AiRun" ADD FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id);
ALTER TABLE "AiRun" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "AiRun" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT ON "AiRun" TO campus_app;
CREATE POLICY directory ON "Member" FOR SELECT USING ("userId"=current_setting('app.user_id',true));
