
export type NodeInputType = 'string' | 'number' | 'boolean' | 'select' | 'json' | 'credential' | 'array';

export interface NodeInput {
    name: string;
    label: string;
    type: NodeInputType;
    required?: boolean;
    placeholder?: string;
    options?: { label: string; value: string }[]; // For select inputs
    defaultValue?: any;
    description?: string;
    tab?: 'parameters' | 'settings'; // Support for tabs
}

export const COMMON_SETTINGS: NodeInput[] = [
    {
        name: 'batch_size',
        label: 'Batch Size',
        type: 'number',
        defaultValue: 1,
        description: 'How many items to process at once',
        tab: 'settings'
    },
    {
        name: 'retry_on_failure',
        label: 'Retry on Failure',
        type: 'boolean',
        defaultValue: true,
        tab: 'settings'
    },
    {
        name: 'max_retries',
        label: 'Max Retries',
        type: 'select',
        options: [
            { label: '0', value: '0' },
            { label: '1', value: '1' },
            { label: '2', value: '2' },
            { label: '3', value: '3' },
            { label: '5', value: '5' }
        ],
        defaultValue: '2',
        tab: 'settings'
    }
];

export interface NodeOutput {
    name: string;
    type: string; // 'json', 'string', etc.
    description?: string;
}

export interface NodeDefinition {
    type: string;
    label: string;
    description: string;
    icon: string;
    color: string;
    category: 'agent' | 'trigger' | 'action' | 'integration' | 'logic' | 'microsoft';
    inputs: NodeInput[];
    outputs: NodeOutput[];
}

