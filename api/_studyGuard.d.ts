/** Types for _studyGuard.js (see that file for the why). */

export declare const STUDY_ONLY_POLICY: string;
export declare const BLOCKED_VIDEO_MESSAGE: string;
export declare const BLOCKED_MATERIAL_MESSAGE: string;
export declare const STUDY_REFUSAL_PREFIX: string;

export type VideoVerdict = "educational" | "entertainment";

export interface GuardVideoInfo {
  title?: string;
  channel?: string;
  tags?: string[];
  description?: string;
  categoryId?: string | null;
  transcript?: string;
}

export declare function classifyVideoHeuristic(video: GuardVideoInfo): VideoVerdict | "unsure";
export declare function buildVideoClassifierMessages(
  video: GuardVideoInfo
): Array<{ role: "system" | "user"; content: string }>;
export declare function parseClassifierVerdict(text: string): VideoVerdict | null;
export declare function isStudyRefusal(text: string): boolean;
export declare function classifyFileNameHeuristic(fileName: string): "entertainment" | "unsure";
export declare function buildMaterialClassifierMessages(material: {
  fileName?: string;
  text?: string;
}): Array<{ role: "system" | "user"; content: string }>;
export declare const STUDY_REFUSAL_MESSAGE: string;
export declare function isEntertainmentAsk(messages: unknown): boolean;
export declare function isEntertainmentQuery(query: string): boolean;
export declare const MATERIAL_CLASSIFIER_PREFIX: string;
export declare function isMaterialClassifierRequest(messages: unknown): boolean;
