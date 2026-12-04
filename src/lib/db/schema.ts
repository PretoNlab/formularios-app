import { pgTable, text, timestamp, uuid, integer, boolean, jsonb, pgEnum, index, uniqueIndex } from "drizzle-orm/pg-core"
import { relations } from "drizzle-orm"

// ─── Enums ───

export const formStatusEnum = pgEnum("form_status", ["draft", "published", "closed"])
export const planEnum = pgEnum("plan", ["free", "pro", "business", "founder"])

// ─── Users & Workspaces ───

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  avatarUrl: text("avatar_url"),
  plan: planEnum("plan").default("free").notNull(),
  creditBalance: integer("credit_balance").default(0).notNull(),
  // Quota-based billing
  responseQuota: integer("response_quota").default(50).notNull(),
  responseUsed:  integer("response_used").default(0).notNull(),
  formQuota:     integer("form_quota").default(3).notNull(),
  planStartedAt: timestamp("plan_started_at"),
  planExpiresAt: timestamp("plan_expires_at"),
  supabaseAuthId: text("supabase_auth_id").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
})

export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  ownerId: uuid("owner_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  brandKit: jsonb("brand_kit").$type<WorkspaceBrandKit>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
})

export const workspaceMembers = pgTable("workspace_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }).notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  role: text("role").default("member").notNull(), // "owner" | "admin" | "member"
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  uniqueMember: uniqueIndex("unique_workspace_member").on(table.workspaceId, table.userId),
}))

// ─── Forms ───

export const forms = pgTable("forms", {
  id: uuid("id").primaryKey().defaultRandom(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }).notNull(),
  createdById: uuid("created_by_id").references(() => users.id).notNull(),

  // Identidade
  title: text("title").notNull().default("Formulário sem título"),
  description: text("description"),
  slug: text("slug").notNull().unique(),
  status: formStatusEnum("status").default("draft").notNull(),

  // Tema e aparência
  theme: jsonb("theme").$type<FormThemeConfig>().default({
    id: "midnight",
    colors: { bg: "#0f0f1a", card: "#1a1a2e", accent: "#6c63ff", text: "#e8e8f0", muted: "#6b6b8d" },
    font: { heading: "Fraunces", body: "DM Sans" },
    borderRadius: "12px",
  }),

  // Configurações
  settings: jsonb("settings").$type<FormSettings>().default({
    showProgressBar: true,
    showQuestionNumbers: true,
    allowPartialResponses: true,
    notifyOnResponse: false,
    notificationEmail: null,
    redirectUrl: null,
    closeMessage: "Este formulário não está mais aceitando respostas.",
    responseLimit: null,
    closedAt: null,
    downloadUrl: null,
    downloadLabel: null,
    autoResponderEnabled: false,
    autoResponderEmailFieldId: null,
    autoResponderSubject: null,
    autoResponderBody: null,
  }),

  // Metadados
  responseCount: integer("response_count").default(0).notNull(),
  viewCount: integer("view_count").default(0).notNull(),
  shareToken: text("share_token").unique(),
  isAnalyticsPublic: boolean("is_analytics_public").default(false).notNull(),

  // Edições ainda não publicadas de um form publicado/encerrado (auto-save).
  // O form no ar continua lendo as colunas/perguntas normais até "Atualizar".
  draft: jsonb("draft").$type<FormDraft>(),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  publishedAt: timestamp("published_at"),
}, (table) => ({
  slugIdx: uniqueIndex("form_slug_idx").on(table.slug),
  workspaceIdx: index("form_workspace_idx").on(table.workspaceId),
  statusIdx: index("form_status_idx").on(table.status),
}))

// ─── Questions ───

export const questions = pgTable("questions", {
  id: uuid("id").primaryKey().defaultRandom(),
  formId: uuid("form_id").references(() => forms.id, { onDelete: "cascade" }).notNull(),

  // Conteúdo
  type: text("type").notNull(), // QuestionType
  title: text("title").notNull().default(""),
  description: text("description"),
  required: boolean("required").default(false).notNull(),
  order: integer("order").notNull(),

  // Propriedades específicas do tipo (opções, placeholder, validações, etc.)
  properties: jsonb("properties").$type<QuestionProperties>().default({}),

  // Lógica condicional
  logicRules: jsonb("logic_rules").$type<LogicRule[]>().default([]),

  // Pergunta removida do form mas com respostas: some do formulário, mas é
  // mantida para preservar as respostas antigas (resultados e exportação).
  archivedAt: timestamp("archived_at"),

  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
  formOrderIdx: index("question_form_order_idx").on(table.formId, table.order),
}))

