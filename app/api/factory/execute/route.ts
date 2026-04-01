
import { NextResponse } from 'next/server';
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { resolveItems } from '@/features/factory/lib/expression-engine';

export async function POST(req: Request) {
    const denied = await requireTileAccess("factory");
    if (denied) return denied;

    try {
        const body = await req.json();
        // n8n style: array of items as input
        const { nodeType, data: nodeConfig, context = {}, items = [{}] } = body;

        console.log(`Executing node type: ${nodeType} for ${items.length} items`);

        if (!nodeType) {
            return NextResponse.json({ error: 'Node type is required' }, { status: 400 });
        }

        const results = [];

        // Loop over each input item ("Everything is an Array")
        // Items in body are expected to be { json: {}, binary?: {} }
        const resolvedItems = resolveItems(nodeConfig, items, context);

        for (let i = 0; i < resolvedItems.length; i++) {
            const data = resolvedItems[i]; // This is the RESOLVED node config for this item
            const currentItem = items[i];  // This is the RAW item {json, binary}
            let result;

            try {
                switch (nodeType) {
                    case 'http_request':
                        result = await withRetry(() => executeHttpRequest(data));
                        break;
                    case 'ms_business_central':
                        result = await withRetry(() => executeBusinessCentralRequest(data));
                        break;
                    case 'ms_github':
                        result = await withRetry(() => executeGitHubRequest(data));
                        break;
                    case 'ms_teams':
                    case 'ms_outlook':
                    case 'ms_excel':
                        result = await withRetry(() => executeGraphRequest(nodeType, data));
                        break;
                    case 'ms_code':
                        // Special: Code node can return one or multiple items
                        result = await executeCodeNode(data, currentItem, items, context);
                        break;
                    case 'split_in_batches':
                        result = await executeSplitInBatches(data, items, context);
                        break;
                    case 'binary_to_json':
                        result = await executeBinaryToJson(data, currentItem);
                        break;
                    default:
                        result = { error: `Unsupported node type: ${nodeType}` };
                }
            } catch (err: any) {
                result = { error: err.message, status: 'failed' };
            }

            // n8n standard: the result of a node's execution on an item replaces that item
            // or adds to it. For generic nodes, we wrap return as { json: result }.
            // Code node results are already structured.
            if (nodeType === 'ms_code' || nodeType === 'split_in_batches' || nodeType === 'binary_to_json') {
                // If it returned an array of structured items, merge them
                if (Array.isArray(result)) {
                    results.push(...result);
                } else {
                    results.push(result);
                }
            } else {
                results.push({
                    json: result,
                    binary: currentItem.binary || {}
                });
            }
        }

        return NextResponse.json(results);

    } catch (error: any) {
        console.error('Execution error:', error);
        return NextResponse.json({ 
            error: 'Internal Server Error', 
            details: error.message,
            stack: error.stack 
        }, { status: 500 });
    }
}

async function executeHttpRequest(data: any) {
    const { method, url, headers, body } = data;
    
    // Safety check: Prevent calls to localhost or sensitive internal IPs if needed
    // For this dev tool, we allow it.

    const options: RequestInit = {
        method: method || 'GET',
        headers: headers ? JSON.parse(headers) : {},
    };

    if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
        options.body = typeof body === 'string' ? body : JSON.stringify(body);
        
        // Auto-add content type if missing
        if (!options.headers) options.headers = {} as any;
        if (!(options.headers as any)['Content-Type']) {
            (options.headers as any)['Content-Type'] = 'application/json';
        }
    }

    const response = await fetch(url, options);
    
    // Try to parse JSON, fallback to text
    let responseData;
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
        responseData = await response.json();
    } else {
        responseData = await response.text();
    }

    return {
        status: response.status,
        statusText: response.statusText,
        data: responseData,
        headers: Object.fromEntries(response.headers.entries())
    };
}

async function executeGitHubRequest(data: any) {
    const { pat, owner, repo, action, title, body } = data;
    const baseUrl = `https://api.github.com`;
    const headers = {
        'Authorization': `Bearer ${pat}`,
        'Accept': 'application/vnd.github.v3+json',
        'Content-Type': 'application/json'
    };

    let url = '';
    let method = 'GET';
    let payload = null;

    if (action === 'create_issue') {
        url = `${baseUrl}/repos/${owner}/${repo}/issues`;
        method = 'POST';
        payload = { title, body };
    } else if (action === 'get_repo') {
        url = `${baseUrl}/repos/${owner}/${repo}`;
        method = 'GET';
    }

    const response = await fetch(url, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined
    });

    if (!response.ok) {
        throw new Error(`GitHub Error ${response.status}: ${response.statusText}`);
    }

    return await response.json();
}

