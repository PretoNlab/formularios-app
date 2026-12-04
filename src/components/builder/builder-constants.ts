import {
  Type, AlignLeft, Hash, Phone, TextCursorInput, Calendar, Link2 as LinkIcon,
  ListTodo, CheckSquare, ChevronDown, ToggleLeft,
  Star, TrendingUp, Presentation, MessageSquare,
  PartyPopper, Paperclip, PenTool, Download, MessageCircle, CreditCard, Building2,
  Grid3X3, Trophy, SlidersHorizontal, Ticket, Disc3, Sparkles,
} from "lucide-react"
import type { Question, QuestionType, QuestionProperties } from "@/lib/types/form"
import { QUESTION_TYPES } from "@/lib/types/form"

export const TYPE_ICONS: Record<string, React.ElementType> = {
  short_text: Type,
  long_text: AlignLeft,
  email: TextCursorInput,
  number: Hash,
  phone: Phone,
  whatsapp: MessageCircle,
  cpf: CreditCard,
  cnpj: Building2,
  date: Calendar,
  url: LinkIcon,
  multiple_choice: ListTodo,
  checkbox: CheckSquare,
  dropdown: ChevronDown,
  yes_no: ToggleLeft,
  rating: Star,
  scale: TrendingUp,
  nps: TrendingUp,
  welcome: Presentation,
  statement: MessageSquare,
  thank_you: PartyPopper,
  download: Download,
  file_upload: Paperclip,
  signature: PenTool,
  matrix: Grid3X3,
  ranking: Trophy,
  opinion_scale: SlidersHorizontal,
  coupon: Ticket,
  prize_wheel: Disc3,
  scratch_card: Sparkles,
}

export interface FieldGroup {
  id: string
  label: string
  /** Highlighted in the palette (the Brazilian fields are the differentiator). */
  featured?: boolean
  types: readonly QuestionType[]
}

/** Field palette, in display order. Every addable type appears exactly once. */
export const FIELD_GROUPS: readonly FieldGroup[] = [
  { id: "brasil", label: "Brasil", featured: true, types: ["cpf", "cnpj", "whatsapp", "phone"] },
  { id: "texto", label: "Texto", types: ["short_text", "long_text", "email", "number", "date", "url"] },
  { id: "escolha", label: "Escolha", types: ["multiple_choice", "checkbox", "dropdown", "yes_no", "ranking"] },
  { id: "avaliacao", label: "Avaliação", types: ["rating", "nps", "scale", "opinion_scale", "matrix"] },
  { id: "avancado", label: "Avançado", types: ["file_upload", "signature", "download"] },
  { id: "telas", label: "Telas", types: ["welcome", "statement", "thank_you"] },
  { id: "promocao", label: "Promoção", types: ["coupon", "prize_wheel", "scratch_card"] },
]

/** Filters the palette by label/description; empty groups are dropped. */
export function filterFieldGroups(query: string): FieldGroup[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...FIELD_GROUPS]
  return FIELD_GROUPS
    .map((g) => ({
      ...g,
      types: g.types.filter((t) => {
        const meta = QUESTION_TYPES[t]
        return meta.label.toLowerCase().includes(q) || meta.description.toLowerCase().includes(q)
      }),
    }))
    .filter((g) => g.types.length > 0)
}

export function createQuestion(type: QuestionType, formId: string, order: number): Question {
  const hasOptions = ["multiple_choice", "checkbox", "dropdown", "ranking"].includes(type)

  const defaultProperties: Record<string, QuestionProperties> = {
    multiple_choice: { options: [{ id: crypto.randomUUID(), label: "Opção 1" }, { id: crypto.randomUUID(), label: "Opção 2" }, { id: crypto.randomUUID(), label: "Opção 3" }] },
    checkbox:        { options: [{ id: crypto.randomUUID(), label: "Opção 1" }, { id: crypto.randomUUID(), label: "Opção 2" }, { id: crypto.randomUUID(), label: "Opção 3" }] },
    dropdown:        { options: [{ id: crypto.randomUUID(), label: "Opção 1" }, { id: crypto.randomUUID(), label: "Opção 2" }, { id: crypto.randomUUID(), label: "Opção 3" }] },
    rating:          { ratingStyle: "stars", ratingMax: 5 },
    scale:           { scaleMin: 1, scaleMax: 10, scaleMinLabel: "Ruim", scaleMaxLabel: "Ótimo" },
    nps:             { scaleMin: 0, scaleMax: 10, scaleMinLabel: "Nada provável", scaleMaxLabel: "Muito provável" },
    email:           { placeholder: "seu@email.com" },
    phone:           { placeholder: "(00) 00000-0000" },
    number:          { placeholder: "0" },
    short_text:      { placeholder: "Digite aqui..." },
    long_text:       { placeholder: "Escreva sua resposta..." },
    url:             { placeholder: "https://" },
    matrix:          { matrixRows: ["Item 1", "Item 2", "Item 3"], matrixColumns: ["Ruim", "Regular", "Bom", "Ótimo"] },
    ranking:         { options: [{ id: crypto.randomUUID(), label: "1ª opção" }, { id: crypto.randomUUID(), label: "2ª opção" }, { id: crypto.randomUUID(), label: "3ª opção" }] },
    opinion_scale:   { scaleMin: 1, scaleMax: 5, scaleMinLabel: "Discordo totalmente", scaleMaxLabel: "Concordo totalmente" },
    coupon:          { couponPrefix: "PROMO", couponDiscount: "10% OFF", couponValidityDays: 30, contentAlign: "center" },
    prize_wheel:     { couponPrefix: "PROMO", couponDiscount: "10% OFF", couponValidityDays: 30, contentAlign: "center" },
    scratch_card:    { couponPrefix: "PROMO", couponDiscount: "10% OFF", couponValidityDays: 30, contentAlign: "center" },
  }

  const defaultTitles: Partial<Record<QuestionType, string>> = {
    nps:             "Em uma escala de 0 a 10, qual a probabilidade de você nos recomendar?",
    rating:          "Como você avalia nossa experiência?",
    scale:           "Como você avalia nosso serviço?",
    email:           "Qual é o seu e-mail?",
    phone:           "Qual é o seu telefone?",
    short_text:      "Qual é o seu nome?",
    yes_no:          "Você concorda com os termos?",
    file_upload:     "Envie um arquivo",
    signature:       "Assine abaixo",
    welcome:         "Bem-vindo(a)!",
    thank_you:       "Obrigado pela sua resposta!",
    date:            "Selecione uma data",
    matrix:          "Avalie cada item abaixo",
    ranking:         "Ordene as opções por preferência",
    opinion_scale:   "Qual o seu nível de concordância?",
    coupon:          "Obrigado! Aqui está seu cupom 🎉",
    prize_wheel:     "Obrigado! Gire a roleta e ganhe 🎉",
    scratch_card:    "Obrigado! Raspe e descubra seu prêmio 🎉",
  }

  return {
    id: crypto.randomUUID(),
    formId,
    type,
    title: defaultTitles[type] ?? QUESTION_TYPES[type].label,
    required: false,
    order,
    properties: hasOptions
      ? defaultProperties[type] ?? { options: [{ id: crypto.randomUUID(), label: "Opção 1" }, { id: crypto.randomUUID(), label: "Opção 2" }] }
      : defaultProperties[type] ?? {},
    logicRules: [],
  }
}
