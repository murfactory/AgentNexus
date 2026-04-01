// features/knowledge/lib/ingestion/code-chunker.ts

interface CodeChunk {
  code: string;
  type: "full_file" | "function" | "class" | "module_header" | "documentation_text";
  signature?: string;
  lineStart: number;
  lineEnd: number;
  language: string;
}

/**
 * Language-aware code chunker.
 * Splits code at function/class boundaries for better semantic search.
 * Always includes a full_file chunk for complete retrieval.
 */
export function chunkCodeFile(
  content: string,
  filename: string
): CodeChunk[] {
  const ext = filename.split(".").pop()?.toLowerCase() || "";
  const language = getLanguage(ext);
  const lines = content.split("\n");
  const chunks: CodeChunk[] = [];

  // Always include full file chunk
  chunks.push({
    code: content,
    type: "full_file",
    signature: `Complete file: ${filename}`,
    lineStart: 1,
    lineEnd: lines.length,
    language,
  });

  // Parse based on language
  const functionChunks = extractFunctions(lines, language, filename);
  chunks.push(...functionChunks);

  return chunks;
}

function getLanguage(ext: string): string {
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    cs: "csharp",
    py: "python",
    json: "json",
    xml: "xml",
    html: "html",
    css: "css",
    yaml: "yaml",
    yml: "yaml",
    md: "markdown",
  };
  return map[ext] || "text";
}

/**
 * Extract function/class/method blocks from code.
 * Uses brace-counting for C-style languages and indentation for Python.
 */
function extractFunctions(
  lines: string[],
  language: string,
  filename: string
): CodeChunk[] {
  if (language === "typescript" || language === "javascript") {
    return extractBraceFunctions(lines, language, [
      /^(export\s+)?(async\s+)?function\s+(\w+)/,
      /^(export\s+)?(const|let|var)\s+(\w+)\s*=\s*(async\s*)?\(/,
      /^(export\s+)?(const|let|var)\s+(\w+)\s*=\s*(async\s+)?function/,
      /^(export\s+)?(abstract\s+)?class\s+(\w+)/,
      /^(export\s+)?interface\s+(\w+)/,
      /^(export\s+)?type\s+(\w+)\s*=/,
    ]);
  }

  if (language === "csharp") {
    return extractBraceFunctions(lines, language, [
      /^\s*(public|private|protected|internal)?\s*(static\s+)?(async\s+)?\w+\s+(\w+)\s*\(/,
      /^\s*(public|private|protected|internal)?\s*(static\s+)?(abstract\s+)?(partial\s+)?class\s+(\w+)/,
      /^\s*(public|private|protected|internal)?\s*interface\s+(\w+)/,
      /^\s*namespace\s+([\w.]+)/,
    ]);
  }

  if (language === "python") {
    return extractPythonFunctions(lines, language);
  }

  return [];
}

/**
 * Brace-counting extraction for C-style languages (TS, JS, C#).
 */
function extractBraceFunctions(
  lines: string[],
  language: string,
  patterns: RegExp[]
): CodeChunk[] {
  const chunks: CodeChunk[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trimStart();
    let matched = false;

    for (const pattern of patterns) {
      const match = trimmed.match(pattern);
      if (match) {
        matched = true;
        const signature = trimmed.slice(0, 120);
        const startLine = i;

        let braceCount = 0;
        let foundOpen = false;
        let j = i;

        while (j < lines.length) {
          for (const ch of lines[j]) {
            if (ch === "{") {
              braceCount++;
              foundOpen = true;
            } else if (ch === "}") {
              braceCount--;
            }
          }
          if (foundOpen && braceCount <= 0) break;
          j++;
        }

        const endLine = Math.min(j, lines.length - 1);
        const code = lines.slice(startLine, endLine + 1).join("\n");

        if (endLine - startLine > 3) {
          const type = /class\s/i.test(signature) ? "class" as const
            : /interface\s/i.test(signature) ? "class" as const
            : "function" as const;

          chunks.push({
            code,
            type,
            signature,
            lineStart: startLine + 1,
            lineEnd: endLine + 1,
            language,
          });
        }

        i = endLine + 1;
        break;
      }
    }

    if (!matched) i++;
  }

  return chunks;
}

/**
 * Indentation-based extraction for Python.
 */
function extractPythonFunctions(
  lines: string[],
  language: string
): CodeChunk[] {
  const chunks: CodeChunk[] = [];
  const defPattern = /^(class|def|async\s+def)\s+(\w+)/;

  let i = 0;
  while (i < lines.length) {
    const match = lines[i].match(defPattern);
    if (match) {
      const startLine = i;
      const baseIndent = lines[i].search(/\S/);
      const signature = lines[i].trim().slice(0, 120);
      i++;

      while (i < lines.length) {
        const line = lines[i];
        if (line.trim() === "") {
          i++;
          continue;
        }
        const indent = line.search(/\S/);
        if (indent <= baseIndent) break;
        i++;
      }

      const endLine = i - 1;
      const code = lines.slice(startLine, endLine + 1).join("\n");

      if (endLine - startLine > 2) {
        const type = match[1] === "class" ? "class" as const : "function" as const;
        chunks.push({
          code,
          type,
          signature,
          lineStart: startLine + 1,
          lineEnd: endLine + 1,
          language,
        });
      }
    } else {
      i++;
    }
  }

  return chunks;
}

/** Languages that should use the code chunker instead of generic text chunking */
export function isCodeFile(filename: string): boolean {
  const codeExts = [".ts", ".tsx", ".js", ".jsx", ".cs", ".py"];
  return codeExts.some((ext) => filename.toLowerCase().endsWith(ext));
}
