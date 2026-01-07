import { auth, signOut } from "@/auth";
import { UserMenu } from "@/components/user-menu";

export async function UserBadge() {
    const session = await auth();

    if (!session?.user) return null;

    async function handleSignOut() {
        "use server"
        await signOut();
    }

    return (
        <UserMenu
            user={{
                name: session.user.name,
                email: session.user.email,
                image: session.user.image
            }}
            onSignOut={handleSignOut}
        />
    );
}
