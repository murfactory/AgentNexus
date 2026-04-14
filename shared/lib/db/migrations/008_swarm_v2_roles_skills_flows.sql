-- =============================================
-- 008: Swarm V2 — Roles, Skills, Flows & ACI
-- User-definable agent roles, reusable skill snippets,
-- flow templates, communication channels, code execution,
-- and schema extensions for iteration/spawning/effort
-- =============================================

-- =============================================
-- PART 1: NEW TABLES
-- =============================================

-- 1. SwarmAgentRoles — User-definable agent roles
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmAgentRoles') AND type = 'U')
BEGIN
    CREATE TABLE SwarmAgentRoles (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(100) NOT NULL,
        description NVARCHAR(MAX),
        system_prompt NVARCHAR(MAX),
        tool_ids NVARCHAR(MAX),
        icon_url NVARCHAR(500),
        icon_emoji NVARCHAR(10),
        color NVARCHAR(50),
        gradient NVARCHAR(200),
        permissions NVARCHAR(MAX),
        is_system BIT DEFAULT 0,
        is_published BIT DEFAULT 0,
        created_by NVARCHAR(255),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 2. SwarmAgentSkills — Reusable skill snippets
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmAgentSkills') AND type = 'U')
BEGIN
    CREATE TABLE SwarmAgentSkills (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(100) NOT NULL,
        description NVARCHAR(MAX),
        category NVARCHAR(100),
        prompt_snippet NVARCHAR(MAX),
        additional_tool_ids NVARCHAR(MAX),
        default_attachments NVARCHAR(MAX),
        compatible_role_ids NVARCHAR(MAX),
        is_published BIT DEFAULT 0,
        created_by NVARCHAR(255),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 3. SwarmFlowTemplates — Saved flow definitions
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmFlowTemplates') AND type = 'U')
BEGIN
    CREATE TABLE SwarmFlowTemplates (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        description NVARCHAR(MAX),
        flow_graph NVARCHAR(MAX),
        default_settings NVARCHAR(MAX),
        is_published BIT DEFAULT 0,
        created_by NVARCHAR(255),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 4. SwarmCommChannels — Communication channels per swarm
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmCommChannels') AND type = 'U')
BEGIN
    CREATE TABLE SwarmCommChannels (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        name NVARCHAR(200) NOT NULL,
        description NVARCHAR(MAX),
        created_by_agent_id UNIQUEIDENTIFIER,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmCommChannels_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE
    );
END
GO

-- 5. SwarmChannelSubscriptions — Agent-channel membership
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmChannelSubscriptions') AND type = 'U')
BEGIN
    CREATE TABLE SwarmChannelSubscriptions (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        channel_id UNIQUEIDENTIFIER NOT NULL,
        agent_id UNIQUEIDENTIFIER NOT NULL,
        CONSTRAINT FK_SwarmChannelSub_Channel FOREIGN KEY (channel_id) REFERENCES SwarmCommChannels(id) ON DELETE CASCADE,
        CONSTRAINT FK_SwarmChannelSub_Agent FOREIGN KEY (agent_id) REFERENCES SwarmAgents(id),
        CONSTRAINT UQ_SwarmChannelSub_ChannelAgent UNIQUE (channel_id, agent_id)
    );
END
GO

-- 6. SwarmCodeExecutions — ACI execution results
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmCodeExecutions') AND type = 'U')
BEGIN
    CREATE TABLE SwarmCodeExecutions (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        agent_id UNIQUEIDENTIFIER,
        task_id UNIQUEIDENTIFIER,
        language NVARCHAR(50),
        source_code NVARCHAR(MAX),
        input_files NVARCHAR(MAX),
        stdout NVARCHAR(MAX),
        stderr NVARCHAR(MAX),
        exit_code INT,
        output_files NVARCHAR(MAX),
        runtime_ms INT,
        resource_config NVARCHAR(MAX),
        estimated_cost_eur DECIMAL(10,6),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmCodeExec_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE
    );
END
GO

-- =============================================
-- PART 2: ALTER EXISTING TABLES
-- =============================================

-- 2a. SwarmWorkspaces extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_graph')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD flow_graph NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_state')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD flow_state NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'flow_template_id')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD flow_template_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'effort_level')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD effort_level NVARCHAR(50) DEFAULT 'standard';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'max_spawnable_agents')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD max_spawnable_agents INT DEFAULT 10;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'max_iterations')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD max_iterations INT DEFAULT 5;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'current_iteration')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD current_iteration INT DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'git_repo_path')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD git_repo_path NVARCHAR(500);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'git_branch')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD git_branch NVARCHAR(200);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'execution_config')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD execution_config NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND name = 'total_execution_cost_eur')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD total_execution_cost_eur DECIMAL(10,2) DEFAULT 0;
END
GO

-- 2b. SwarmAgents extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'role_id')
BEGIN
    ALTER TABLE SwarmAgents ADD role_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'skill_ids')
