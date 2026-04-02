import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
import { DEFAULT_CLAUDE_MODEL, MAX_TOKENS_CLAUDE_CODE } from '@/shared/config/defaults';

/**
 * Claude Code CLI Service
 * Executes Claude Code CLI to generate AL code based on a blueprint
 */

export interface ClaudeCodeOptions {
    prompt: string;
    outputDir: string;
    model?: string; // e.g., "claude-sonnet-4.5"
    apiKey?: string;
}

export interface ClaudeCodeResult {
    success: boolean;
    files?: Array<{ path: string; content: string }>;
    error?: string;
    logs: string[];
}

/**
 * Execute Claude Code CLI to generate code
 * 
 * This uses the `claude` CLI tool which must be installed separately.
 * Installation: https://docs.anthropic.com/claude/docs/claude-code
 * 
 * For now, we'll use a Node.js-based approach that calls the Anthropic API directly
 * since the official CLI might not be available yet.
 */
export async function executeClaudeCode(options: ClaudeCodeOptions): Promise<ClaudeCodeResult> {
    const logs: string[] = [];
    
    try {
        // Support both Anthropic and Z.ai endpoints
        const apiKey = options.apiKey || 
                      process.env.ANTHROPIC_AUTH_TOKEN || 
                      process.env.ANTHROPIC_API_KEY || 
                      process.env.AZURE_OPENAI_API_KEY;
        
        const baseUrl = process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com';
        
        if (!apiKey) {
            return {
                success: false,
                error: 'No API key provided. Set ANTHROPIC_AUTH_TOKEN, ANTHROPIC_API_KEY, or AZURE_OPENAI_API_KEY.',
                logs
            };
        }

        // Standardize model name for Z.ai mapping
        // Z.ai maps these to GLM models. If we pass something else, the proxy might 404.
        let model = options.model || DEFAULT_CLAUDE_MODEL;
        if (!model.toLowerCase().includes('claude')) {
            logs.push(`Non-Claude model detected (${model}). Defaulting to ${DEFAULT_CLAUDE_MODEL} for Z.ai compatibility.`);
            model = DEFAULT_CLAUDE_MODEL;
        }

        logs.push('Initializing Claude Code generation...');
        logs.push(`Actual Model: ${model}`);
        logs.push(`API Endpoint: ${baseUrl}`);
        logs.push(`Output directory: ${options.outputDir}`);

        // Create output directory if it doesn't exist
        if (!fs.existsSync(options.outputDir)) {
            fs.mkdirSync(options.outputDir, { recursive: true });
        }

        // Use Anthropic-compatible API (works with both Anthropic and Z.ai)
        // Some proxies might not need /v1/messages if the baseUrl already includes it, 
        // but standard Anthropic SDK structure is baseUrl + /v1/messages
        const endpoint = baseUrl.endsWith('/v1/messages') ? baseUrl : `${baseUrl.replace(/\/$/, '')}/v1/messages`;
        
        logs.push(`Calling ${endpoint}...`);
        
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-api-key': apiKey,
                'anthropic-version': '2023-06-01'
            },
            body: JSON.stringify({
                model: model,
                max_tokens: MAX_TOKENS_CLAUDE_CODE,
                messages: [{
                    role: 'user',
                    content: options.prompt
                }]
            })
        });

        if (!response.ok) {
            const errorText = await response.text();
            logs.push(`API Error: ${response.status}`);
            console.error('Claude API Full Error:', errorText);
            return {
                success: false,
                error: `Claude API error: ${response.status} - ${errorText.substring(0, 500)}`,
                logs
            };
        }

        const data = await response.json();
        
        if (!data.content || !data.content[0] || !data.content[0].text) {
             logs.push('Error: Invalid response format from API');
             return {
                 success: false,
                 error: 'Invalid response format from Claude API',
                 logs
             };
        }

        const generatedContent = data.content[0].text;

        logs.push('Code generated successfully');
        logs.push(`Response length: ${generatedContent.length} characters`);

        // Parse the generated content to extract files
        const files = parseGeneratedCode(generatedContent, options.outputDir);

        logs.push(`Extracted ${files.length} files from response`);

        return {
            success: true,
            files,
            logs
        };

    } catch (error: any) {
        logs.push(`Exception: ${error.message}`);
        console.error('Claude Service Exception:', error);
        return {
            success: false,
            error: error.message,
            logs
        };
    }
}


/**
 * Parse generated code into file structures
 * This is a helper function that extracts code blocks from Claude's response
 */
function parseGeneratedCode(content: string, outputDir: string): Array<{ path: string; content: string }> {
    const files: Array<{ path: string; content: string }> = [];
    
    // Look for code blocks with file paths
    // Format: ```al:path/to/file.al
    const fileBlockRegex = /```(?:al)?:([^\n]+)\n([\s\S]*?)```/g;
    let match;

    while ((match = fileBlockRegex.exec(content)) !== null) {
        const filePath = match[1].trim();
        const fileContent = match[2];
        
        files.push({
            path: filePath,
            content: fileContent
        });
    }

    // If no structured blocks found, try to extract generic code blocks
    if (files.length === 0) {
        const genericBlockRegex = /```al\n([\s\S]*?)```/g;
        let index = 0;
        
        while ((match = genericBlockRegex.exec(content)) !== null) {
            files.push({
                path: `generated_${index}.al`,
                content: match[1]
            });
            index++;
        }
    }

    return files;
}

/**
 * Alternative: Use local Claude CLI if installed
 * This would be the preferred method once Claude Code CLI is officially released
 */
export async function executeClaudeCodeCLI(options: ClaudeCodeOptions): Promise<ClaudeCodeResult> {
    return new Promise((resolve) => {
        const logs: string[] = [];
        
        // Check if claude CLI is available
        const claude = spawn('claude', ['code', '--help']);
        
        claude.on('error', (error) => {
            resolve({
                success: false,
                error: 'Claude CLI not found. Please install it first or use API-based generation.',
                logs
            });
        });

        claude.on('close', (code) => {
            if (code === 0) {
                // CLI is available, proceed with actual generation
                // This is a placeholder for the actual implementation
                resolve({
                    success: false,
                    error: 'Claude CLI integration not yet implemented. Using API fallback.',
                    logs
                });
            } else {
                resolve({
                    success: false,
                    error: 'Claude CLI not available',
                    logs
                });
            }
        });
    });
}
