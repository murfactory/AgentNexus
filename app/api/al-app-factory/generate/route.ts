import { NextRequest, NextResponse } from 'next/server';
import { generateCompletion } from '@/shared/lib/ai/ai-service';
import { resolveTileAiConfig } from '@/shared/lib/ai/tile-ai-config';
import { TileAiDisabledError } from '@/shared/lib/ai/errors';
import {
  getALDeveloperSystemPrompt,
  getConsultantSystemPrompt,
  getProposalSystemPrompt,
  getBlueprintRefinementSystemPrompt
} from '@/features/al-app-factory/lib/prompts';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';

/**
 * POST /api/al-app-factory/generate
 *
 * Handles AI interactions for different modes:
 * 1. 'consultant': Chat with the user to gather requirements.
 * 2. 'proposal': Generate a structured JSON technical proposal.
 * 3. 'code': Generate AL code based on the approved proposal.
 */
export async function POST(request: NextRequest) {
  const denied = await requireTileAccess("al-app-factory");
  if (denied) return denied;

  try {
    const body = await request.json();
    const { messages, mode, model, blueprint } = body;

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return NextResponse.json({ error: "messages array is required" }, { status: 400 });
    }
    if (!mode || !['consultant', 'proposal', 'code', 'refine'].includes(mode)) {
      return NextResponse.json({ error: "Invalid mode" }, { status: 400 });
    }

    const tileCfg = await resolveTileAiConfig('al-app-factory');
    if (!tileCfg.enabled) throw new TileAiDisabledError('al-app-factory');
    const effectiveModel = tileCfg.modelIsExplicit ? tileCfg.model : (model ?? tileCfg.model);

    let systemPrompt = '';
    let responseFormat: 'text' | 'json_object' = 'text';

    switch (mode) {
      case 'consultant':
        systemPrompt = getConsultantSystemPrompt();
        break;

      case 'proposal':
        systemPrompt = getProposalSystemPrompt();
        responseFormat = 'json_object';
        break;

      case 'refine':
        systemPrompt = getBlueprintRefinementSystemPrompt(blueprint);
        responseFormat = 'json_object';
        break;

      case 'code':
        systemPrompt = getALDeveloperSystemPrompt();
        // If we have a blueprint, we might want to prepend it to the user's request
        // or rely on the messages containing the context.
        // Best approach: If blueprint is provided, instruct AI to use it.
        if (blueprint) {
          // We inject the blueprint as a system instruction or user message context
          // actually, we can just append a specific system instruction about the blueprint
          systemPrompt += `\n\nActive Blueprint:\n${JSON.stringify(blueprint, null, 2)}`;
        }
        break;

      default:
        // Default to legacy "single prompt code gen" behavior if mode is missing
        systemPrompt = getALDeveloperSystemPrompt();
    }

    // Tile-AI: admin's prompt fully replaces the per-mode prompt when set
    if (tileCfg.systemPrompt) {
      systemPrompt = tileCfg.systemPrompt;
    }

    // Generate the completion
    const completion = await generateCompletion(
      effectiveModel,
      messages,
      systemPrompt,
      responseFormat // backend now supports this
    );

    // Clean JSON if needed (remove markdown)
    let finalData = completion;
    if (responseFormat === 'json_object' || mode === 'refine' || mode === 'proposal') {
      // More robust regex to match content inside ```json ... ``` or just ``` ... ```
      const match = completion.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
      if (match) {
        finalData = match[1].trim();
      } else {
        // If no code blocks, assume the whole text might be JSON (or try to parse it later)
        finalData = completion.replace(/```json|```/g, '').trim();
      }
    }

    return NextResponse.json({
      success: true,
      data: finalData,
    });
  } catch (error: any) {
    if (error instanceof TileAiDisabledError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 423 }
      );
    }
    console.error('Error in generation API:', error);

    const errorMessage = error.message || 'Failed to generate response';

    return NextResponse.json(
      {
        success: false,
        error: errorMessage,
      },
      { status: 500 }
    );
  }
}