// ─── Responses & Answers ───

export const responses = pgTable("responses", {
  id: uuid("id").primaryKey().defaultRandom(),
  formId: uuid("form_id").references(() => forms.id, { onDelete: "cascade" }).notNull(),

  // Tracking
  startedAt: timestamp("started_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
  lastActiveAt: timestamp("last_active_at").defaultNow().notNull(),

  // Metadados do respondente
  metadata: jsonb("metadata").$type<ResponseMetadata>().default({
    userAgent: null,
    ipHash: null,
    utmSource: null,
    utmMedium: null,
    utmCampaign: null,
    referrer: null,
    deviceType: null,
  }),

  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  formIdx: index("response_form_idx").on(table.formId),
  completedIdx: index("response_completed_idx").on(table.completedAt),
}))

export const answers = pgTable("answers", {
  id: uuid("id").primaryKey().defaultRandom(),
  responseId: uuid("response_id").references(() => responses.id, { onDelete: "cascade" }).notNull(),
  questionId: uuid("question_id").references(() => questions.id, { onDelete: "cascade" }).notNull(),

  // Valor flexível — string, number, array, object
  value: jsonb("value").$type<AnswerValue>(),

  answeredAt: timestamp("answered_at").defaultNow().notNull(),
}, (table) => ({
  responseQuestionIdx: uniqueIndex("answer_response_question_idx").on(table.responseId, table.questionId),
}))

// ─── Integrations & Webhooks ───

export const integrations = pgTable("integrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  formId: uuid("form_id").references(() => forms.id, { onDelete: "cascade" }).notNull(),
  type: text("type").notNull(), // "webhook" | "email" | "google_sheets" | "whatsapp" | "n8n" | "zapier"
  name: text("name").notNull(),
  enabled: boolean("enabled").default(true).notNull(),
  config: jsonb("config").$type<IntegrationConfig>().default({}),
  lastTriggeredAt: timestamp("last_triggered_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
})

// ─── Promoções (cupons) ───

// Um cupom emitido por uma tela "Cupom garantido". `identityHash` (CPF,
// WhatsApp, telefone ou e-mail normalizado + salt) garante um cupom por
// pessoa sem guardar o dado em claro aqui; `null` = resposta sem identificador.
export const rewardCodes = pgTable("reward_codes", {
  id: uuid("id").primaryKey().defaultRandom(),
  formId: uuid("form_id").references(() => forms.id, { onDelete: "cascade" }).notNull(),
  questionId: uuid("question_id").references(() => questions.id, { onDelete: "cascade" }).notNull(),
  responseId: uuid("response_id").references(() => responses.id, { onDelete: "cascade" }).notNull(),
  code: text("code").notNull(),
  identityHash: text("identity_hash"),
  expiresAt: timestamp("expires_at"),
  redeemedAt: timestamp("redeemed_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  questionCodeIdx: uniqueIndex("reward_question_code_idx").on(table.questionId, table.code),
  questionIdentityIdx: uniqueIndex("reward_question_identity_idx").on(table.questionId, table.identityHash),
  formIdx: index("reward_form_idx").on(table.formId),
}))

// ─── Credits ───

export const creditTransactions = pgTable("credit_transactions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
  amount: integer("amount").notNull(),
  type: text("type").notNull(), // 'welcome' | 'purchase' | 'usage'
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
})

// ─── Relations ───

export const usersRelations = relations(users, ({ many }) => ({
  workspaces: many(workspaces),
  forms: many(forms),
  creditTransactions: many(creditTransactions),
}))

export const creditTransactionsRelations = relations(creditTransactions, ({ one }) => ({
  user: one(users, { fields: [creditTransactions.userId], references: [users.id] }),
}))

export const workspacesRelations = relations(workspaces, ({ one, many }) => ({
  owner: one(users, { fields: [workspaces.ownerId], references: [users.id] }),
  members: many(workspaceMembers),
  forms: many(forms),
}))

export const formsRelations = relations(forms, ({ one, many }) => ({
  workspace: one(workspaces, { fields: [forms.workspaceId], references: [workspaces.id] }),
  createdBy: one(users, { fields: [forms.createdById], references: [users.id] }),
  questions: many(questions),
  responses: many(responses),
  integrations: many(integrations),
}))

export const questionsRelations = relations(questions, ({ one, many }) => ({
  form: one(forms, { fields: [questions.formId], references: [forms.id] }),
  answers: many(answers),
}))

export const responsesRelations = relations(responses, ({ one, many }) => ({
  form: one(forms, { fields: [responses.formId], references: [forms.id] }),
  answers: many(answers),
}))

