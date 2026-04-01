import NextAuth from "next-auth"
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id"

export const { handlers, auth, signIn, signOut } = NextAuth({
    providers: [
        MicrosoftEntraID({
            clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
            clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
            issuer: `https://login.microsoftonline.com/${process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID}/v2.0`,
            authorization: {
                params: {
                    scope: process.env.AUTH_ENTRA_SCOPES
                        || "openid profile email offline_access"
                }
            }
        })
    ],
    callbacks: {
        async signIn() {
            return true;
        },
        async jwt({ token, account, profile }) {
            if (account) {
                token.accessToken = account.access_token
            }
            if (profile) {
                // DB-based RBAC: upsert user, read role from DB
                try {
                    const { upsertUser } = await import('./shared/lib/db/workspace-client');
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
