-- =============================================
-- 007: Agent Swarm Command Center
-- Multi-agent orchestration with coordination,
-- file ownership, shared mailbox, and quality gates
-- =============================================

-- 1. SwarmWorkspaces - Swarm sessions with mission and team config
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmWorkspaces') AND type = 'U')
BEGIN
    CREATE TABLE SwarmWorkspaces (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        user_id NVARCHAR(255) NOT NULL,
        name NVARCHAR(255) NOT NULL,
        mission NVARCHAR(MAX) NOT NULL,
        status NVARCHAR(50) NOT NULL DEFAULT 'setup',
        team_config NVARCHAR(MAX),
        settings NVARCHAR(MAX),
        result_summary NVARCHAR(MAX),
        started_at DATETIME2,
        finished_at DATETIME2,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 2. SwarmAgents - Individual agents within a swarm
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmAgents') AND type = 'U')
BEGIN
    CREATE TABLE SwarmAgents (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        role NVARCHAR(50) NOT NULL,
        agent_name NVARCHAR(100) NOT NULL,
        agent_index INT DEFAULT 0,
        status NVARCHAR(50) NOT NULL DEFAULT 'idle',
        current_task NVARCHAR(MAX),
        assigned_files NVARCHAR(MAX),
        message_count INT DEFAULT 0,
        runtime_seconds INT DEFAULT 0,
        last_output NVARCHAR(MAX),
        last_activity DATETIME2,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmAgents_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE
    );
END
GO

-- 3. SwarmTasks - Tasks decomposed by coordinator with file ownership
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmTasks') AND type = 'U')
BEGIN
    CREATE TABLE SwarmTasks (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        agent_id UNIQUEIDENTIFIER,
        title NVARCHAR(500) NOT NULL,
        description NVARCHAR(MAX),
        status NVARCHAR(50) NOT NULL DEFAULT 'todo',
        file_ownership NVARCHAR(MAX),
        dependencies NVARCHAR(MAX),
        knowledge NVARCHAR(MAX),
        result NVARCHAR(MAX),
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        updated_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmTasks_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE,
        CONSTRAINT FK_SwarmTasks_Agent FOREIGN KEY (agent_id) REFERENCES SwarmAgents(id)
    );
END
GO

-- 4. SwarmMessages - Shared mailbox for inter-agent communication
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('SwarmMessages') AND type = 'U')
BEGIN
    CREATE TABLE SwarmMessages (
        id UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        swarm_id UNIQUEIDENTIFIER NOT NULL,
        from_agent_id UNIQUEIDENTIFIER,
        to_agent_id UNIQUEIDENTIFIER,
        severity NVARCHAR(10) NOT NULL DEFAULT 'info',
        content NVARCHAR(MAX) NOT NULL,
        created_at DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_SwarmMessages_Workspace FOREIGN KEY (swarm_id) REFERENCES SwarmWorkspaces(id) ON DELETE CASCADE,
        CONSTRAINT FK_SwarmMessages_FromAgent FOREIGN KEY (from_agent_id) REFERENCES SwarmAgents(id),
        CONSTRAINT FK_SwarmMessages_ToAgent FOREIGN KEY (to_agent_id) REFERENCES SwarmAgents(id)
    );
END
GO

-- 5. Indexes
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmWorkspaces_UserId')
    CREATE INDEX IX_SwarmWorkspaces_UserId ON SwarmWorkspaces(user_id, created_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmAgents_SwarmId')
    CREATE INDEX IX_SwarmAgents_SwarmId ON SwarmAgents(swarm_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmTasks_SwarmId')
    CREATE INDEX IX_SwarmTasks_SwarmId ON SwarmTasks(swarm_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmTasks_AgentId')
    CREATE INDEX IX_SwarmTasks_AgentId ON SwarmTasks(agent_id);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmMessages_SwarmId')
    CREATE INDEX IX_SwarmMessages_SwarmId ON SwarmMessages(swarm_id, created_at DESC);
GO

IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'IX_SwarmMessages_ToAgent')
    CREATE INDEX IX_SwarmMessages_ToAgent ON SwarmMessages(to_agent_id, created_at DESC);
GO
