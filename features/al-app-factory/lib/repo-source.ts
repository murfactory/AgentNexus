import { githubService } from "@/shared/lib/services/github-service";

export interface FactoryRepoSummary {
    owner: string;
    name: string;
    fullName: string; // owner/name
    description: string;
    htmlUrl: string;
    pushedAt: string; // ISO
    defaultBranch: string;
    appName?: string;
    publisher?: string;
    version?: string;
}

/** Resolve the GitHub org that hosts the factory apps.
 *  Prefer the explicit env var; otherwise fall back to the org slug derived
 *  from the template URL (e.g. ".../RSM-DS-AL-App-Factory/RSM-AL-App-Template.git" → "RSM-DS-AL-App-Factory").
 *  Returns null when neither source provides an org — caller decides how to handle it. */
export function resolveFactoryOrg(): string | null {
    const explicit = process.env.GH_AL_APP_FACTORY_ORG?.trim();
    if (explicit) return explicit;
    const templateFullName = (process.env.GH_AL_APP_FACTORY_TEMPLATE || "")
        .replace(/^https?:\/\/[^\/]+\//, "")
        .replace(/\.git$/, "");
    const [orgFromTemplate] = templateFullName.split("/");
    return orgFromTemplate || null;
}

/** Single source of repo candidates. Future: multi-org, URL-paste. */
export async function listFactoryRepos(): Promise<FactoryRepoSummary[]> {
    const org = resolveFactoryOrg();
    const templateFullName = (process.env.GH_AL_APP_FACTORY_TEMPLATE || "")
        .replace(/^https?:\/\/[^\/]+\//, "")
        .replace(/\.git$/, "");
    if (!org) throw new Error("Weder GH_AL_APP_FACTORY_ORG noch GH_AL_APP_FACTORY_TEMPLATE ist gesetzt — Factory-Org kann nicht ermittelt werden.");

    const repos = await githubService.listOrgRepos(org);

    const summaries: FactoryRepoSummary[] = [];
    for (const r of repos) {
        if (r.full_name === templateFullName) continue;
        const blueprint = await githubService.getFileContentSafe(r.owner.login, r.name, ".al-app-factory/blueprint.json");
        const appJson = await githubService.getFileContentSafe(r.owner.login, r.name, "app.json");
        if (!blueprint || !appJson) continue;
        let appName: string | undefined, publisher: string | undefined, version: string | undefined;
        try {
            const parsed = JSON.parse(appJson);
            appName = parsed.name; publisher = parsed.publisher; version = parsed.version;
        } catch { /* ignore */ }
        summaries.push({
            owner: r.owner.login,
            name: r.name,
            fullName: r.full_name,
            description: r.description || "",
            htmlUrl: r.html_url,
            pushedAt: r.pushed_at,
            defaultBranch: r.default_branch || "main",
            appName, publisher, version,
        });
    }
    return summaries.sort((a, b) => b.pushedAt.localeCompare(a.pushedAt));
}