async function executeGraphRequest(nodeType: string, data: any) {
    const { auth_token, action } = data;
    const baseUrl = `https://graph.microsoft.com/v1.0`;
    const headers = {
        'Authorization': `Bearer ${auth_token}`,
        'Content-Type': 'application/json'
    };

    let url = '';
    let method = 'GET';
    let payload = null;

    // Microsoft Teams Logic
    if (nodeType === 'ms_teams') {
        if (action === 'send_channel_message') {
            const { team_id, channel_id, message } = data;
            url = `${baseUrl}/teams/${team_id}/channels/${channel_id}/messages`;
            method = 'POST';
            payload = {
                body: {
                    content: message
                }
            };
        }
    }

    // Microsoft Outlook Logic
    if (nodeType === 'ms_outlook') {
        if (action === 'send_mail') {
            const { to_recipients, subject, body_content } = data;
            url = `${baseUrl}/me/sendMail`;
            method = 'POST';
            
            // Format recipients
            // "a@b.com; c@d.com" -> [{emailAddress: {address: ...}}]
            const recipients = (to_recipients || '').split(';').map((email: string) => ({
                emailAddress: { address: email.trim() }
            }));

            payload = {
                message: {
                    subject: subject,
                    body: {
                        contentType: "HTML",
                        content: body_content
                    },
                    toRecipients: recipients
                },
                saveToSentItems: "true"
            };
        }
    }

    // Microsoft Excel Logic
    if (nodeType === 'ms_excel') {
        const { drive_id, item_id, worksheet, row_data } = data;
        // Construct prefix: /me/drive/items/{id} or /drives/{id}/items/{id}
        const drivePrefix = drive_id ? `/drives/${drive_id}` : `/me/drive`;
        
        if (action === 'add_row') {
            url = `${baseUrl}${drivePrefix}/items/${item_id}/workbook/worksheets('${worksheet}')/tables/add`;
            // Note: add_row usually requires a Table to exist. If just appending to sheet:
            // .../worksheets('Sheet1')/range(address='A1') ... complex.
            // Using Table 'add' is standard for "Add Row" nodes usually.
            // Let's assume there is a table, or use range write. 
            // n8n often appends. Let's try the simple "UsedRange" append approach if possible, or assume Table.
            // Fallback: This implementation assumes a Table exists.
            
            // Actually, Graph API "row-add" is best done via Table.
            // For MVP, let's assume specific logic:
             url = `${baseUrl}${drivePrefix}/items/${item_id}/workbook/worksheets('${worksheet}')/tables/1/rows/add`; 
             method = 'POST';
             payload = { values: typeof row_data === 'string' ? JSON.parse(row_data) : row_data };
        }
    }

    console.log(`Executing Graph Request: ${method} ${url}`);

    const response = await fetch(url, {
        method,
        headers,
        body: payload ? JSON.stringify(payload) : undefined
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`Graph Error ${response.status}: ${errText}`);
    }

    // 204 No Content handling
    if (response.status === 204 || response.headers.get('content-length') === '0') {
        return { status: 'success', code: 204 };
    }

    return await response.json();
}

/**
 * Basic Retry Wrapper
 */
async function withRetry<T>(fn: () => Promise<T>, retries = 2, delay = 1000): Promise<T> {
    try {
        return await fn();
    } catch (error) {
        if (retries <= 0) throw error;
        console.log(`Retrying... (${retries} left)`);
        await new Promise(resolve => setTimeout(resolve, delay));
        return withRetry(fn, retries - 1, delay * 2);
    }
}

