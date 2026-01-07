import { NextRequest, NextResponse } from 'next/server';
import { generateCompletion } from '@/lib/ai-service';
import { getALDeveloperSystemPrompt } from '@/lib/prompts';

/**
 * POST /api/generate
 * 
 * Generates AL code based on the user's prompt and selected AI model.
 * 
 * Request body:
 * {
 *   prompt: string;        // User's description of the extension
 *   model: string;         // Selected AI model (e.g., 'gpt-4o', 'claude-3-5-sonnet', 'azure-openai')
 * }
 * 
 * Response:
 * {
 *   success: boolean;
 *   code: string;         // Generated AL code
 *   error?: string;
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { prompt, model } = body;

    // Validate request
    if (!prompt) {
      return NextResponse.json(
        { success: false, error: 'Prompt is required' },
        { status: 400 }
      );
    }

    if (!model) {
      return NextResponse.json(
        { success: false, error: 'Model is required' },
        { status: 400 }
      );
    }

    // Get the AL developer system prompt
    const systemPrompt = getALDeveloperSystemPrompt();

    // Generate the AL code
    const code = await generateCompletion(
      model,
      [{ role: 'user', content: prompt }],
      systemPrompt
    );

    return NextResponse.json({
      success: true,
      code,
    });
  } catch (error) {
    console.error('Error generating AL code:', error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to generate AL code',
      },
      { status: 500 }
    );
  }
}
