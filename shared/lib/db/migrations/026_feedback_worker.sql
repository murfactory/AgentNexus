-- =============================================
-- 026: Feedback Auto-Fix Worker — Jobs + Events + Workers
-- Phase 2 der Feedback-Widget-Kette (Spec: docs/superpowers/specs/2026-04-22-feedback-auto-fix-runner-design.md)
-- =============================================

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackWorkers') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackWorkers (
        worker_id NVARCHAR(100) NOT NULL PRIMARY KEY,
        hostname NVARCHAR(255),
        last_heartbeat DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        status NVARCHAR(20) NOT NULL DEFAULT 'idle',
        registered_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        metadata NVARCHAR(MAX)
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackWorkerJobs') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackWorkerJobs (
        id UNIQUEIDENTIFIER NOT NULL PRIMARY KEY DEFAULT NEWID(),
        issue_number INT NOT NULL,
        issue_title NVARCHAR(500) NOT NULL,
        issue_url NVARCHAR(500),
        worker_id NVARCHAR(100) NOT NULL,
        status NVARCHAR(20) NOT NULL DEFAULT 'running',
        decision NVARCHAR(20),
        started_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        finished_at DATETIME2,
        pr_url NVARCHAR(500),
        merge_commit NVARCHAR(100),
        deploy_run_url NVARCHAR(500),
        error NVARCHAR(MAX)
    );
    CREATE INDEX ix_fb_jobs_issue ON FeedbackWorkerJobs(issue_number);
    CREATE INDEX ix_fb_jobs_started ON FeedbackWorkerJobs(started_at DESC);
END
GO

IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID('FeedbackWorkerEvents') AND type = 'U')
BEGIN
    CREATE TABLE FeedbackWorkerEvents (
        id BIGINT IDENTITY PRIMARY KEY,
        job_id UNIQUEIDENTIFIER NOT NULL,
        event_type NVARCHAR(50) NOT NULL,
        message NVARCHAR(MAX),
        payload NVARCHAR(MAX),
        created_at DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT fk_fb_events_job FOREIGN KEY (job_id) REFERENCES FeedbackWorkerJobs(id)
    );
    CREATE INDEX ix_fb_events_job ON FeedbackWorkerEvents(job_id, created_at);
END
GO
