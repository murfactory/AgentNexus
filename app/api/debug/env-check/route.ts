import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET() {
    try {
        const envCheck = {
            hasGhTokenFactory: !!process.env.GH_TOKEN_AL_APP_FACTORY,
            hasGithubToken: !!process.env.GITHUB_TOKEN,
            hasTemplateUrl: !!process.env.GH_AL_APP_FACTORY_TEMPLATE,
            hasEnterpriseUrl: !!process.env.AUTH_GITHUB_ENTERPRISE_URL,
            hasOpenAiKey: !!process.env.OPENAI_API_KEY,
            hasOpenAiBaseUrl: !!process.env.OPENAI_BASE_URL,
            
            // Claude / Z.ai Claude Code
            useClaudeCode: process.env.USE_CLAUDE_CODE,
            hasAnthropicToken: !!process.env.ANTHROPIC_AUTH_TOKEN,
            anthropicBaseUrl: process.env.ANTHROPIC_BASE_URL,
            
            // Previews
            ghTokenFactoryPreview: process.env.GH_TOKEN_AL_APP_FACTORY 
                ? `${process.env.GH_TOKEN_AL_APP_FACTORY.substring(0, 4)}...${process.env.GH_TOKEN_AL_APP_FACTORY.substring(process.env.GH_TOKEN_AL_APP_FACTORY.length - 4)}` 
                : 'NOT SET',
            anthropicTokenPreview: process.env.ANTHROPIC_AUTH_TOKEN
                ? `${process.env.ANTHROPIC_AUTH_TOKEN.substring(0, 4)}...${process.env.ANTHROPIC_AUTH_TOKEN.substring(process.env.ANTHROPIC_AUTH_TOKEN.length - 4)}` 
                : 'NOT SET',
            openAiBaseUrlPreview: process.env.OPENAI_BASE_URL || 'NOT SET',
            anthropicBaseUrlPreview: process.env.ANTHROPIC_BASE_URL || 'NOT SET',
            templateUrlPreview: process.env.GH_AL_APP_FACTORY_TEMPLATE || 'NOT SET',
        };

        return NextResponse.json(envCheck);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
