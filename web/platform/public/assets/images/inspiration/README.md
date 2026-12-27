# Inspiration assets

New owner-supplied cards are prepended in `src/features/inspiration/inspiration-examples.ts`.
Keep existing IDs stable while older cards move down the gallery. The workspace
homepage's prompt library uses the same ordered image collection.

- `giant-dog-in-paris.webp` is the supplied 768 × 1376 image titled «Большой пёс в Париже», converted to lossless WebP.
  The original was copied without modification. The generation screenshot identifies
  Nano Banana Pro at 1K. The prompt is from the user's screenshots of the conversation.

- `porcelain-beauty.png`: owner-supplied on 2026-11-16 as
  `Портрет в синих цветочных узорах.png`, title «Фарфоровая красота».
  Original PNG copied without modification, 1024 × 1536 pixels. The supplied
  Russian prompt is preserved verbatim; its requested 3:4 format does not change
  the actual image dimensions. No generation model was provided. Recreate opens
  the image editor with the supplied prompt and no model/quality override;
  the editor resolves its current admitted model and settings. Uploaded images
  with an explicit non-empty prompt support this action; missing prompts and
  video uploads do not.
