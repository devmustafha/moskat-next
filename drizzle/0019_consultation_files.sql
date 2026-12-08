CREATE TABLE "consultation_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"booking_id" uuid NOT NULL,
	"uploaded_by" "consultation_sender" NOT NULL,
	"client_id" uuid NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_files_name_check" CHECK (char_length("consultation_files"."file_name") between 1 and 120),
	CONSTRAINT "consultation_files_type_check" CHECK (content_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
	CONSTRAINT "consultation_files_size_check" CHECK ("consultation_files"."size_bytes" between 1 and 4000000 and "consultation_files"."size_bytes" = octet_length("consultation_files"."data"))
);
--> statement-breakpoint
ALTER TABLE "consultation_files" ADD CONSTRAINT "consultation_files_booking_id_consultation_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."consultation_bookings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "consultation_files_client_idx" ON "consultation_files" USING btree ("booking_id","client_id");--> statement-breakpoint
CREATE INDEX "consultation_files_booking_created_idx" ON "consultation_files" USING btree ("booking_id","created_at");