CREATE TYPE "public"."job_status" AS ENUM('queued', 'fetching', 'scripting', 'tts', 'rendering', 'done', 'failed');--> statement-breakpoint
CREATE TABLE "jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"arxiv_id" text NOT NULL,
	"status" "job_status" DEFAULT 'queued' NOT NULL,
	"current_stage" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "papers" (
	"arxiv_id" text PRIMARY KEY NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"authors" jsonb NOT NULL,
	"abstract" text NOT NULL,
	"primary_category" text,
	"license" text,
	"published_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"arxiv_id" text NOT NULL,
	"video_key" text NOT NULL,
	"thumbnail_key" text NOT NULL,
	"duration_seconds" real NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reels" ADD CONSTRAINT "reels_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reels" ADD CONSTRAINT "reels_arxiv_id_papers_arxiv_id_fk" FOREIGN KEY ("arxiv_id") REFERENCES "public"."papers"("arxiv_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "jobs_arxiv_id_idx" ON "jobs" USING btree ("arxiv_id");--> statement-breakpoint
CREATE INDEX "jobs_created_at_idx" ON "jobs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "reels_arxiv_id_idx" ON "reels" USING btree ("arxiv_id");--> statement-breakpoint
CREATE INDEX "reels_created_at_idx" ON "reels" USING btree ("created_at");