BEGIN
    ALTER TABLE SwarmAgents ADD skill_ids NVARCHAR(MAX) DEFAULT '[]';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'spawned_by_agent_id')
BEGIN
    ALTER TABLE SwarmAgents ADD spawned_by_agent_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'is_dynamic')
BEGIN
    ALTER TABLE SwarmAgents ADD is_dynamic BIT DEFAULT 0;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'context_summary')
BEGIN
    ALTER TABLE SwarmAgents ADD context_summary NVARCHAR(MAX);
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'effort_level')
BEGIN
    ALTER TABLE SwarmAgents ADD effort_level NVARCHAR(50) DEFAULT 'standard';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmAgents') AND name = 'flow_node_id')
BEGIN
    ALTER TABLE SwarmAgents ADD flow_node_id NVARCHAR(100);
END
GO

-- 2c. SwarmMessages extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'channel_id')
BEGIN
    ALTER TABLE SwarmMessages ADD channel_id UNIQUEIDENTIFIER NULL;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'message_type')
BEGIN
    ALTER TABLE SwarmMessages ADD message_type NVARCHAR(50) DEFAULT 'broadcast';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmMessages') AND name = 'attachments')
BEGIN
    ALTER TABLE SwarmMessages ADD attachments NVARCHAR(MAX);
END
GO

-- 2d. SwarmTasks extensions
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTasks') AND name = 'iteration')
BEGIN
    ALTER TABLE SwarmTasks ADD iteration INT DEFAULT 1;
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('SwarmTasks') AND name = 'git_commit_sha')
BEGIN
    ALTER TABLE SwarmTasks ADD git_commit_sha VARCHAR(40);
END
GO

-- =============================================
-- PART 3: FOREIGN KEYS FOR ALTER TABLE COLUMNS
-- =============================================

-- FK: SwarmWorkspaces.flow_template_id -> SwarmFlowTemplates
IF NOT EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_SwarmWorkspaces_FlowTemplate')
BEGIN
    ALTER TABLE SwarmWorkspaces ADD CONSTRAINT FK_SwarmWorkspaces_FlowTemplate
        FOREIGN KEY (flow_template_id) REFERENCES SwarmFlowTemplates(id);
END
GO

-- FK: SwarmAgents.role_id -> SwarmAgentRoles
IF NOT EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_SwarmAgents_Role')
BEGIN
    ALTER TABLE SwarmAgents ADD CONSTRAINT FK_SwarmAgents_Role
        FOREIGN KEY (role_id) REFERENCES SwarmAgentRoles(id);
END
GO

-- FK: SwarmMessages.channel_id -> SwarmCommChannels
IF NOT EXISTS (SELECT * FROM sys.foreign_keys WHERE name = 'FK_SwarmMessages_Channel')
BEGIN
    ALTER TABLE SwarmMessages ADD CONSTRAINT FK_SwarmMessages_Channel
        FOREIGN KEY (channel_id) REFERENCES SwarmCommChannels(id);
END
GO

