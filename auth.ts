import NextAuth from "next-auth"
import MicrosoftEntraID from "next-auth/providers/microsoft-entra-id"
import Credentials from "next-auth/providers/credentials"

// Dev-only: mock session for localhost testing without Entra ID
const skipAuth = process.env.SKIP_AUTH === 'true';

// Test credentials provider for non-production environments
const testProvider = Credentials({
    id: "test-account",
    name: "Test Account",
    credentials: {
        email: { label: "Email", type: "email", placeholder: "test@rsm-nexus.dev" },
        password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
        const testPassword = process.env.TEST_ACCOUNT_PASSWORD;
        if (!testPassword) return null;
        if (credentials?.password !== testPassword) return null;
        return {
            id: "test-user",
            name: "Test User",
            email: (credentials?.email as string) || "test@rsm-nexus.dev",
        };
    },
});

const nextAuth = NextAuth({
    providers: [
        MicrosoftEntraID({
            clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
            clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
            issuer: `https://login.microsoftonline.com/${process.env.AUTH_MICROSOFT_ENTRA_ID_TENANT_ID}/v2.0`,
            authorization: {
                params: {
                    scope: process.env.AUTH_ENTRA_SCOPES
                        || "openid profile email offline_access 499b84ac-1321-427f-aa17-267ca6975798/user_impersonation"
                }
            }
        }),
        // Test account only available when TEST_ACCOUNT_PASSWORD env var is set
        ...(process.env.TEST_ACCOUNT_PASSWORD ? [testProvider] : []),
    ],
    callbacks: {
        async signIn() {
            return true;
        },
        async jwt({ token, account, profile }) {
            if (account) {
                token.accessToken = account.access_token
                // Test account: upsert as admin in DB
                if (account.provider === "test-account") {
                    token.role = "admin";
                    token.accessToken = "test-token";
                    try {
                        const { upsertUser } = await import('./shared/lib/db/workspace-client');
                        const email = (token.email || "test@rsm-nexus.dev") as string;
                        const user = await upsertUser(email, "Test User");
                        token.dbUserId = user.id;
                    } catch (err) {
                        console.warn("[auth] Test account DB sync failed:", (err as Error).message);
                    }
                }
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
                session.accessToken = token.accessToken as string
                session.user.role = (token.role as string) || "viewer"
            }
            return session
        },
        authorized: async ({ auth }) => {
            return !!auth
        },
    },
})

// Mock auth for local testing
const mockSession = {
    user: { name: 'Dev User', email: 'dev@localhost', role: 'admin' },
    accessToken: 'mock-token',
    expires: new Date(Date.now() + 86400000).toISOString(),
};

export const handlers = nextAuth.handlers;
export const signIn = nextAuth.signIn;
export const signOut = nextAuth.signOut;
export const auth = skipAuth
    ? (async () => mockSession) as unknown as typeof nextAuth.auth
    : nextAuth.auth;
