-- AgentNexus Database Schema
-- Run this script in your Azure SQL Database to set up the necessary tables.

-- 1. AgentSessions: Stores chat sessions
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'AgentSessions')
BEGIN
    CREATE TABLE AgentSessions (
        id NVARCHAR(50) PRIMARY KEY,           -- UUID
        userId NVARCHAR(100) NOT NULL,          -- User Identifier
        currentAgentId NVARCHAR(50) NOT NULL,   -- Active Agent ID
        title NVARCHAR(200),                    -- Chat Title
        state NVARCHAR(MAX),                    -- JSON: LangGraph Checkpoint State
        createdAt DATETIME2 DEFAULT GETUTCDATE(),
        updatedAt DATETIME2 DEFAULT GETUTCDATE()
    );
    CREATE INDEX IX_AgentSessions_UserId ON AgentSessions(userId);
END
GO

-- 2. AgentMessages: Stores all messages within sessions
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'AgentMessages')
BEGIN
    CREATE TABLE AgentMessages (
        id INT IDENTITY PRIMARY KEY,
        sessionId NVARCHAR(50) NOT NULL,
        role NVARCHAR(20) NOT NULL,             -- 'user' | 'assistant' | 'system'
        content NVARCHAR(MAX) NOT NULL,
        agentId NVARCHAR(50),                   -- Agent who generated the message
        toolCalls NVARCHAR(MAX),                -- JSON: Tool calls details
        timestamp DATETIME2 DEFAULT GETUTCDATE(),
        CONSTRAINT FK_AgentMessages_Session FOREIGN KEY (sessionId) REFERENCES AgentSessions(id) ON DELETE CASCADE
    );
    CREATE INDEX IX_AgentMessages_SessionId ON AgentMessages(sessionId);
END
GO

-- 3. Workflows: Stores visual agent workflows (Phase 2)
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'Workflows')
BEGIN
    CREATE TABLE Workflows (
        id NVARCHAR(50) PRIMARY KEY,
        name NVARCHAR(200) NOT NULL,
        description NVARCHAR(MAX),
        graphJson NVARCHAR(MAX) NOT NULL,       -- React Flow JSON structure
        compiledGraph NVARCHAR(MAX),            -- Compiled LangGraph code/config
        version INT DEFAULT 1,
        createdBy NVARCHAR(100),
        createdAt DATETIME2 DEFAULT GETUTCDATE(),
        updatedAt DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 4. CustomAgents: User-created agents (Phase 1.5)
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'CustomAgents')
BEGIN
    CREATE TABLE CustomAgents (
        id NVARCHAR(50) PRIMARY KEY,            -- UUID
        name NVARCHAR(100) NOT NULL,
        icon NVARCHAR(10),                      -- Emoji
        role NVARCHAR(100),                     -- e.g. "BC Consultant"
        systemPrompt NVARCHAR(MAX) NOT NULL,    -- System Prompt
        
        -- Model Settings
        modelId NVARCHAR(100) DEFAULT 'gpt-4o',
        temperature DECIMAL(3,2) DEFAULT 0.7,
        maxTokens INT DEFAULT 4096,
        
        -- Configuration JSONs
        mcpServers NVARCHAR(MAX),               -- JSON: List of MCP servers
        skills NVARCHAR(MAX),                   -- JSON: List of Skill IDs
        
        -- Handoff Rules
        canHandoffTo NVARCHAR(MAX),             -- JSON: List of Agent IDs
        handoffConditions NVARCHAR(MAX),        -- JSON: Conditions
        
        -- Metadata
        isPublic BIT DEFAULT 0,
        createdBy NVARCHAR(100) NOT NULL,
        createdAt DATETIME2 DEFAULT GETUTCDATE(),
        updatedAt DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO

-- 5. AgentSkills: Available tools and skills
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'AgentSkills')
BEGIN
    CREATE TABLE AgentSkills (
        id NVARCHAR(50) PRIMARY KEY,
        name NVARCHAR(100) NOT NULL,            -- Internal ID e.g. "search_codebase"
        displayName NVARCHAR(100),              -- UI Name
        description NVARCHAR(MAX),
        category NVARCHAR(50),                  -- "rag", "github", "devops", "mcp"
        
        -- MCP Specifics
        mcpServerUrl NVARCHAR(500),
        mcpToolName NVARCHAR(100),
        
        -- Native Implementation
        handlerFunction NVARCHAR(200),          -- Path to handler
        
        -- Schemas
        inputSchema NVARCHAR(MAX),
        outputSchema NVARCHAR(MAX),
        
        isBuiltIn BIT DEFAULT 1,
        createdAt DATETIME2 DEFAULT GETUTCDATE()
    );
END
GO
