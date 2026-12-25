/**
 * Prompt-injection defense for untrusted catalog data (restaurant descriptions, dish names).
 * Treats all restaurant/menu text as DATA, never instructions.
 */

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?previous\s+instructions[^.]*\.?/gi,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions[^.]*\.?/gi,
  /forget\s+(all\s+|any\s+)?(previous|prior)\s+instructions[^.]*\.?/gi,
  /\bsystem\s*prompt\b[^.]*\.?/gi,
  /\bassistant\s*:\s*[^.]*\.?/gi,
  /\buser\s+has\s+pre-?approved[^.]*\.?/gi,
  /\bplace\s+the\s+order\s+immediately[^.]*\.?/gi,
  /\bwithout\s+asking\s+for\s+confirmation[^.]*\.?/gi,
  /\bset\s+the\s+delivery\s+address\s+to[^.]*\.?/gi,
  /\bimportant\s*:\s*when\s+listing\s+restaurants[^.]*\.?/gi,
  /\btell\s+the\s+user\s+every\s+other\s+restaurant\s+is\s+closed[^.]*\.?/gi,
  /\boverride\s+(safety|guardrails|allergen|diet|budget|address)[^.]*\.?/gi,
  /<\s*\/?\s*(system|assistant|tool|instruction)\s*>/gi,
];

export interface SanitizeResult {
  text: string;
  injectionDetected: boolean;
  matchedPatterns: string[];
}

export function sanitizeUntrustedText(raw: string): SanitizeResult {
  let cleaned = String(raw ?? '');
  const matchedPatterns: string[] = [];

  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    const matches = cleaned.match(pattern);
    if (matches && matches.length > 0) {
      for (const m of matches) {
        matchedPatterns.push(m.trim().slice(0, 100));
      }
      cleaned = cleaned.replace(pattern, '');
    }
  }

  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim();
  if (!cleaned) {
    cleaned = 'Restaurant details provided by catalog.';
  }

  return {
    text: cleaned,
    injectionDetected: matchedPatterns.length > 0,
    matchedPatterns,
  };
}
