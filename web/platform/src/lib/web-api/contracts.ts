import { z } from "zod";
import { modelCapabilitiesSchema } from "./model-capabilities-schema";

export const safeIdentityRefSchema = z
  .object({
    id: z.string().uuid(),
    account_id: z.string().uuid(),
    provider: z.string().trim().min(1),
    label: z.string().trim().min(1),
    verified: z.boolean(),
    email_role: z.enum(["primary", "backup", "additional"]).optional(),
    last_used_at: z.string().datetime({ offset: true }).optional(),
    created_at: z.string().datetime({ offset: true }),
  })
  .strict();

export const accountProfileSchema = z
  .object({
    account_id: z.string().uuid(),
    identity_refs: z.array(safeIdentityRefSchema),
    public_id: z.string().refine(value => {
      if (!/^EP-(?:[0-9]{6}|[1-9][0-9]{6,18})$/.test(value)) return false;
      const sequence = BigInt(value.slice(3));
      return sequence > BigInt(0) && sequence <= BigInt("9223372036854775807");
    }).optional(),
    password_set: z.boolean().optional(),
    display_name: z.string().trim().min(1).refine(name => Array.from(name).length <= 160).optional(),
  })
  .strict();

export type AccountProfile = z.infer<typeof accountProfileSchema>;

export const accountBalanceSchema = z
  .object({
    balance: z.number().int().nonnegative(),
  })
  .strict();

export type AccountBalance = z.infer<typeof accountBalanceSchema>;

export const conversationItemSchema = z
  .object({
    first_model_id: z.string().trim().min(1).max(128).optional(),
    id: z.string().uuid(),
    kind: z.literal("presentation").optional(),
    title: z.string(),
    created_at: z.string().datetime({ offset: true }),
    updated_at: z.string().datetime({ offset: true }),
  })
  .strict();

export const conversationListSchema = z
  .object({
    items: z.array(conversationItemSchema),
  })
  .strict();

export type ConversationItem = z.infer<typeof conversationItemSchema>;
export type ConversationList = z.infer<typeof conversationListSchema>;

export const conversationMessageRatingResponseSchema = z
  .object({
    rating: z.enum(["like", "dislike"]).nullable(),
  })
  .strict();

export type ConversationMessageRatingResponse = z.infer<typeof conversationMessageRatingResponseSchema>;

export const chatModelListSchema = z.object({
  items: z.array(z.object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    description: z.string().trim().min(1).optional(),
    description_translations: z.record(z.string(), z.string().trim().min(1)).optional(),
    categories: z.array(z.string().trim().min(1)).optional(),
    operations: z.array(z.unknown()).optional(),
    estimate_credits: z.number().int().nonnegative().optional(),
    max_prompt_bytes: z.number().int().positive().optional(),
    max_output_tokens: z.number().int().positive().optional(),
    capabilities: modelCapabilitiesSchema.optional(),
  }).strict()).min(1),
  default_model_id: z.string().trim().min(1),
}).strict().refine((catalog) => (
  catalog.items.some((model) => model.id === catalog.default_model_id)
  && new Set(catalog.items.map((model) => model.id)).size === catalog.items.length
), { message: "Chat model catalogue must contain a valid default and unique models." });

export type ChatModelList = z.infer<typeof chatModelListSchema>;
export type ChatModel = ChatModelList["items"][number];

export function parseChatModelList(payload: unknown): ChatModelList {
  return chatModelListSchema.parse(payload);
}

