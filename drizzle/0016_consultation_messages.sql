CREATE TYPE "public"."consultation_sender" AS ENUM('doctor', 'patient');--> statement-breakpoint
CREATE TABLE "consultation_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"sender" "consultation_sender" NOT NULL,
	"client_id" uuid NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_messages_body_length_check" CHECK (char_length("consultation_messages"."body") between 1 and 1000)
);
--> statement-breakpoint
ALTER TABLE "consultation_messages" ADD CONSTRAINT "consultation_messages_booking_id_consultation_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."consultation_bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "consultation_messages_client_idx" ON "consultation_messages" USING btree ("booking_id","client_id");--> statement-breakpoint
CREATE INDEX "consultation_messages_booking_created_idx" ON "consultation_messages" USING btree ("booking_id","created_at");