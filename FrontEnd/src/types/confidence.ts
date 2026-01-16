export type QuestionType = "boolean" | "number" | "select" | "multiselect";

export interface QuestionOption {
  label: string;
  value: string;
  score?: number;
}

export interface Question {
  id: string;
  text: string;
  type: QuestionType;
  weight: number;
  help?: string;
  options?: QuestionOption[];
}

export interface Answer {
  id: string;
  value: any;
}

export interface ProviderInfo {
  provider_id?: string | null;
  provider_name?: string | null;
}

export interface ConfidenceRequest {
  provider?: ProviderInfo | null;
  answers: Answer[];
}

export interface ConfidenceResponse {
  provider?: ProviderInfo | null;
  score_0_1: number;
  score_0_100: number;
  breakdown: Record<string, number>;
  missing: string[];
}
