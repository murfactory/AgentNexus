import { auth } from "@/auth";
import { UserMenu } from "@/shared/components/user-menu";
import { handleSignOut } from "@/app/actions";

export async function UserBadge() {
    const session = await auth();

    if (!session?.user) return null;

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
