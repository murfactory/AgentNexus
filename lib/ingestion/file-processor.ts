import { EnterpriseHygiene } from "./types";

// Regex patterns for PII
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g;
const PHONE_REGEX = /(?:\+|00)[1-9][0-9 \-\(\)\.]{7,32}/g; // International format mostly
const CREDIT_CARD_REGEX = /\b(?:\d[ -]*?){13,16}\b/g;

export function scrubPII(text: string): { scrubbedText: string; hygiene: EnterpriseHygiene } {
    let scrubbedText = text;
    let containsSensitiveData = false;

    // Scrub Emails
    if (EMAIL_REGEX.test(scrubbedText)) {
        scrubbedText = scrubbedText.replace(EMAIL_REGEX, "[EMAIL_REDACTED]");
        containsSensitiveData = true;
    }

    // Scrub Phones
    // We execute this carefully to avoid scrubbing version numbers or IDs that look like phones
    // Ideally phone numbers in code/docs should be clear.
    if (PHONE_REGEX.test(scrubbedText)) {
        // Simple heuristic: If it matches a phone regex, redact it. 
        // In production, we might need Named Entity Recognition (NER) for better accuracy.
        scrubbedText = scrubbedText.replace(PHONE_REGEX, "[PHONE_REDACTED]");
        containsSensitiveData = true;
    }
    
    // Scrub Credit Cards (Basic Luhn check is too heavy, just simple pattern)
    if (CREDIT_CARD_REGEX.test(scrubbedText)) {
         scrubbedText = scrubbedText.replace(CREDIT_CARD_REGEX, "[CARD_REDACTED]");
         containsSensitiveData = true;
    }

    // Calculate hash of original (mocked for now)
    const originalHash = "TODO_HASH"; 

    return {
        scrubbedText,
        hygiene: {
            piiScrubbed: true,
            containsSensitiveData,
            originalHash
        }
    };
}
