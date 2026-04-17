import { UserBadge } from "@/shared/components/user-badge";
import { DiagramDashboard } from "@/features/diagram-generator/components/diagram-dashboard";

export default function DiagramGeneratorPage() {
    return (
        <>
            <UserBadge />
            <DiagramDashboard />
        </>
    );
}
