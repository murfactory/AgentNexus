
import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { resolveItems } from '@/features/factory/lib/expression-engine';

const ALLOWED_NODE_TYPES = [
    'http_request', 'ms_business_central', 'ms_github',
    'ms_teams', 'ms_outlook', 'ms_excel',
    'ms_code', 'split_in_batches', 'binary_to_json'
] as const;

type NodeType = typeof ALLOWED_NODE_TYPES[number];

export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await req.json();
        const { nodeType, data: nodeConfig, context = {}, items = [{}] } = body;

        if (!nodeType || !ALLOWED_NODE_TYPES.includes(nodeType)) {
            return NextResponse.json({ error: 'Invalid or missing node type' }, { status: 400 });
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
        }, { status: 500 });
    }
}

/**
 * Validates a URL to prevent SSRF attacks.
 * Blocks localhost, private IPs, link-local, and cloud metadata endpoints.
 */
function validateRequestUrl(url: string): void {
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        throw new Error('Invalid URL');
    }

    const hostname = parsed.hostname.toLowerCase();

    // Block non-HTTP(S) protocols
    if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('Only HTTP and HTTPS protocols are allowed');
    }

    // Block localhost
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]') {
        throw new Error('Requests to localhost are not allowed');
    }

    // Block private/internal IP ranges
    const ipParts = hostname.split('.').map(Number);
    if (ipParts.length === 4 && ipParts.every(p => !isNaN(p))) {
        const [a, b] = ipParts;
        if (
            a === 10 ||                           // 10.0.0.0/8
            (a === 172 && b >= 16 && b <= 31) ||  // 172.16.0.0/12
            (a === 192 && b === 168) ||            // 192.168.0.0/16
            (a === 169 && b === 254) ||            // 169.254.0.0/16 (link-local / cloud metadata)
            a === 0                                // 0.0.0.0/8
        ) {
            throw new Error('Requests to private/internal IP ranges are not allowed');
        }
    }

    // Block common cloud metadata endpoints
    if (hostname === 'metadata.google.internal' || hostname === 'metadata.google.com') {
        throw new Error('Requests to cloud metadata endpoints are not allowed');
    }
}

async function executeHttpRequest(data: any) {
    const { method, url, headers, body } = data;

    validateRequestUrl(url);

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
 * Blocked patterns in user-supplied JavaScript code.
 * Prevents access to filesystem, child processes, network primitives,
 * environment variables, and dynamic code evaluation.
 */
const BLOCKED_CODE_PATTERNS = [
    /\brequire\s*\(/,
    /\bimport\s*\(/,
    /\bprocess\b/,
    /\bglobal\b/,
    /\bglobalThis\b/,
    /\b__dirname\b/,
    /\b__filename\b/,
    /\beval\s*\(/,
    /\bFunction\s*\(/,
    /\bchild_process\b/,
    /\bexecSync\b/,
    /\bexecFile\b/,
    /\bspawnSync\b/,
    /\bfs\b/,
    /\bnet\b/,
    /\bdns\b/,
    /\bhttp\b/,
    /\bhttps\b/,
];

const MAX_CODE_LENGTH = 10_000;
const CODE_EXECUTION_TIMEOUT_MS = 5_000;

function validateUserCode(code: string): void {
    if (!code || typeof code !== 'string') {
        throw new Error('Code must be a non-empty string');
    }
    if (code.length > MAX_CODE_LENGTH) {
        throw new Error(`Code exceeds maximum length of ${MAX_CODE_LENGTH} characters`);
    }
    for (const pattern of BLOCKED_CODE_PATTERNS) {
        if (pattern.test(code)) {
            throw new Error(`Code contains blocked pattern: ${pattern.source}`);
        }
    }
}

/**
 * Handle custom JavaScript execution with restricted sandbox.
 * User code cannot access Node.js built-ins, filesystem, or network.
 */
async function executeCodeNode(resolvedData: any, currentItem: any, allItems: any[], context: any) {
    const { js_code } = resolvedData;

    validateUserCode(js_code);

    try {
        const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
        const script = new AsyncFunction(
            '$json', '$items', '$binary', '$context',
            // Shadow dangerous globals inside the function scope
            `"use strict";
            const process = undefined;
            const require = undefined;
            const global = undefined;
            const globalThis = undefined;
            const fetch = undefined;
            const XMLHttpRequest = undefined;
            ${js_code}`
        );

        const result = await Promise.race([
            script(
                currentItem.json || currentItem,
                allItems.map(i => i.json || i),
                currentItem.binary || {},
                context
            ),
            new Promise((_, reject) =>
                setTimeout(() => reject(new Error('Code execution timed out')), CODE_EXECUTION_TIMEOUT_MS)
            )
        ]);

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
 * RFC 4180-compliant CSV parser.
 * Handles quoted fields, embedded commas, newlines in quotes, and escaped quotes.
 */
function parseCsvText(text: string): string[][] {
    const rows: string[][] = [];
    let row: string[] = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const next = text[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                field += '"';
                i++; // skip escaped quote
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                field += ch;
            }
        } else {
            if (ch === '"' && field.length === 0) {
                inQuotes = true;
            } else if (ch === ',') {
                row.push(field.trim());
                field = '';
            } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
                row.push(field.trim());
                field = '';
                if (row.some(f => f !== '')) rows.push(row);
                row = [];
                if (ch === '\r') i++; // skip \n after \r
            } else {
                field += ch;
            }
        }
    }
    // Last field/row
    row.push(field.trim());
    if (row.some(f => f !== '')) rows.push(row);
    return rows;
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
        const rows = parseCsvText(text);
        if (rows.length === 0) return { json: {}, binary: currentItem.binary };
        const headers = rows[0];
        const results = [];

        for (let i = 1; i < rows.length; i++) {
            const obj: Record<string, string> = {};
            headers.forEach((header, idx) => {
                obj[header] = rows[i][idx] ?? '';
            });
            results.push({ json: obj, binary: currentItem.binary });
        }
        return results;
    }

    return { json: { text }, binary: currentItem.binary };
}
