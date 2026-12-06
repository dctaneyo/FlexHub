CREATE SEQUENCE "public"."sync_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
ALTER TABLE "batch_events" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "day_tms" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "days" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "people" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "schedule_entries" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
ALTER TABLE "spikes" ADD COLUMN "seq" bigint DEFAULT nextval('sync_seq') NOT NULL;--> statement-breakpoint
CREATE INDEX "batch_events_seq_idx" ON "batch_events" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "day_tms_seq_idx" ON "day_tms" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "days_seq_idx" ON "days" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "notes_seq_idx" ON "notes" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "people_seq_idx" ON "people" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "schedule_entries_seq_idx" ON "schedule_entries" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "settings_seq_idx" ON "settings" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "spikes_seq_idx" ON "spikes" USING btree ("user_id","seq");