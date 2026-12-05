import type { FormAnswer } from "../lib/form-questions";
import type { FormInput } from "./form-answer-fields";

export type PendingFormProgress = { id: string; input: FormInput };

type CachedProgress = {
  id: string;
  base: string | null;
  sent?: string;
  answers: FormAnswer[];
  keepFiles: string[];
};

const keyFor = (attempt: string) => "nhip-form-progress/" + attempt;

// The browser copy covers a reload before the debounced save reaches the server.
export function recoverFormProgress(attempt: string, progressId?: string): PendingFormProgress | undefined {
  try {
    const raw = sessionStorage.getItem(keyFor(attempt));
    if (!raw) return;
    const saved = JSON.parse(raw) as CachedProgress;
    const wasSentHere = saved.sent !== undefined && saved.sent === progressId;
    if (saved.id === progressId || (saved.base !== (progressId ?? null) && !wasSentHere)) {
      clearFormProgress(attempt);
      return;
    }
    return { id: saved.id, input: { answers: saved.answers, keepFiles: saved.keepFiles, uploads: [] } };
  } catch { /* Server progress is available when browser storage is disabled. */ }
}

export function textFormProgress(input: FormInput): FormInput {
  if (!input.uploads.length) return input;
  // Files selected in an input are uploaded through the explicit Save or Submit button.
  const answers = input.answers.map(answer => {
    if (!answer || typeof answer !== "object" || Array.isArray(answer)) return answer;
    const files = answer.files.filter(file => file.id !== "local");
    return files.length ? { files } : null;
  });
  return { answers, keepFiles: input.keepFiles, uploads: [] };
}

export function cacheFormProgress(attempt: string, progressId: string | undefined, draft: PendingFormProgress, sent?: string) {
  const { answers, keepFiles } = draft.input;
  try {
    sessionStorage.setItem(keyFor(attempt), JSON.stringify({ id: draft.id, base: progressId ?? null, sent, answers, keepFiles }));
  } catch { /* The debounced server save is independent of browser storage. */ }
}

export function clearFormProgress(attempt: string, only?: string) {
  try {
    const key = keyFor(attempt);
    if (!only || JSON.parse(sessionStorage.getItem(key) ?? "null")?.id === only) sessionStorage.removeItem(key);
  } catch { /* Storage can be disabled. */ }
}
