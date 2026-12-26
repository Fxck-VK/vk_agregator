import { z } from "zod";

export const deckQuotePath = "/web/v1/presentations/quote";

export const deckQuoteSchema = z.object({
  model_id: z.string().min(1),
  model_name: z.string().min(1),
  credits: z.number().int().positive(),
});

export type DeckQuote = z.infer<typeof deckQuoteSchema>;
