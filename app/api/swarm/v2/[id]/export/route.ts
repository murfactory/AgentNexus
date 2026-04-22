import { NextRequest, NextResponse } from 'next/server';
import AdmZip from 'adm-zip';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { getSwarmFullStateV2 } from '@/shared/lib/db/swarm-v2-client';
import { getFileTree, getFileContent } from '@/shared/lib/git/swarm-git-service';

export const runtime = 'nodejs';

/**
 * GET /api/swarm/v2/[id]/export
 * Returns a ZIP containing:
 * - README.md — mission, summary, cost, agents
 * - messages.json — full chat history
 * - tasks.json — tasks with results
 * - executions.json — code execution history
 * - files/* — all files from the swarm git branch (if configured)
 */
export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireTileAccess('factory');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: swarmId } = await params;

    const state = await getSwarmFullStateV2(swarmId);
    if (!state) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    if (state.workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { workspace, agents, tasks, messages, channels, executions } = state;

    const zip = new AdmZip();

    // --- README ---
    const readme = buildReadme(workspace, agents, tasks, executions);
    zip.addFile('README.md', Buffer.from(readme, 'utf8'));

    // --- Structured data ---
    zip.addFile(
        'messages.json',
        Buffer.from(JSON.stringify(messages, null, 2), 'utf8'),
    );
    zip.addFile(
        'tasks.json',
        Buffer.from(JSON.stringify(tasks, null, 2), 'utf8'),
    );
    zip.addFile(
        'executions.json',
        Buffer.from(JSON.stringify(executions, null, 2), 'utf8'),
    );
    zip.addFile(
        'channels.json',
        Buffer.from(JSON.stringify(channels, null, 2), 'utf8'),
    );
    zip.addFile(
        'agents.json',
        Buffer.from(JSON.stringify(agents, null, 2), 'utf8'),
    );

    // --- Git branch files ---
    if (workspace.git_repo_path && workspace.git_branch) {
        try {
            const files = await getFileTree(
                workspace.git_repo_path,
                workspace.git_branch,
            );
            for (const filePath of files) {
                try {
                    const content = await getFileContent(
                        workspace.git_repo_path,
                        workspace.git_branch,
                        filePath,
                    );
                    zip.addFile(
                        `files/${filePath}`,
                        Buffer.from(content, 'utf8'),
                    );
                } catch (err) {
                    console.warn(`[export] Failed to read ${filePath}:`, err);
                }
            }
        } catch (err) {
            console.warn('[export] Failed to list git files:', err);
        }
    }

    // --- Build response ---
    const buffer = zip.toBuffer();
    const safeName = (workspace.name || `swarm-${swarmId}`)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .slice(0, 80);

    return new NextResponse(buffer, {
        headers: {
            'Content-Type': 'application/zip',
            'Content-Disposition': `attachment; filename="${safeName}.zip"`,
            'Content-Length': String(buffer.length),
        },
    });
}

function buildReadme(
    workspace: any,
    agents: any[],
    tasks: any[],
    executions: any[],
): string {
    const lines: string[] = [];

    lines.push(`# ${workspace.name}`);
    lines.push('');
    lines.push(`**Status:** ${workspace.status}`);
    lines.push(`**Created:** ${workspace.created_at}`);
    if (workspace.finished_at) {
        lines.push(`**Finished:** ${workspace.finished_at}`);
    }
    lines.push(`**Effort level:** ${workspace.effort_level}`);
    lines.push(
        `**Total cost:** €${(workspace.total_execution_cost_eur || 0).toFixed(4)}`,
    );
    if (workspace.git_branch) {
        lines.push(`**Git branch:** ${workspace.git_branch}`);
    }

    lines.push('');
    lines.push('## Mission');
    lines.push('');
    lines.push(workspace.mission);

    if (workspace.result_summary) {
        lines.push('');
        lines.push('## Result Summary');
        lines.push('');
        lines.push(workspace.result_summary);
    }

    lines.push('');
    lines.push('## Agents');
    lines.push('');
    for (const agent of agents) {
        lines.push(
            `- **${agent.agent_name}** (${agent.role_name ?? agent.role_id}) — ${agent.status}, ${agent.runtime_seconds}s runtime`,
        );
    }

    if (tasks.length > 0) {
        lines.push('');
        lines.push('## Tasks');
        lines.push('');
        for (const task of tasks) {
            lines.push(`### ${task.title} [${task.status}]`);
            if (task.description) {
                lines.push('');
                lines.push(task.description);
            }
            if (task.result) {
                lines.push('');
                lines.push('**Result:**');
                lines.push('');
                lines.push(task.result);
            }
            lines.push('');
        }
    }

    if (executions.length > 0) {
        lines.push('');
        lines.push('## Code Executions');
        lines.push('');
        lines.push(
            `${executions.length} execution(s) — see \`executions.json\` for stdout/stderr.`,
        );
    }

    lines.push('');
    lines.push('---');
    lines.push(
        '_Exported from RSM Nexus Swarm Command Center. `files/` contains the final state of the git branch._',
    );

    return lines.join('\n');
}
