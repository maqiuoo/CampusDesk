CREATE TABLE "Attachment" (
  id TEXT PRIMARY KEY,
  "orgId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  data BYTEA NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 3145728),
  FOREIGN KEY ("orgId", "memberId") REFERENCES "Member"("orgId", id) ON DELETE CASCADE
);
CREATE INDEX attachment_owner ON "Attachment" ("orgId", "memberId");
ALTER TABLE "Attachment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "Attachment" USING ("orgId" = current_setting('app.org_id', true));
GRANT SELECT, INSERT ON "Attachment" TO campus_app;
