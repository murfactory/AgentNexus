import type { ALObject } from "@/shared/types";

/**
 * Parses AL code and extracts object definitions.
 * 
 * This function scans the AL code for object declarations and creates
 * ALObject entries for each one found.
 * 
 * Supported object types:
 * - table
 * - page
 * - pageextension
 * - tableextension
 * - codeunit
 * - enum
 * 
 * @param code - The AL code to parse
 * @returns Array of ALObject entries extracted from the code
 */
export function parseALCode(code: string): ALObject[] {
  const objects: ALObject[] = [];
  const lines = code.split('\n');
  let currentId = 50000; // Starting ID for AL objects

  // Regex patterns for AL object declarations
  const patterns = [
    { type: "Table" as const, regex: /^table\s+(\d+)\s+["']?([^"'\s]+)["']?/i },
    { type: "Page" as const, regex: /^page\s+(\d+)\s+["']?([^"'\s]+)["']?/i },
    { type: "PageExtension" as const, regex: /^pageextension\s+(\d+)\s+["']?([^"'\s]+)["']?/i },
    { type: "TableExtension" as const, regex: /^tableextension\s+(\d+)\s+["']?([^"'\s]+)["']?/i },
    { type: "Codeunit" as const, regex: /^codeunit\s+(\d+)\s+["']?([^"'\s]+)["']?/i },
    { type: "Enum" as const, regex: /^enum\s+(\d+)\s+["']?([^"'\s]+)["']?/i },
  ];

  for (const line of lines) {
    const trimmedLine = line.trim();
    
    for (const { type, regex } of patterns) {
      const match = trimmedLine.match(regex);
      if (match) {
        const id = parseInt(match[1], 10);
        const name = match[2];
        
        objects.push({
          id: id,
          type: type,
          name: name,
          description: `AL ${type} object`,
        });
        
        break; // Only match one pattern per line
      }
    }
  }

  // If no objects were found but code exists, create a default object
  if (objects.length === 0 && code.trim().length > 0) {
    objects.push({
      id: currentId,
      type: "Table",
      name: "Generated Object",
      description: "Generated AL code",
    });
  }

  return objects;
}
