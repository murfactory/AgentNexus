
import NextAuth from "next-auth"
import GitHub from "next-auth/providers/github"
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id"

export const { handlers, auth, signIn, signOut } = NextAuth({
    providers: [
        GitHub({
            clientId: process.env.AUTH_GITHUB_ID,
            clientSecret: process.env.AUTH_GITHUB_SECRET,
            authorization: {
                url: process.env.AUTH_GITHUB_ENTERPRISE_URL
                    ? `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/login/oauth/authorize`
                    : undefined,
                params: { scope: "repo read:user" }
            },
            token: process.env.AUTH_GITHUB_ENTERPRISE_URL
                ? `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/login/oauth/access_token`
                : undefined,
            userinfo: process.env.AUTH_GITHUB_ENTERPRISE_URL
                ? `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/api/v3/user`
                : undefined,
        }),
        MicrosoftEntraID({
            clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
            clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
            issuer: `https://login.microsoftonline.com/${process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID}/v2.0`,
            authorization: {
                params: {
                    scope: "openid profile email offline_access Mail.Send 499b84ac-1321-427f-aa17-267ca6975798/.default" // ADO + Mail Scope
                    // scope: "openid profile email offline_access"
                }
            }
        })
    ],
    callbacks: {
        async signIn({ account, profile }) {
            if (account?.provider === "github" && process.env.GITHUB_ALLOWED_ORG) {
                try {
                    const baseUrl = process.env.AUTH_GITHUB_ENTERPRISE_URL
                        ? `${process.env.AUTH_GITHUB_ENTERPRISE_URL.replace(/\/$/, "")}/api/v3`
                        : "https://api.github.com";



                    // We need to fetch the user's orgs to verify membership
                    const response = await fetch(`${baseUrl}/user/orgs`, {
                        headers: {
                            Authorization: `Bearer ${account.access_token}`,
                            Accept: "application/vnd.github.v3+json",
                        },
                    });

                    if (!response.ok) {
                        console.error("[DEBUG] Failed to fetch orgs:", response.status, response.statusText);
                        return false;
                    }

                    const orgs = await response.json() as { login: string }[];
                    const requiredOrg = process.env.GITHUB_ALLOWED_ORG.toLowerCase();

                    console.log("[DEBUG] User is member of:", orgs.map(o => o.login));
                    console.log("[DEBUG] Required Org (normalized):", requiredOrg);

                    const isMember = orgs.some(org => org.login.toLowerCase() === requiredOrg);

                    if (!isMember) {
                        console.error(`[auth] Access Denied: User is not in ${requiredOrg}`);
                        return false;
                    }
                } catch (error) {
                    console.error("[auth] Error verifying Org membership:", error);
                    return false;
                }
            }
            return true;
        },
        async jwt({ token, account, profile }) {
            if (account) {
                token.accessToken = account.access_token
            }
            if (profile) {
                // DB-based RBAC: upsert user, read role from DB
                try {
                    const { upsertUser } = await import('./lib/db/workspace-client');
                    const email = (profile.email || token.email || "") as string;
                    const name = (profile.name || profile.preferred_username || email) as string;
                    if (email) {
                        const user = await upsertUser(email, name);
                        token.role = user.role;
                        token.dbUserId = user.id;
                    }
                } catch (err) {
                    // Graceful fallback if DB not yet available
                    console.warn("[auth] DB user sync failed (DB may not be set up yet):", (err as Error).message);
                    token.role = token.role || "employee";
                }
            }
            return token
        },
        async session({ session, token }) {
            if (session.user) {
                // @ts-ignore
                session.accessToken = token.accessToken as string
                // @ts-ignore
                session.user.role = token.role || "viewer"
            }
            return session
        },
        authorized: async ({ auth }) => {
            return !!auth
        },
    },
})
