ALTER TABLE "forms" ADD COLUMN "draft" jsonb;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "archived_at" timestamp;