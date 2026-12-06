ALTER TABLE "day_tms" ADD COLUMN "training" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "day_tms" ADD COLUMN "partner_id" uuid;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "sfs" boolean DEFAULT false NOT NULL;