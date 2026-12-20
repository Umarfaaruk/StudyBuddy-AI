/**
 * Client side of the study-only rule. The rule itself lives in
 * api/_studyGuard.js (the server puts it in front of every AI request); this
 * file only shows the same warning everywhere and checks uploads.
 */
import { toast } from "sonner";
import { aiComplete, MODEL_SMALL } from "@/lib/aiService";
import {
  BLOCKED_MATERIAL_MESSAGE,
  buildMaterialClassifierMessages,
  classifyFileNameHeuristic,
  isEntertainmentQuery,
  isStudyRefusal,
  parseClassifierVerdict,
} from "../../api/_studyGuard";

export { BLOCKED_MATERIAL_MESSAGE, isEntertainmentQuery, isStudyRefusal };

export const STUDY_ONLY_WARNING =
  "StudyBudieai only helps with education and knowledge. Entertainment requests (songs, movies, dramas, games) are blocked.";

/** One shared toast id, so a refusal never stacks several warnings. */
export function showStudyOnlyWarning(message: string = STUDY_ONLY_WARNING) {
  toast.warning(message, { id: "study-only-warning", duration: 6000 });
}

/**
 * Decide whether an uploaded file is study material.
 * Fails open (returns true) when the AI check is unavailable, so a network
 * blip never throws away a student's real notes.
 */
export async function isStudyMaterial(fileName: string, text: string): Promise<boolean> {
  if (classifyFileNameHeuristic(fileName) === "entertainment") return false;
  if (!text || !text.trim()) return true; // nothing to judge beyond the name
  try {
    const reply = await aiComplete({
      messages: buildMaterialClassifierMessages({ fileName, text }),
      model: MODEL_SMALL,
      temperature: 0,
      maxTokens: 400,
      purpose: "classify",
    });
    return parseClassifierVerdict(reply) !== "entertainment";
  } catch (err) {
    // aiComplete throws the refusal itself when the model declines the file.
    if (err instanceof Error && isStudyRefusal(err.message)) return false;
    console.warn("[studyGuard] material check unavailable:", err);
    return true;
  }
}
