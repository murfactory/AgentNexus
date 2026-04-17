import { githubService } from "@/shared/lib/services/github-service";
import { migrateBlueprint } from "./blueprint-migration";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export async function loadBlueprintFromRepo(owner: string, repo: string): Promise<ProposalBlueprint | null> {
    const raw = await githubService.getFileContentSafe(owner, repo, ".al-app-factory/blueprint.json");
    if (!raw) return null;
    let parsed: ProposalBlueprint;
    try {
        parsed = JSON.parse(raw);
    } catch (e) {
        throw new Error(`Ungültiges Blueprint-JSON in ${owner}/${repo}: ${(e as Error).message}`);
    }
    return migrateBlueprint(parsed);
}
