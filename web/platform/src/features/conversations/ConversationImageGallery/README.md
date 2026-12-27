# Conversation images

`ConversationImageGallery` owns the selected artifact and gallery for one conversation.
`ConversationAssistantMessage` renders image replies as shared `FileCard` components
aligned with the left edge of the message, just like their loading placeholders.
Opening a card uses the same `FilePreviewDialog` as the file library.

Messages may include `images: Array<{ job: ImageJob; artifact: ImageArtifactMetadata }>`.
The parser accepts only completed image jobs and the existing safe metadata fields.
Artifact bytes are addressed through `/web/v1/image-artifacts/{id}`. The gallery never
queries the global file list. Metadata must come from an authorized API response,
not from model-authored Markdown. Messages without attachments retain their existing
text/Markdown behavior.

Both local preview and the Go conversation endpoint can supply image attachments.
The grid reserves space using positive artifact dimensions or the requested job
aspect ratio when either dimension is missing. Once the preview loads, its intrinsic
dimensions determine the single-image layout, including for older messages.

Chat uses the same fan layout while waiting and after completion. Two cards
tilt apart. A third card places the middle image in front. Hover or keyboard
focus spreads the cards without changing the message height. Only the first
three available photos render inline. The count button opens the first hidden
photo in the full conversation viewer. Compact previews use the first photo's
ratio, bounded between 1:2 and 2:1, and may crop mixed formats. The viewer
still opens the original. Other grid consumers retain their default layout.

Images are ordered by message sequence and attachment order, and deduplicated by
artifact ID. On the first open, earlier conversation pages are fetched in batches
of 100 if necessary, without inserting them into the visible history. An error
keeps the card available for retry; incomplete galleries are not silently shown.
Requests are cancelled when the conversation unmounts. The history parent is keyed
by conversation ID, so another conversation cannot retain the previous gallery.

The shared preview hides its thumbnail rail and arrows for a single image. Closing
returns keyboard focus to the original card. When an assistant reply contains structured
images, `assistantMessageText` hides the entire accompanying Markdown and its copy action.
Ratings and file actions stay available. Deleted images keep their removal notice.
