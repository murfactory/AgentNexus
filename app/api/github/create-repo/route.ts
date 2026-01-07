import { NextRequest, NextResponse } from 'next/server';
import { createALRepo, generateRepoName } from '@/lib/github-service';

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

    // Create the repository
    const result = await createALRepo(finalRepoName, code, description);

    return NextResponse.json(result);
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
