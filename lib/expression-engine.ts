
// Simple getter implementation to avoid dependency if not present

// Simple getter implementation to support deep paths and array indices
function getValue(obj: any, path: string, defaultValue?: any) {
    if (!path) return obj;
    const keys = path.split('.');
    let current = obj;
    
    for (const key of keys) {
        if (current === undefined || current === null) return defaultValue;
        
        // Handle array access like items[0]
        const arrayMatch = key.match(/^(\w+)\[(\d+)\]$/);
        if (arrayMatch) {
            const [, realKey, indexStr] = arrayMatch;
            const index = parseInt(indexStr, 10);
            current = current[realKey];
            if (current && Array.isArray(current)) {
                current = current[index];
            } else {
                return defaultValue;
            }
        } else {
            current = current[key];
        }
    }
    return current !== undefined ? current : defaultValue;
}

/**
 * Resolves expressions in a string or object using the provided context.
 * n8n style context:
 * - {{ $json.field }} -> current item data
 * - {{ $node["Node Name"].json.field }} -> data from a specific node
 * - {{ $trigger.body.field }} -> original trigger data
 */
export function resolveExpressions(obj: any, context: any): any {
    if (typeof obj === 'string') {
        const regex = /\{\{\s*([\$\w\"\'\.\[\]\_\-]+)\s*\}\}/g;
        
        // Optimization: if the entire string is just one expression, return the actual object type
        const fullMatch = obj.match(/^\{\{\s*([\$\w\"\'\.\[\]\_\-]+)\s*\}\}$/);
        if (fullMatch) {
            const path = fullMatch[1].replace(/^\$/, ''); // Remove leading $ for internal mapping
            return getValue(context, path);
        }

        return obj.replace(regex, (match, path) => {
            const cleanPath = path.replace(/^\$/, ''); // Handle $json -> json
            const val = getValue(context, cleanPath);
            return val !== undefined ? (typeof val === 'object' ? JSON.stringify(val) : String(val)) : '';
        });
    } else if (Array.isArray(obj)) {
        return obj.map(item => resolveExpressions(item, context));
    } else if (typeof obj === 'object' && obj !== null) {
        const result: any = {};
        for (const key in obj) {
            result[key] = resolveExpressions(obj[key], context);
        }
        return result;
    }
    return obj;
}

/**
 * Processes a node's data for multiple items.
 * Each item in the input array will result in a resolved data object.
 * items can be raw objects or n8n-style { json: {}, binary: {} }
 */
export function resolveItems(nodeData: any, items: any[], globalContext: any): any[] {
    return items.map(item => {
        // n8n style handles items as { json: {}, binary: {} }
        // We support both raw objects (legacy/simple) and structured items
        const itemData = item.json || item;
        const itemBinary = item.binary || {};

        const localContext = {
            ...globalContext,
            json: itemData,   // $json refers to the data
            binary: itemBinary, // $binary refers to files
            items: items.map(i => i.json || i), // $items refers to all items in current batch
        };
        return resolveExpressions(nodeData, localContext);
    });
}
