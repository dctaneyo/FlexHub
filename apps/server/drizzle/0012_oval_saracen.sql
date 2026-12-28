CREATE TABLE "imports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"clocks" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"deleted_at" text,
	"seq" bigint DEFAULT nextval('sync_seq') NOT NULL,
	"date" text NOT NULL,
	"people" integer NOT NULL,
	"text" text NOT NULL,
	"imported_at" bigint NOT NULL
);
--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "imports_seq_idx" ON "imports" USING btree ("user_id","seq");--> statement-breakpoint
CREATE INDEX "imports_user_idx" ON "imports" USING btree ("user_id","imported_at");