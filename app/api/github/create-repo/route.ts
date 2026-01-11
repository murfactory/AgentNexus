import { NextRequest, NextResponse } from 'next/server';
import { createALRepo, generateRepoName } from '@/lib/github-service';
import { auth } from '@/auth';

/**
 * POST /api/github/create-repo
 * 
 * Creates a GitHub repository with the generated AL code.
 * 
 * Request body:
 * {
 *   code: string;          // Generated AL code
 *   repoName?: string;     // Optional custom repository name
 *   description?: string;  // Optional repository description
 * }
 * 
 * Response:
 * {
 *   success: boolean;
 *   url?: string;         // Repository URL
 *   error?: string;
 * }
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { code, repoName, description } = body;

    // Validate request
    if (!code) {
      return NextResponse.json(
        { success: false, error: 'AL code is required' },
        { status: 400 }
      );
    }

    // Generate repository name if not provided
    const finalRepoName = repoName || generateRepoName('AL Extension');

    const session = await auth();
    if (!session?.accessToken) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: No GitHub Access Token found' },
        { status: 401 }
      );
    }

    // Create the repo using the user's token, strictly within the allowed organization
    const result = await createALRepo(finalRepoName, code, description, {
      token: session.accessToken,
      owner: process.env.GITHUB_ALLOWED_ORG // FORCE creation in this org
    });

    if (!result.success) {
      return NextResponse.json(
        { success: false, error: result.error },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, url: result.url });
  } catch (error) {
    console.error('Error creating GitHub repository:', error);

    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create repository',
      },
      { status: 500 }
    );
  }
}
