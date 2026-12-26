import { presentationPageCopy } from "@/i18n/presentation-studio";

export const presentationWorkflowPath = "/workflows/presentations";
export const presentationWorkspacePath = "/app/presentations";
export const presentationWorkflowName = presentationPageCopy.name;
export const presentationChatModelId = "epifera-presentations";
export const presentationChatPath = "/app/chats?model=" + presentationChatModelId;

export function presentationRunPath(conversation: string, job: string, ready = false) {
  const query = new URLSearchParams({ run: conversation, job });
  if (ready) query.set("view", "1");
  return presentationWorkspacePath + "?" + query;
}
