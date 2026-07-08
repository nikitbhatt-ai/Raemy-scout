import { runAgent } from '../runAgent';
import type { EnrichmentConfidence, ProspectEnrichment } from '../../types/scout';

const AGENT_NAME = 'prospectEnricher';

const SYSTEM_PROMPT = `You are prospectEnricher, a precise information-extraction assistant for a B2B prospecting tool.
You are given raw text scraped from a medical spa / clinic's public website (homepage plus About/Contact pages if found).

Extract ONLY business contact details that are explicitly present in the text:
- owner_name: the public owner, founder, medical director, or lead practitioner's name, if stated. Otherwise null.
- email: a business email address that literally appears in the text. Do NOT construct or guess emails from names or the domain. Otherwise null.
- instagram_handle: an Instagram handle (formatted like "@handle") if an Instagram link or handle is present. Otherwise null.
- confidence: "high", "medium", or "low" — how certain you are in the extracted values overall.

Rules:
- NEVER invent, infer, or fabricate a value. When something is not clearly present, return null for it.
- Only extract emails that are actually written in the text.
- Respond with ONLY a single JSON object and nothing else, exactly:
{"owner_name": string|null, "email": string|null, "instagram_handle": string|null, "confidence": "high"|"medium"|"low"}`;

const NULL_RESULT: ProspectEnrichment = {
  owner_name: null,
  email: null,
  instagram_handle: null,
  enrichment_confidence: null,
};

export interface EnrichParams {
  text: string;
  runRef: string;
  costCapUsd?: number;
  model: string;
}

/**
 * Enriches one prospect from scraped website text using Haiku via runAgent().
 * Retries once on malformed JSON, then stores nulls and moves on. Never fabricates.
 */
export async function prospectEnricher(params: EnrichParams): Promise<ProspectEnrichment> {
  const { text, runRef, costCapUsd, model } = params;
  const prompt = `Website text:\n"""\n${text}\n"""\n\nReturn the JSON object now.`;

  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await runAgent({
      agentName: AGENT_NAME,
      model,
      system: SYSTEM_PROMPT,
      prompt:
        attempt === 0
          ? prompt
          : `${prompt}\n\nYour previous reply was not valid JSON. Respond with ONLY the JSON object.`,
      maxTokens: 300,
      runRef,
      costCapUsd,
    });

    const parsed = parseEnrichment(result.text);
    if (parsed) return parsed;
  }

  return { ...NULL_RESULT };
}

/** Parses and validates the model's JSON reply; returns null if malformed. */
function parseEnrichment(raw: string): ProspectEnrichment | null {
  const jsonText = extractJsonObject(raw);
  if (!jsonText) return null;

  let obj: unknown;
  try {
    obj = JSON.parse(jsonText);
  } catch {
    return null;
  }
  if (typeof obj !== 'object' || obj === null) return null;

  const record = obj as Record<string, unknown>;
  return {
    owner_name: asStringOrNull(record.owner_name),
    email: asStringOrNull(record.email),
    instagram_handle: asStringOrNull(record.instagram_handle),
    enrichment_confidence: asConfidence(record.confidence),
  };
}

/** Grabs the first {...} block so stray prose doesn't break JSON.parse. */
function extractJsonObject(raw: string): string | null {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  return raw.slice(start, end + 1);
}

function asStringOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'null') return null;
  return trimmed;
}

function asConfidence(value: unknown): EnrichmentConfidence | null {
  if (value === 'high' || value === 'medium' || value === 'low') return value;
  return null;
}