export const NODE_REGISTRY: Record<string, NodeDefinition> = {
    'ms_business_central': {
        type: 'ms_business_central',
        label: 'Business Central',
        description: 'Interact with Dynamics 365 Business Central records.',
        icon: '💼',
        color: 'blue-600',
        category: 'microsoft',
        inputs: [
            {
                name: 'auth_type',
                label: 'Authentication',
                type: 'select',
                options: [
                    { label: 'Basic Auth (Username/PAT)', value: 'basic' },
                    { label: 'OAuth2 (Bearer Token)', value: 'bearer' }
                ],
                defaultValue: 'basic'
            },
            {
                name: 'username',
                label: 'Username',
                type: 'string',
                placeholder: 'User Name',
                required: true // Conditional logic handled in UI usually, simple for now
            },
            {
                name: 'password',
                label: 'Web Service Access Key / Password',
                type: 'string', // Should be 'password' type ideally
                placeholder: 'Access Key...',
                required: true
            },
            {
                name: 'environment',
                label: 'Environment',
                type: 'string',
                defaultValue: 'Sandbox',
                placeholder: 'Production or Sandbox'
            },
            {
                name: 'company_id',
                label: 'Company ID',
                type: 'string',
                placeholder: 'UUID of the Company'
            },
             {
                name: 'api_version',
                label: 'API Version',
                type: 'select',
                options: [
                    { label: 'v2.0', value: 'v2.0' },
                    { label: 'v1.0', value: 'v1.0' }
                ],
                defaultValue: 'v2.0'
            },
            {
                name: 'entity',
                label: 'Entity Name',
                type: 'string',
                placeholder: 'customers, vendors, items...',
                description: 'The API endpoint entity name'
            },
            {
                name: 'operation',
                label: 'Operation',
                type: 'select',
                options: [
                    { label: 'Get All (List)', value: 'GET_LIST' },
                    { label: 'Get One (By ID)', value: 'GET_ONE' },
                    { label: 'Create', value: 'POST' },
                    { label: 'Update', value: 'PATCH' },
                    { label: 'Delete', value: 'DELETE' }
                ],
                defaultValue: 'GET_LIST'
            },
             {
                name: 'record_id',
                label: 'Record ID',
                type: 'string',
                placeholder: 'UUID (required for Get One, Update, Delete)',
                description: 'The SystemId of the record'
            },
            {
                name: 'body',
                label: 'JSON Body',
                type: 'json',
                placeholder: '{ "displayName": "New Customer" }',
                description: 'Payload for Create or Update operations'
            }
        ],
        outputs: [
            { name: 'data', type: 'json', description: 'The response data from Business Central' }
        ]
    },
    'http_request': {
        type: 'http_request', // Mapping 'action' type to more specific http_request if needed, or re-using existing logic
        label: 'HTTP Request',
        description: 'Make a generic HTTP request',
        icon: '🌐',
        color: 'emerald-500',
        category: 'integration',
        inputs: [
            {
                name: 'method',
                label: 'Method',
                type: 'select',
                options: [
                    { label: 'GET', value: 'GET' },
                    { label: 'POST', value: 'POST' },
                    { label: 'PUT', value: 'PUT' },
                    { label: 'DELETE', value: 'DELETE' }
                ],
                defaultValue: 'GET'
            },
            {
                name: 'url',
                label: 'URL',
                type: 'string',
                placeholder: 'https://api.example.com/data',
                required: true
            },
            {
                name: 'headers',
                label: 'Headers',
                type: 'json',
                placeholder: '{ "Content-Type": "application/json" }',
                defaultValue: '{}'
            },
            {
                name: 'body',
                label: 'Body',
                type: 'json',
                placeholder: '{ "key": "value" }'
            }
        ],
         outputs: [
            { name: 'data', type: 'json', description: 'Response JSON' },
            { name: 'status', type: 'number', description: 'HTTP Status Code' }
        ]
    },
    'ms_devops': {
        type: 'ms_devops',
        label: 'Azure DevOps',
        description: 'Manage Work Items.',
        icon: '🚀',
        color: 'blue-500',
        category: 'microsoft',
        inputs: [
             {
                name: 'pat',
                label: 'Personal Access Token',
                type: 'string',
                placeholder: 'PAT...'
            },
            {
                name: 'organization',
                label: 'Organization',
                type: 'string',
                placeholder: 'my-org'
            },
            {
                name: 'project',
                label: 'Project',
                type: 'string',
                placeholder: 'my-project'
            },
            {
                name: 'operation',
                label: 'Operation',
                type: 'select',
                options: [
                    { label: 'Create Work Item', value: 'create_work_item' },
                    { label: 'Get Work Item', value: 'get_work_item' }
                ],
                defaultValue: 'create_work_item'
            },
            {
                name: 'workItemType',
                label: 'Work Item Type',
                type: 'select',
                options: [
                    { label: 'Bug', value: 'Bug' },
                    { label: 'Task', value: 'Task' },
                    { label: 'User Story', value: 'User Story' }
                ],
                defaultValue: 'Bug'
            },
            {
                name: 'title',
                label: 'Title',
                type: 'string',
                placeholder: 'New Bug Title'
            }
        ],
        outputs: [
             { name: 'id', type: 'number', description: 'Work Item ID' }
        ]
    },
    'ms_teams': {
        type: 'ms_teams',
        label: 'Microsoft Teams',
        description: 'Post messages to channels or chats.',
        icon: '🟣',
        color: 'purple-500',
        category: 'microsoft',
        inputs: [
            {
                name: 'auth_token',
                label: 'Graph Access Token',
                type: 'credential', // Utilizing 'credential' type might need UI update, fallback to string for now if needed or check PropertiesPanel handle
                description: 'Bearer token with Teamwork.Migrate.All or similar permissions',
                required: true,
                defaultValue: '' 
            },
            {
                name: 'action',
                label: 'Action',
                type: 'select',
                options: [
                    { label: 'Send Message to Channel', value: 'send_channel_message' },
                     // Add more as needed
                ],
                defaultValue: 'send_channel_message'
            },
            {
                name: 'team_id',
                label: 'Team ID',
                type: 'string',
                placeholder: 'UUID of the Team',
                required: true
            },
            {
                name: 'channel_id',
                label: 'Channel ID',
                type: 'string',
                placeholder: 'UUID of the Channel',
                required: true
            },
            {
                name: 'message',
                label: 'Message Content',
                type: 'string', // or 'json' for complex adaptive cards
                placeholder: 'Hello from AgentFactory!',
                required: true
            }
        ],
        outputs: [
             { name: 'id', type: 'string', description: 'Message ID' }
        ]
    },
    'ms_outlook': {
        type: 'ms_outlook',
        label: 'Outlook Mail',
        description: 'Send and read emails.',
        icon: '📧',
        color: 'blue-400',
        category: 'microsoft',
        inputs: [
            {
                name: 'auth_token',
                label: 'Graph Access Token',
                type: 'string', // Using string for now to ensure compatibility
                placeholder: 'Bearer ...',
                required: true
            },
            {
                name: 'action',
                label: 'Action',
                type: 'select',
                options: [
                    { label: 'Send Email', value: 'send_mail' }
                ],
                defaultValue: 'send_mail'
            },
            {
                name: 'to_recipients',
                label: 'To (Emails)',
                type: 'string',
                placeholder: 'jonas@example.com; other@example.com',
                required: true
            },
            {
                name: 'subject',
                label: 'Subject',
                type: 'string',
                placeholder: 'Automated Alert',
                required: true
            },
            {
                name: 'body_content',
                label: 'Body (HTML)',
                type: 'string',
                placeholder: '<h1>Hello</h1><p>...</p>'
            }
        ],
        outputs: [
             { name: 'status', type: 'string', description: 'Sent status' }
        ]
    },
    'ms_excel': {
        type: 'ms_excel',
        label: 'Excel Online',
        description: 'Read and write to Excel workbooks.',
        icon: '🟩',
        color: 'green-600',
        category: 'microsoft',
        inputs: [
            {
                name: 'auth_token',
                label: 'Graph Access Token',
                type: 'string',
                required: true
            },
            {
                name: 'drive_id',
                label: 'Drive ID',
                type: 'string',
                placeholder: 'Leave empty for default OneDrive, or specify SharePoint Drive ID'
            },
            {
                name: 'item_id',
                label: 'File ID',
                type: 'string',
                placeholder: 'UUID of the Excel file',
                required: true
            },
            {
                name: 'worksheet',
                label: 'Worksheet Name',
                type: 'string',
                placeholder: 'Sheet1',
                defaultValue: 'Sheet1'
            },
            {
                name: 'action',
                label: 'Action',
                type: 'select',
                options: [
                    { label: 'Add Row (Append)', value: 'add_row' },
                    { label: 'Get Used Range', value: 'get_range' }
                ],
                defaultValue: 'add_row'
            },
             {
                name: 'row_data',
                label: 'Row Data (JSON Array)',
                type: 'json',
                placeholder: '[ ["Value1", "Value2"] ]',
                description: 'Array of arrays for rows'
            }
        ],
        outputs: [
             { name: 'data', type: 'json' }
        ]
    },
    'ms_github': {
        type: 'ms_github',
        label: 'GitHub',
        description: 'Automation for GitHub repositories.',
        icon: '🐙',
        color: 'slate-500',
        category: 'microsoft',
        inputs: [
             {
                name: 'pat',
                label: 'Personal Access Token',
                type: 'string',
                required: true
            },
            {
                name: 'owner',
                label: 'Repository Owner',
                type: 'string',
                placeholder: 'rsm-solution-nexus'
            },
            {
                name: 'repo',
                label: 'Repository Name',
                type: 'string',
                placeholder: 'factory'
            },
             {
                name: 'action',
                label: 'Action',
                type: 'select',
                options: [
                    { label: 'Create Issue', value: 'create_issue' },
                    { label: 'Get Repository', value: 'get_repo' }
                ],
                defaultValue: 'create_issue'
            },
            {
                name: 'title',
                label: 'Issue Title',
                type: 'string',
                placeholder: 'Bug Report'
            },
            {
                name: 'body',
                label: 'Issue Body',
                type: 'string',
                placeholder: 'Description...'
            }
        ],
        outputs: [
             { name: 'issue_url', type: 'string' }
        ]
    },
    'ms_code': {
        type: 'ms_code',
        label: 'Code Node',
        description: 'Execute custom JavaScript code.',
        icon: '💻',
        color: 'amber-500',
        category: 'logic',
        inputs: [
            {
                name: 'js_code',
                label: 'JavaScript Code',
                type: 'json', // Using json type for large text area
                placeholder: 'return { ...$json, newField: "value" };',
                defaultValue: '// access item via $json\nreturn $json;',
                description: 'Custom script. Must return an object or array of objects.'
            }
        ],
        outputs: [
            { name: 'data', type: 'json' }
        ]
    },
    'split_in_batches': {
        type: 'split_in_batches',
        label: 'Split In Batches',
        description: 'Split an array into smaller chunks for batching.',
        icon: '✂️',
        color: 'rose-500',
        category: 'logic',
        inputs: [
            {
                name: 'batch_size',
                label: 'Batch Size',
                type: 'number',
                defaultValue: 10,
                required: true
            }
        ],
        outputs: [
            { name: 'batch', type: 'json', description: 'The current chunk of items' },
            { name: 'is_done', type: 'boolean', description: 'True if no more items' }
        ]
    },
    'binary_to_json': {
        type: 'binary_to_json',
        label: 'Binary to JSON',
        description: 'Convert binary data (like CSV/JSON file) to JSON objects.',
        icon: '📄',
        color: 'indigo-500',
        category: 'logic',
        inputs: [
            {
                name: 'source_key',
                label: 'Binary Property',
                type: 'string',
                defaultValue: 'data',
                description: 'The key in $binary where the file meta is located'
            },
            {
                name: 'format',
                label: 'Source Format',
                type: 'select',
                options: [
                    { label: 'JSON', value: 'json' },
                    { label: 'CSV', value: 'csv' }
                ],
                defaultValue: 'json'
            }
        ],
        outputs: [
            { name: 'data', type: 'json' }
        ]
    },
    'webhook': {
        type: 'webhook',
        label: 'Webhook',
        description: 'Starts the workflow when a URL is called.',
        icon: '⚡',
        color: 'amber-500',
        category: 'trigger',
        inputs: [
            {
                name: 'method',
                label: 'HTTP Method',
                type: 'select',
                options: [
                    { label: 'GET', value: 'GET' },
                    { label: 'POST', value: 'POST' }
                ],
                defaultValue: 'POST'
            },
            {
                name: 'path',
                label: 'Path',
                type: 'string',
                placeholder: 'my-webhook',
                defaultValue: 'webhook-1'
            }
        ],
        outputs: [
            { name: 'body', type: 'json' }
        ]
    },
    'schedule': {
        type: 'schedule',
        label: 'Schedule',
        description: 'Triggers the workflow at specific times.',
        icon: '⏰',
        color: 'amber-500',
        category: 'trigger',
        inputs: [
            {
                name: 'interval',
                label: 'Trigger Interval',
                type: 'select',
                options: [
                    { label: 'Every Minute', value: 'minute' },
                    { label: 'Every Hour', value: 'hour' },
                    { label: 'Every Day', value: 'day' },
                    { label: 'Custom Cron', value: 'cron' }
                ],
                defaultValue: 'day'
            },
            {
                name: 'cron',
                label: 'Cron Expression',
                type: 'string',
                placeholder: '0 9 * * 1-5'
            }
        ],
        outputs: [
            { name: 'timestamp', type: 'string' }
        ]
    },
    'ms_teams_trigger': {
        type: 'ms_teams_trigger',
        label: 'Teams Event',
        description: 'Triggers on Microsoft Teams events.',
        icon: '🟣',
        color: 'purple-500',
        category: 'trigger',
        inputs: [
             {
                name: 'event_type',
                label: 'Event',
                type: 'select',
                options: [
                    { label: 'New Channel Message', value: 'new_channel_message' },
                    { label: 'New Chat Message', value: 'new_chat_message' }
                ],
                defaultValue: 'new_channel_message'
            },
            {
                name: 'team_id',
                label: 'Team ID',
                type: 'string',
                placeholder: 'Team UUID'
            },
            {
                name: 'channel_id',
                label: 'Channel ID',
                type: 'string',
                placeholder: 'Channel UUID'
            }
        ],
        outputs: [
            { name: 'message', type: 'json' }
        ]
    },
    'ms_outlook_trigger': {
        type: 'ms_outlook_trigger',
        label: 'Outlook Event',
        description: 'Triggers on new emails.',
        icon: '📧',
        color: 'blue-400',
        category: 'trigger',
        inputs: [
             {
                name: 'folder',
                label: 'Folder',
                type: 'string',
                defaultValue: 'Inbox'
            },
            {
                name: 'only_unread',
                label: 'Only Unread',
                type: 'boolean',
                defaultValue: true
            },
             {
                name: 'has_attachments',
                label: 'Has Attachments',
                type: 'boolean',
                defaultValue: false
            }
        ],
        outputs: [
            { name: 'email', type: 'json' }
        ]
    },
    'devops_workitem_changed': {
        type: 'devops_workitem_changed',
        label: 'DevOps Trigger',
        description: 'Triggers when a Work Item is created or updated.',
        icon: '🚀',
        color: 'blue-500',
        category: 'trigger',
        inputs: [
            {
                name: 'organization',
                label: 'Organization',
                type: 'string',
                placeholder: 'my-org',
                required: true
            },
            {
                name: 'project',
                label: 'Project',
                type: 'string',
                placeholder: 'my-project',
                required: true
            },
            {
                name: 'event',
                label: 'Event Type',
                type: 'select',
                options: [
                    { label: 'Work Item Created', value: 'workitem.created' },
                    { label: 'Work Item Updated', value: 'workitem.updated' }
                ],
                defaultValue: 'workitem.created'
            }
        ],
        outputs: [
            { name: 'work_item', type: 'json' }
        ]
    },
    'bc_record_changed': {
        type: 'bc_record_changed',
        label: 'BC Trigger',
        description: 'Triggers when a Business Central record changes.',
        icon: '💼',
        color: 'blue-600',
        category: 'trigger',
        inputs: [
            {
                name: 'environment',
                label: 'Environment',
                type: 'string',
                defaultValue: 'Sandbox'
            },
             {
                name: 'company_id',
                label: 'Company ID',
                type: 'string'
            },
            {
                name: 'entity',
                label: 'Entity',
                type: 'string',
                placeholder: 'customers',
                required: true
            }
        ],
        outputs: [
            { name: 'record', type: 'json' }
        ]
    },
    'github_push': {
        type: 'github_push',
        label: 'GitHub Trigger',
        description: 'Triggers on git push or PR events.',
        icon: '🐙',
        color: 'slate-500',
        category: 'trigger',
        inputs: [
            {
                name: 'owner',
                label: 'Owner',
                type: 'string'
            },
            {
                name: 'repo',
                label: 'Repository',
                type: 'string',
                required: true
            },
            {
                name: 'events',
                label: 'Events',
                type: 'string', // Should be multi-select ideally
                placeholder: 'push, pull_request',
                defaultValue: 'push'
            }
        ],
        outputs: [
            { name: 'payload', type: 'json' }
        ]
    }
};

export function getNodeDefinition(type: string): NodeDefinition | null {
    return NODE_REGISTRY[type] || null;
}
