# ScholarTrack Architecture

## Entity-Relationship Diagram

```mermaid
erDiagram
    users ||--o{ saved_notices : bookmarks
    users ||--o{ user_alert_reads : reads
    sources ||--o{ notices : publishes
    sources ||--o{ scrape_logs : records
    notices ||--o{ notice_changes : tracks_revisions
    notices ||--o{ alerts : triggers
    notices ||--o{ saved_notices : saved_by
    alerts ||--o{ user_alert_reads : marked_read_by

    users {
        int user_id PK
        text full_name
        text email UK
        text password_hash
        text study_level
        text discipline
        text region
        text role
        text created_at
    }

    sources {
        int source_id PK
        text name
        text base_url
        text adapter_key UK
        text approval_status
        int enabled
        text robots_status
        text last_run_at
        text last_run_status
    }

    notices {
        int notice_id PK
        int source_id FK
        text url
        text notice_type
        text title
        text provider
        text due_at
        text timezone
        text content_hash
        text notice_status
    }

    notice_changes {
        int change_id PK
        int notice_id FK
        text previous_deadline
        text updated_deadline
        text changed_at
    }

    alerts {
        int alert_id PK
        int notice_id FK
        text alert_type
        text revision_key UK
        text message
        text delivery_status
    }

    scrape_logs {
        int log_id PK
        int source_id FK
        text started_at
        text finished_at
        text status
        text message
        int notices_found
    }

    saved_notices {
        int user_id PK,FK
        int notice_id PK,FK
        text saved_at
    }
```

## Data Flow Diagram

```mermaid
flowchart LR
    A[Cron Scheduler / Startup / Operator Refresh] --> B[robots.txt & Domain Allowlist Check]
    B -->|Allowed| C[Source Adapters: Cheerio / Playwright]
    B -->|Disallowed or 403| L[Flag Failure in scrape_logs]
    C --> D[Date Parser: IST to UTC ISO]
    D --> E[Change Detector & SHA-256 Content Hash]
    E -->|New or Changed| F[(SQLite /data/scholartrack.db)]
    E -->|Zero Notices| L
    E -->|Deadline Changed| G[notice_changes + Deduplicated Alert]
    G --> H[Mailer: SMTP or Demo Log]
    F --> I[Express API + Auth Cookie JWT]
    I --> J[Student Dashboard, Timeline & Operator Console]
```