export const answersRelations = relations(answers, ({ one }) => ({
  response: one(responses, { fields: [answers.responseId], references: [responses.id] }),
  question: one(questions, { fields: [answers.questionId], references: [questions.id] }),
}))

// ─── Type Definitions (referenced by $type above) ───

/** Snapshot of builder state saved while a live form is being edited. */
export interface FormDraftQuestion {
  id: string
  type: string
  title: string
  description: string | null
  required: boolean
  order: number
  properties: QuestionProperties
  logicRules: LogicRule[]
}

export interface FormDraft {
  title: string
  description: string | null
  slug: string
  theme: FormThemeConfig
  settings: FormSettings
  questions: FormDraftQuestion[]
  savedAt: string
}

export interface FormThemeConfig {
  id: string
  colors: {
    bg: string
    card: string
    accent: string
    text: string
    muted: string
    inputBg?: string
  }
  font: {
    heading: string
    body: string
  }
  borderRadius: string
  backgroundImage?: string
  customCSS?: string
  logo?: {
    url: string
    position: "left" | "center" | "right"
  }
}

export interface WorkspaceBrandKit {
  logoUrl?: string
  logoPosition?: "left" | "center" | "right"
  colors?: {
    bg: string
    card: string
    accent: string
    text: string
    muted: string
    inputBg?: string
  }
  font?: {
    heading: string
    body: string
  }
  borderRadius?: string
}

export interface FormSettings {
  showProgressBar: boolean
  showQuestionNumbers: boolean
  allowPartialResponses: boolean
  notifyOnResponse: boolean
  notificationEmail: string | null
  redirectUrl: string | null
  closeMessage: string
  responseLimit: number | null
  closedAt: string | null
  downloadUrl: string | null
  downloadLabel: string | null
  autoResponderEnabled: boolean
  autoResponderEmailFieldId: string | null
  autoResponderSubject: string | null
  autoResponderBody: string | null
}

export interface QuestionProperties {
  // Texto
  placeholder?: string
  maxLength?: number
  minLength?: number

  // Opções (multiple_choice, checkbox, dropdown)
  options?: QuestionOption[]
  allowOther?: boolean
  randomizeOptions?: boolean

  // Checkbox: limite de seleções
  minSelections?: number
  maxSelections?: number

  // Numéricos
  min?: number
  max?: number
  step?: number

  // Rating
  ratingStyle?: "stars" | "hearts" | "thumbs" | "numbers"
  ratingMax?: number

  // Scale
  scaleMin?: number
  scaleMax?: number
  scaleMinLabel?: string
  scaleMaxLabel?: string

  // File upload
  allowedFileTypes?: string[]
  maxFileSize?: number // MB

  // Phone
  defaultCountry?: string

  // Layout
  buttonText?: string
  imageUrl?: string
  videoUrl?: string

  // Matrix
  matrixRows?: string[]
  matrixColumns?: string[]

  // Cupom garantido
  couponPrefix?: string
  couponDiscount?: string
  couponValidityDays?: number
  couponStock?: number
  couponSendEmail?: boolean
}

export interface QuestionOption {
  id: string
  label: string
  imageUrl?: string
}

export interface LogicRule {
  id: string
  condition: LogicCondition
  action: LogicAction
}

export interface LogicCondition {
  questionId: string
  operator: "equals" | "not_equals" | "contains" | "not_contains" | "greater_than" | "less_than" | "is_empty" | "is_not_empty"
  value: string | number | boolean | string[]
}

export interface LogicAction {
  type: "jump_to" | "hide_question" | "show_question" | "end_form"
  targetQuestionId?: string
}

export type AnswerValue =
  | string
  | number
  | boolean
  | string[]
  | { fileUrl: string; fileName: string }
  | Record<string, string>
  | null

export interface ResponseMetadata {
  userAgent: string | null
  ipHash: string | null
  utmSource: string | null
  utmMedium: string | null
  utmCampaign: string | null
  referrer: string | null
  deviceType: "desktop" | "mobile" | "tablet" | null
}

export interface IntegrationConfig {
  // Webhook
  url?: string
  method?: "POST" | "PUT"
  headers?: Record<string, string>
  secret?: string

  // Email
  to?: string[]
  subject?: string
  template?: string

  // Google Sheets
  spreadsheetId?: string
  spreadsheetTitle?: string
  sheetName?: string
  accessToken?: string
  refreshToken?: string
  tokenExpiry?: number
  lastError?: string
  lastErrorAt?: string

  // WhatsApp (Evolution API / ManyChat)
  phoneNumber?: string
  apiKey?: string
  templateName?: string

  // n8n / Zapier
  webhookUrl?: string
}
