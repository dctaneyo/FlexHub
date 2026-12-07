ALTER TABLE "day_tms" ADD COLUMN "arrived_min" integer;--> statement-breakpoint
ALTER TABLE "day_tms" ADD COLUMN "left_min" integer;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "taken_at" bigint;