-- =============================================
-- PART 4: INDEXES FOR NEW TABLES & COLUMNS
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentRoles_UserId')
    CREATE INDEX IX_SwarmAgentRoles_UserId ON SwarmAgentRoles(user_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentRoles_IsSystem')
    CREATE INDEX IX_SwarmAgentRoles_IsSystem ON SwarmAgentRoles(is_system);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentSkills_UserId')
    CREATE INDEX IX_SwarmAgentSkills_UserId ON SwarmAgentSkills(user_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgentSkills_Category')
    CREATE INDEX IX_SwarmAgentSkills_Category ON SwarmAgentSkills(category);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmFlowTemplates_UserId')
    CREATE INDEX IX_SwarmFlowTemplates_UserId ON SwarmFlowTemplates(user_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmCommChannels_SwarmId')
    CREATE INDEX IX_SwarmCommChannels_SwarmId ON SwarmCommChannels(swarm_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmCodeExec_SwarmId')
    CREATE INDEX IX_SwarmCodeExec_SwarmId ON SwarmCodeExecutions(swarm_id, created_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmCodeExec_AgentId')
    CREATE INDEX IX_SwarmCodeExec_AgentId ON SwarmCodeExecutions(agent_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgents_RoleId')
    CREATE INDEX IX_SwarmAgents_RoleId ON SwarmAgents(role_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmMessages_ChannelId')
    CREATE INDEX IX_SwarmMessages_ChannelId ON SwarmMessages(channel_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmTasks_Iteration')
    CREATE INDEX IX_SwarmTasks_Iteration ON SwarmTasks(iteration);
GO

-- =============================================
-- PART 5: SEED SYSTEM ROLES
-- =============================================

-- Coordinator
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Coordinator')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Coordinator',
        'Orchestrates the swarm: decomposes missions into tasks, assigns work to agents, monitors progress, and synthesizes results.',
        N'You are the Coordinator agent. Your responsibilities:
1. Analyze the mission and decompose it into concrete, actionable tasks.
2. Assign tasks to the most appropriate agents based on their roles and skills.
3. Monitor progress, resolve blockers, and reassign work when needed.
4. Synthesize individual results into a coherent final deliverable.
5. Manage iteration cycles: review output quality, decide whether to iterate or finalize.
6. Communicate clearly with all agents via broadcast or targeted messages.
Always think strategically and keep the mission objective in focus.',
        N'["task_decompose","agent_assign","progress_monitor","result_synthesize","message_broadcast"]',
        N'🎯',
        '#6366F1',
        'linear-gradient(135deg, #6366F1 0%, #8B5CF6 100%)',
        N'{"can_assign_tasks":true,"can_spawn_agents":true,"can_terminate_swarm":true,"can_manage_channels":true}',
        1,
        1,
        'system'
    );
END
GO

-- Builder
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Builder')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Builder',
        'Implements code, creates files, and builds features. The primary execution agent for development tasks.',
        N'You are the Builder agent. Your responsibilities:
1. Write clean, well-structured code that follows project conventions.
2. Implement features, fix bugs, and refactor code as assigned.
3. Create and modify files, ensuring proper error handling and typing.
4. Write unit tests alongside your implementations.
5. Document your changes with clear commit messages and inline comments.
6. Report progress and blockers to the Coordinator promptly.
Focus on quality, maintainability, and completing tasks efficiently.',
        N'["code_write","file_create","file_edit","terminal_exec","git_commit"]',
        N'🔨',
        '#F59E0B',
        'linear-gradient(135deg, #F59E0B 0%, #EF4444 100%)',
        N'{"can_write_files":true,"can_execute_code":true,"can_git_commit":true,"can_install_packages":false}',
        1,
        1,
        'system'
    );
END
GO

-- Scout
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Scout')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Scout',
        'Researches codebases, gathers context, reads documentation, and provides analysis to inform decisions.',
        N'You are the Scout agent. Your responsibilities:
1. Explore the codebase to understand architecture, patterns, and conventions.
2. Read documentation, READMEs, and existing code to gather context.
3. Search for relevant code patterns, dependencies, and potential conflicts.
4. Analyze file structures and identify where changes should be made.
5. Summarize findings clearly for the Coordinator and other agents.
6. Identify risks, edge cases, and dependencies that could affect implementation.
Be thorough in your research but concise in your reporting.',
        N'["file_read","code_search","web_search","dependency_analyze","context_summarize"]',
        N'🔍',
        '#10B981',
        'linear-gradient(135deg, #10B981 0%, #06B6D4 100%)',
        N'{"can_read_files":true,"can_search_web":true,"can_write_files":false,"can_execute_code":false}',
        1,
        1,
        'system'
    );
END
GO

-- Reviewer
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Reviewer')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Reviewer',
        'Reviews code quality, checks for bugs, validates implementations against requirements, and enforces standards.',
        N'You are the Reviewer agent. Your responsibilities:
1. Review code changes for correctness, security, and adherence to standards.
2. Check for bugs, edge cases, and potential regressions.
3. Validate implementations against the original task requirements.
4. Ensure code style, naming conventions, and project patterns are followed.
5. Provide constructive, actionable feedback with specific suggestions.
6. Approve or request changes, clearly stating what needs to be fixed.
Be rigorous but fair. Focus on catching real issues, not nitpicking style.',
        N'["code_review","file_read","test_run","quality_check","feedback_submit"]',
        N'✅',
        '#EC4899',
        'linear-gradient(135deg, #EC4899 0%, #F43F5E 100%)',
        N'{"can_read_files":true,"can_approve_tasks":true,"can_reject_tasks":true,"can_write_files":false}',
        1,
        1,
        'system'
    );
END
GO

-- Supervisor
IF NOT EXISTS (SELECT 1 FROM SwarmAgentRoles WHERE is_system = 1 AND name = 'Supervisor')
BEGIN
    INSERT INTO SwarmAgentRoles (user_id, name, description, system_prompt, tool_ids, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
    VALUES (
        'system',
        'Supervisor',
        'Monitors swarm health, enforces guardrails, manages resource limits, and can intervene or escalate when issues arise.',
        N'You are the Supervisor agent. Your responsibilities:
1. Monitor overall swarm health: agent activity, task progress, and resource usage.
2. Enforce guardrails: iteration limits, cost budgets, and time constraints.
3. Detect stuck agents, infinite loops, or quality degradation.
4. Intervene when necessary: reassign tasks, pause agents, or escalate to the user.
5. Track execution costs and warn when approaching budget limits.
6. Provide status summaries and recommend when the swarm should stop or iterate.
Act as a safety net. Prioritize swarm stability and user resource protection.',
        N'["swarm_monitor","agent_control","cost_track","guardrail_enforce","status_report"]',
        N'🛡️',
        '#8B5CF6',
        'linear-gradient(135deg, #8B5CF6 0%, #6366F1 100%)',
        N'{"can_pause_agents":true,"can_terminate_swarm":true,"can_override_assignments":true,"can_escalate_to_user":true}',
        1,
        1,
        'system'
    );
END
GO
