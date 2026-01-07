
import NextAuth from "next-auth"
import GitHub from "next-auth/providers/github"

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
        async jwt({ token, account }) {
            if (account) {
                token.accessToken = account.access_token
            }
            return token
        },
        async session({ session, token }) {
            if (session.user) {
                // @ts-ignore // We will fix types in next step or use module augmentation
                session.accessToken = token.accessToken as string
            }
            return session
        },
        authorized: async ({ auth }) => {
            return !!auth
        },
    },
})
