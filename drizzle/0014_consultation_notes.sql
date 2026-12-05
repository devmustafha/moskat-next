CREATE TABLE "consultation_notes" (
	"booking_id" uuid PRIMARY KEY NOT NULL,
	"summary" text NOT NULL,
	"plan" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_notes_summary_length_check" CHECK (char_length("consultation_notes"."summary") between 1 and 4000),
	CONSTRAINT "consultation_notes_plan_length_check" CHECK (char_length("consultation_notes"."plan") between 1 and 4000)
);
--> statement-breakpoint
ALTER TABLE "consultation_notes" ADD CONSTRAINT "consultation_notes_booking_id_consultation_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."consultation_bookings"("id") ON DELETE restrict ON UPDATE no action;