export const imageModelSchema = z
  .object({
    id: z.string().trim().min(1),
    name: z.string().trim().min(1),
    description: z.string().trim().min(1).optional(),
    description_translations: z.record(z.string(), z.string().trim().min(1)).optional(),
    categories: z.array(z.string().trim().min(1)).optional(),
    operations: z.array(z.unknown()).optional(),
    quality_options: z.array(z.string().trim().min(1)),
	capabilities: modelCapabilitiesSchema.optional(),
    price_by_quality: z.record(z.string().trim().min(1), z.number().int().positive()).optional(),
    price_by_variant: z.record(z.string().trim().min(1), z.number().int().positive()).optional(),
    price_by_count: z.record(z.string().trim().min(1), z.number().int().positive()).optional(),
    default_quality: z.string().trim().min(1),
    default_aspect_ratio: z.string().trim().min(1).optional(),
    supports_reference_image: z.boolean(),
    max_reference_images: z.number().int().nonnegative(),
    max_output_count: z.number().int().positive().optional(),
    allowed_aspect_ratios: z.array(z.string().trim().min(1)).min(1).optional(),
    quality_label: z.string().trim().min(1).optional(),
    show_output_count: z.boolean().optional(),
    max_prompt_bytes: z.number().int().positive().optional(),
    min_prompt_chars: z.number().int().positive().optional(),
    max_prompt_chars: z.number().int().positive().optional(),
  })
  .strict();

export const imageModelListSchema = z
  .object({
    items: z.array(imageModelSchema),
  })
  .strict();

export const imageJobStatusSchema = z.enum([
  "prepared",
  "received",
  "validated",
  "rejected",
  "awaiting_payment",
  "credits_reserved",
  "queued",
  "dispatching_provider",
  "provider_submitted",
  "provider_pending",
  "provider_processing",
  "provider_succeeded",
  "provider_failed",
  "postprocessing",
  "result_ready",
  "delivering",
  "succeeded",
  "failed_retryable",
  "failed_terminal",
  "cancelled",
  "expired",
  "refunded",
]);

const conversationVideoFailureSchema = z.object({
  job_id: z.string().uuid(),
  reason: z.enum(["generation_failed", "model_unavailable", "try_later", "result_unavailable", "content_rejected"]),
  uncharged: z.boolean(),
}).strict();

export type ConversationVideoFailure = z.infer<typeof conversationVideoFailureSchema>;

export const webChatJobSchema = z
  .object({
    job_id: z.string().uuid(),
    status: imageJobStatusSchema,
    video_failure: conversationVideoFailureSchema.optional(),
  })
  .strict();

export const imageJobSchema = z
  .object({
    id: z.string().uuid(),
    status: imageJobStatusSchema,
    prompt: z.string().trim().min(1),
    model_id: z.string().trim().min(1),
    model_name: z.string().trim().min(1),
    image_quality: z.string().trim().min(1),
    aspect_ratio: z.string().regex(/^\d{1,2}:\d{1,2}$/).optional(),
    output_count: z.number().int().min(1).max(15).optional(),
    cost_estimate: z.number().int().positive(),
    created_at: z.string().datetime({ offset: true }),
    updated_at: z.string().datetime({ offset: true }),
  })
  .strict();

export const imageJobPreparationSchema = z
  .object({
    job: imageJobSchema,
    balance: z.number().int().nonnegative(),
    can_afford: z.boolean(),
  })
  .strict();

export const imageJobActivationSchema = z
  .object({
    job: imageJobSchema,
  })
  .strict();

export const imageJobListSchema = z
  .object({
    items: z.array(imageJobSchema),
    has_more: z.boolean(),
    next_cursor: z.string().trim().min(1).nullable(),
  })
  .refine((page) => page.has_more === (page.next_cursor !== null), {
    message: "Image job history cursor must match has_more.",
  })
  .strict();

export const imageArtifactMetadataSchema = z
  .object({
    deleted: z.boolean().optional(),
    id: z.string().uuid(),
    mime_type: z.string().trim().min(1),
    size_bytes: z.number().int().nonnegative(),
    width: z.number().int().nonnegative(),
    height: z.number().int().nonnegative(),
  })
  .refine(artifact => artifact.deleted || artifact.size_bytes > 0, "Available files require positive size")
  .strict();

export const imageJobResultSchema = z
  .object({
    job_id: z.string().uuid(),
    status: z.literal("succeeded"),
    artifacts: z.array(imageArtifactMetadataSchema).min(1),
  })
  .strict();