async function executeBusinessCentralRequest(data: any) {
    const { 
        auth_type, username, password, 
        environment, company_id, api_version, 
        entity, operation, record_id, body 
    } = data;

    // 1. Construct Base URL
    // Standard BC SaaS URL: https://api.businesscentral.dynamics.com/v2.0/{tenantId}/{environment}/ODataV4/Company('{companyId}')/{entity}
    // Or API v2.0: https://api.businesscentral.dynamics.com/v2.0/{tenantId}/{environment}/api/v2.0/companies({companyId})/{entity}
    
    // Defaulting to "sandbox" and "common" tenant if not provided (User usually only provides Environment)
    // We might need a Tenant ID field in the Node Registry actually. Adding 'common' for now or extracting from data properly.
    
    const tenant = 'common'; // Or retrieve from settings/data
    // Note: 'common' works for multi-tenant apps, but specific tenant ID is better.
    // Let's assume the user puts the full base URL or we construct it.
    
    // Simplified construction for standard API v2.0
    const baseUrl = `https://api.businesscentral.dynamics.com/v2.0/${tenant}/${environment || 'Sandbox'}/api/${api_version || 'v2.0'}`;
    
    let url = `${baseUrl}`;
    if (company_id) {
        url += `/companies(${company_id})`;
    }
    url += `/${entity}`;
    
    if ((operation === 'GET_ONE' || operation === 'PATCH' || operation === 'DELETE') && record_id) {
        url += `(${record_id})`; // BC syntax: /customers(id)
    }

    // 2. Auth Headers
    const headers: any = {
        'Content-Type': 'application/json'
    };

    if (auth_type === 'basic') {
        const token = Buffer.from(`${username}:${password}`).toString('base64');
        headers['Authorization'] = `Basic ${token}`;
    } else if (auth_type === 'bearer') {
        // 'password' field misused as token holder for simplicity in MVP, or we add 'token' field
        headers['Authorization'] = `Bearer ${password}`; 
    }

    // 3. Method
    let method = 'GET';
    switch (operation) {
        case 'GET_LIST': method = 'GET'; break;
        case 'GET_ONE': method = 'GET'; break;
        case 'CREATE': // POST
        case 'POST': method = 'POST'; break; // Registry used 'POST'
        case 'UPDATE': // PATCH
        case 'PATCH': method = 'PATCH'; headers['If-Match'] = '*'; break; // Simplified concurrency
        case 'DELETE': method = 'DELETE'; headers['If-Match'] = '*'; break;
    }

    const options: RequestInit = {
        method,
        headers,
    };

    if (body && (method === 'POST' || method === 'PATCH')) {
        options.body = typeof body === 'string' ? body : JSON.stringify(body);
    }

    console.log(`Fetching BC: ${method} ${url}`);

    const response = await fetch(url, options);
    
    let responseData;
    try {
        const text = await response.text();
         if (text) responseData = JSON.parse(text);
    } catch (e) {
        responseData = null; // No content 204
    }

    if (!response.ok) {
        throw new Error(`BC Error ${response.status}: ${JSON.stringify(responseData || response.statusText)}`);
    }

    return {
        status: response.status,
        data: responseData
    };
}

/**
 * Handle custom JavaScript execution
 */
async function executeCodeNode(resolvedData: any, currentItem: any, allItems: any[], context: any) {
    const { js_code } = resolvedData;
    
    // We create a sandbox function
    // access via $json, $items, $binary, $context
    // must return an object (json) or an array of objects
    try {
        const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
        const script = new AsyncFunction('$json', '$items', '$binary', '$context', js_code);
        
        const result = await script(
            currentItem.json || currentItem, 
            allItems.map(i => i.json || i),
            currentItem.binary || {},
            context
        );

        // Normalize result to n8n item format
        if (Array.isArray(result)) {
            return result.map(r => ({
                json: r.json || r,
                binary: r.binary || {}
            }));
        } else {
            return {
                json: result?.json || result || {},
                binary: result?.binary || currentItem.binary || {}
            };
        }
    } catch (err: any) {
        throw new Error(`Code Error: ${err.message}`);
    }
}

/**
 * Simple Split In Batches Logic
 */
async function executeSplitInBatches(resolvedData: any, allItems: any[], context: any) {
    const { batch_size } = resolvedData;
    const currentIndex = context.batchIndex || 0; // Usually passed in context by runner
    
    const batch = allItems.slice(currentIndex, currentIndex + batch_size);
    const isDone = currentIndex + batch_size >= allItems.length;

    return {
        json: {
            batch,
            is_done: isDone,
            next_index: isDone ? 0 : currentIndex + batch_size
        }
    };
}

/**
 * Handle Binary to JSON conversion (CSV/JSON/Text)
 */
async function executeBinaryToJson(resolvedData: any, currentItem: any) {
    const { source_key, format } = resolvedData;
    const binaryData = currentItem.binary?.[source_key || 'data'];

    if (!binaryData || !binaryData.data) {
        throw new Error(`Binary property "${source_key || 'data'}" not found or empty.`);
    }

    // Binary data is expected to be Base64
    const buffer = Buffer.from(binaryData.data, 'base64');
    const text = buffer.toString('utf-8');

    if (format === 'json') {
        const json = JSON.parse(text);
        // If it's an array, we produce multiple items
        if (Array.isArray(json)) {
            return json.map(j => ({ json: j, binary: currentItem.binary }));
        }
        return { json, binary: currentItem.binary };
    }

    if (format === 'csv') {
        // Simple CSV parser
        const lines = text.split('\n');
        const headers = lines[0].split(',').map(h => h.trim());
        const results = [];

        for (let i = 1; i < lines.length; i++) {
            if (!lines[i].trim()) continue;
            const values = lines[i].split(',');
            const obj: any = {};
            headers.forEach((header, idx) => {
                obj[header] = values[idx]?.trim();
            });
            results.push({ json: obj, binary: currentItem.binary });
        }
        return results;
    }

    return { json: { text }, binary: currentItem.binary };
}
