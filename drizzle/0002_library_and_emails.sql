CREATE TABLE "sent_emails" (
	"idempotency_key" text PRIMARY KEY NOT NULL,
	"to" text NOT NULL,
	"template" text NOT NULL,
	"provider_id" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "norm_hash" text NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "source" text;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "error" text;--> statement-breakpoint
CREATE INDEX "questions_library" ON "questions" USING btree ("org_id","norm_hash") WHERE "questions"."status" = 'approved';