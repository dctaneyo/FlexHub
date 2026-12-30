ALTER TABLE "notes" ADD COLUMN "people" jsonb;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "depth" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "position" bigint;