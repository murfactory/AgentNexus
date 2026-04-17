import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { githubService } from '@/shared/lib/services/github-service';
import AdmZip from 'adm-zip';

export const runtime = 'nodejs';

/**
 * Proxies the AL-Go build artifact from GitHub Actions, extracts the .app file
 * and streams it back to the client as a download.
 *
 * Query: owner, repo, runId
 */
export async function GET(req: Request) {
    const denied = await requireTileAccess('al-app-factory');
    if (denied) return denied;

    const { searchParams } = new URL(req.url);
    const owner = searchParams.get('owner');
    const repo = searchParams.get('repo');
    const runIdStr = searchParams.get('runId');
    if (!owner || !repo || !runIdStr) {
        return new Response(JSON.stringify({ error: 'owner, repo, runId required' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const runId = Number(runIdStr);
    if (!Number.isFinite(runId)) {
        return new Response(JSON.stringify({ error: 'runId must be a number' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const zipResult = await githubService.downloadWorkflowArtifactZip(owner, repo, runId);
    if (!zipResult) {
        return new Response(JSON.stringify({ error: 'Artifact not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const zip = new AdmZip(zipResult.data);
    const appEntry = zip.getEntries().find(e => !e.isDirectory && e.entryName.endsWith('.app'));
    if (!appEntry) {
        return new Response(JSON.stringify({ error: '.app file not found in artifact' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
        });
    }

    const buf = appEntry.getData();
    const filename = appEntry.entryName.split('/').pop() || 'app.app';
    // Copy into a dedicated ArrayBuffer so the type is BlobPart-compatible (ArrayBuffer, not ArrayBufferLike).
    const ab = new ArrayBuffer(buf.byteLength);
    new Uint8Array(ab).set(buf);
    const blob = new Blob([ab], { type: 'application/octet-stream' });

    return new Response(blob, {
        headers: {
            'Content-Type': 'application/octet-stream',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Content-Length': blob.size.toString(),
        },
    });
}
