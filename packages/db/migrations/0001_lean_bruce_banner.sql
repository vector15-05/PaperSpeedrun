ALTER TABLE "jobs" ADD COLUMN "submitter_hash" text;--> statement-breakpoint
CREATE INDEX "jobs_submitter_created_idx" ON "jobs" USING btree ("submitter_hash","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_one_active_per_paper" ON "jobs" USING btree ("arxiv_id") WHERE "jobs"."status" not in ('done', 'failed');