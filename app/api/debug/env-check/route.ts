import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

export async function GET() {
    try {
        const envCheck = {
            // GitHub / DevOps
            hasGhTokenFactory: !!process.env.GH_TOKEN_AL_APP_FACTORY,
            hasGithubToken: !!process.env.GITHUB_TOKEN,
            hasTemplateUrl: !!process.env.GH_AL_APP_FACTORY_TEMPLATE,
            hasEnterpriseUrl: !!process.env.AUTH_GITHUB_ENTERPRISE_URL,

            // Azure AI Foundry (single source of truth for all AI calls)
            hasAzureOpenAiEndpoint: !!process.env.AZURE_OPENAI_ENDPOINT,
            hasAzureOpenAiKey: !!process.env.AZURE_OPENAI_API_KEY,
            azureOpenAiChatDeployment: process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || 'NOT SET',
            azureOpenAiEmbeddingDeployment: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || 'NOT SET',
            azureOpenAiApiVersion: process.env.AZURE_OPENAI_API_VERSION || 'NOT SET',

            // Per-feature model overrides (optional)
            modelChat: process.env.MODEL_CHAT || '(default)',
            modelIntent: process.env.MODEL_INTENT || '(default)',
            modelAgent: process.env.MODEL_AGENT || '(default)',
            modelAnalysis: process.env.MODEL_ANALYSIS || '(default)',
            modelBcAnalyzer: process.env.MODEL_BC_ANALYZER || '(default)',
            modelCode: process.env.MODEL_CODE || '(default)',

            // Previews
            ghTokenFactoryPreview: process.env.GH_TOKEN_AL_APP_FACTORY
                ? `${process.env.GH_TOKEN_AL_APP_FACTORY.substring(0, 4)}...${process.env.GH_TOKEN_AL_APP_FACTORY.substring(process.env.GH_TOKEN_AL_APP_FACTORY.length - 4)}`
                : 'NOT SET',
            templateUrlPreview: process.env.GH_AL_APP_FACTORY_TEMPLATE || 'NOT SET',
        };

        return NextResponse.json(envCheck);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