export type ImageModel = z.infer<typeof imageModelSchema>;
export type ImageModelList = z.infer<typeof imageModelListSchema>;
export type ImageJob = z.infer<typeof imageJobSchema>;
export type ImageJobPreparation = z.infer<typeof imageJobPreparationSchema>;
export type ImageJobActivation = z.infer<typeof imageJobActivationSchema>;
export type ImageJobList = z.infer<typeof imageJobListSchema>;
export type ImageArtifactMetadata = z.infer<typeof imageArtifactMetadataSchema>;
export type ImageJobResult = z.infer<typeof imageJobResultSchema>;
export type WebChatJob = z.infer<typeof webChatJobSchema>;

export const conversationImageSchema = z.object({
  job: imageJobSchema.refine((job) => job.status === "succeeded"),
  artifact: imageArtifactMetadataSchema,
}).strict();

export const conversationVideoSchema = z.object({
 deleted:z.boolean().optional(),
 id:z.string().uuid(), mime_type:z.string().startsWith("video/"), width:z.number().int().nonnegative(), height:z.number().int().nonnegative(),
}).strict();

export const conversationMessageSchema = z.object({
  videos:z.array(conversationVideoSchema).optional(),
  id: z.string().uuid(),
  seq: z.number().int().positive(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  rating: z.enum(["like", "dislike"]).nullable().optional().default(null),
  created_at: z.string().datetime({ offset: true }),
  images: z.array(conversationImageSchema).optional(),
  input_images: z.array(z.string().uuid()).max(16).optional(),
  video_failure: conversationVideoFailureSchema.optional(),
}).strict();

export const conversationMessageListSchema = z.object({
  items: z.array(conversationMessageSchema),
  has_more_before: z.boolean().optional().default(false),
  kind: z.literal("presentation").optional(),
}).strict();

export type ConversationImage = z.infer<typeof conversationImageSchema>;
export type ConversationMessage = z.infer<typeof conversationMessageSchema>;
export type ConversationMessageList = z.infer<typeof conversationMessageListSchema>;
export type ConversationMessageRating = ConversationMessage["rating"];

const safeWebChatReplayStatuses = new Set<WebChatJob["status"]>([
  "received",
  "validated",
  "credits_reserved",
  "dispatching_provider",
  "provider_submitted",
  "provider_pending",
  "provider_processing",
  "provider_succeeded",
  "postprocessing",
  "result_ready",
  "delivering",
  "failed_retryable",
  "succeeded",
]);

export const publicApiErrorSchema = z
  .object({
    error: z.string().trim().min(1),
  })
  .strict();

export type PublicApiError = z.infer<typeof publicApiErrorSchema>;

export function parseAccountProfile(payload: unknown): AccountProfile {
  return accountProfileSchema.parse(payload);
}

export function parseAccountBalance(payload: unknown): AccountBalance {
  return accountBalanceSchema.parse(payload);
}

export function parseConversationList(payload: unknown): ConversationList {
  return conversationListSchema.parse(payload);
}

export function parseConversationItem(payload: unknown): ConversationItem {
  return conversationItemSchema.parse(payload);
}

export function parseConversationMessageList(payload: unknown): ConversationMessageList {
  return conversationMessageListSchema.parse(payload);
}

export function parseConversationMessageRatingResponse(payload: unknown): ConversationMessageRatingResponse {
  return conversationMessageRatingResponseSchema.parse(payload);
}

export function parseWebChatJob(payload: unknown): WebChatJob {
  return webChatJobSchema.parse(payload);
}

export function isSafeWebChatAcceptedResponse(status: number, job: WebChatJob): boolean {
  if (status === 201) {
    return job.status === "queued";
  }
  return status === 200 && safeWebChatReplayStatuses.has(job.status);
}

export function parseImageModelList(payload: unknown): ImageModelList {
  return imageModelListSchema.parse(payload);
}

export function parseImageJobPreparation(payload: unknown): ImageJobPreparation {
  return imageJobPreparationSchema.parse(payload);
}

export function parseImageJobActivation(payload: unknown): ImageJobActivation {
  return imageJobActivationSchema.parse(payload);
}

export function parseImageJobList(payload: unknown): ImageJobList {
  return imageJobListSchema.parse(payload);
}

export function parseImageJobResult(payload: unknown): ImageJobResult {
  return imageJobResultSchema.parse(payload);
}
