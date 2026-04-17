import type { Placeholder, PlaceholderType } from "./types";

const VALID_TYPES: PlaceholderType[] = ["text", "markdown", "table"];
const KEY_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export interface ValidationError {
    index: number;
    field: string;
    message: string;
}

/**
 * Validates a Placeholder[] payload.
 * Returns an empty array if valid, or a list of errors.
 */
export function validatePlaceholders(placeholders: unknown): ValidationError[] {
    const errors: ValidationError[] = [];

    if (!Array.isArray(placeholders)) {
        return [{ index: -1, field: "root", message: "placeholders must be an array" }];
    }

    const seenKeys = new Set<string>();

    placeholders.forEach((p, i) => {
        if (typeof p !== "object" || p === null) {
            errors.push({ index: i, field: "root", message: "must be an object" });
            return;
        }
        const ph = p as Partial<Placeholder>;

        if (typeof ph.key !== "string" || !KEY_REGEX.test(ph.key)) {
            errors.push({ index: i, field: "key", message: "must match /^[a-zA-Z_][a-zA-Z0-9_]*$/" });
        } else if (seenKeys.has(ph.key)) {
            errors.push({ index: i, field: "key", message: `duplicate key '${ph.key}'` });
        } else {
            seenKeys.add(ph.key);
        }

        if (typeof ph.label !== "string" || ph.label.trim().length === 0) {
            errors.push({ index: i, field: "label", message: "must be a non-empty string" });
        }

        if (typeof ph.type !== "string" || !VALID_TYPES.includes(ph.type as PlaceholderType)) {
            errors.push({ index: i, field: "type", message: `must be one of ${VALID_TYPES.join(", ")}` });
        }

        if (typeof ph.description !== "string") {
            errors.push({ index: i, field: "description", message: "must be a string (use empty string if unused)" });
        }

        if (ph.type === "table") {
            if (!Array.isArray(ph.columns) || ph.columns.length === 0) {
                errors.push({ index: i, field: "columns", message: "table type requires non-empty columns array" });
            } else {
                ph.columns.forEach((col, ci) => {
                    if (typeof col?.key !== "string" || !KEY_REGEX.test(col.key)) {
                        errors.push({ index: i, field: `columns[${ci}].key`, message: "must match key regex" });
                    }
                    if (typeof col?.label !== "string" || col.label.trim().length === 0) {
                        errors.push({ index: i, field: `columns[${ci}].label`, message: "must be non-empty" });
                    }
                });
            }
        }
    });

    return errors;
}
