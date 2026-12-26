import { presentationExampleRu } from "@/i18n/presentation-example";
import { presentationHistoryCopy } from "@/i18n/presentation-studio";
import { emptyBrief, type Brief, type DeckSlide } from "./deck-content";
import { presentationWorkspacePath } from "./route";

const { cover, model, relations, security, summary } = presentationExampleRu.example;

export const presentationHistoryExample = {
  path: `${presentationWorkspacePath}?example=1`,
  item: {
    conversation_id: "20000000-0000-4000-8000-000000000005",
    job_id: "30000000-0000-4000-8000-000000000005",
    status: "succeeded",
    title: cover.title,
    created_at: "2026-12-25T12:00:00Z",
    model_name: presentationHistoryCopy.exampleLabel,
  },
  brief: { ...emptyBrief, topic: cover.title } satisfies Brief,
  slides: [
    { title: cover.title, points: [cover.subtitle] },
    { title: model.title, points: [model.subtitle, model.note] },
    { title: relations.title, points: [relations.note] },
    { title: security.title, points: security.protections.map(({ risk, measure }) => `${risk} — ${measure}`) },
    { title: summary.title, points: [summary.studentDescription, summary.teacherDescription, summary.subtitle] },
  ] satisfies DeckSlide[],
} as const;
