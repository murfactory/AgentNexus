import { ALDependency } from "./types";

interface AppJson {
    id: string;
    name: string;
    publisher: string;
    version: string;
    dependencies?: ALDependency[];
}

export function parseAppJson(content: string): { 
    appId: string; 
    appName: string; 
    publisher: string; 
    dependencies: ALDependency[] 
} | null {
    try {
        // Remove potential BOM or whitespace
        const cleanContent = content.trim();
        const json: AppJson = JSON.parse(cleanContent);

        return {
            appId: json.id,
            appName: json.name,
            publisher: json.publisher,
            dependencies: json.dependencies || []
        };
    } catch (e) {
        console.error("Failed to parse app.json", e);
        return null; // Not a valid app.json
    }
}
