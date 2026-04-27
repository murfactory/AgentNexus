-- Migration 035: MeetingTranscripts table for Doc-Generator RAG-Picker
-- See: docs/superpowers/specs/2026-04-27-doc-generator-knowledge-rag-design.md

IF OBJECT_ID('dbo.MeetingTranscripts', 'U') IS NULL
BEGIN
    CREATE TABLE MeetingTranscripts (
        id                    UNIQUEIDENTIFIER PRIMARY KEY DEFAULT NEWID(),
        title                 NVARCHAR(300)   NOT NULL,
        customer_slug         NVARCHAR(64)    NULL,
        index_name            NVARCHAR(128)   NOT NULL,
        occurred_at           DATETIME2       NULL,
        source_type           NVARCHAR(32)    NOT NULL,
        original_filename     NVARCHAR(500)   NULL,
        raw_text              NVARCHAR(MAX)   NOT NULL,
        summary               NVARCHAR(MAX)   NULL,
        summary_generated_at  DATETIME2       NULL,
        chunk_count           INT             NOT NULL DEFAULT 0,
        indexed_at            DATETIME2       NULL,
        index_status          NVARCHAR(16)    NOT NULL DEFAULT 'pending',
        index_error           NVARCHAR(MAX)   NULL,
        uploaded_by           NVARCHAR(255)   NOT NULL,
        created_at            DATETIME2       NOT NULL DEFAULT GETUTCDATE(),
        updated_at            DATETIME2       NOT NULL DEFAULT GETUTCDATE(),
        CONSTRAINT FK_MeetingTranscripts_Customer
            FOREIGN KEY (customer_slug) REFERENCES Customers(slug) ON DELETE SET NULL,
        CONSTRAINT CK_MeetingTranscripts_source_type
            CHECK (source_type IN ('vtt','docx','md','paste')),
        CONSTRAINT CK_MeetingTranscripts_index_status
            CHECK (index_status IN ('pending','indexing','ready','failed'))
    );

    CREATE INDEX IX_MeetingTranscripts_customer_slug ON MeetingTranscripts(customer_slug);
    CREATE INDEX IX_MeetingTranscripts_occurred_at   ON MeetingTranscripts(occurred_at DESC);
    CREATE INDEX IX_MeetingTranscripts_uploaded_by   ON MeetingTranscripts(uploaded_by);

    PRINT 'Created table MeetingTranscripts';
END
ELSE
BEGIN
    PRINT 'Table MeetingTranscripts already exists - skipped';
END
