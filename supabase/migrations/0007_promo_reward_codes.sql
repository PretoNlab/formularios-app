CREATE TABLE "reward_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"form_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"response_id" uuid NOT NULL,
	"code" text NOT NULL,
	"identity_hash" text,
	"expires_at" timestamp,
	"redeemed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reward_codes" ADD CONSTRAINT "reward_codes_form_id_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_codes" ADD CONSTRAINT "reward_codes_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reward_codes" ADD CONSTRAINT "reward_codes_response_id_responses_id_fk" FOREIGN KEY ("response_id") REFERENCES "public"."responses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "reward_question_code_idx" ON "reward_codes" USING btree ("question_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "reward_question_identity_idx" ON "reward_codes" USING btree ("question_id","identity_hash");--> statement-breakpoint
CREATE INDEX "reward_form_idx" ON "reward_codes" USING btree ("form_id");--> statement-breakpoint
-- Sem policies: a tabela só é acessada pelo servidor (conexão direta). RLS ligado
-- bloqueia leitura de códigos via API pública do Supabase (anon key).
ALTER TABLE "reward_codes" ENABLE ROW LEVEL SECURITY;
