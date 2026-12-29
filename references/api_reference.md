# Ahok Memory Cloud API Reference

## Authentication
All requests require an API key in the `x-api-key` header.
Get your API key from the Ahok Memory dashboard.

**Base URL:** `https://memtool.ahok.io`

## Endpoints

### POST /memory/add
Store a new memory.

**Request Body:**
```json
{
  "content": "The information to remember",
  "user_id": "optional-user-identifier",
  "tags": ["optional", "tags"],
  "metadata": {"any": "json object"},
  "memory_key_id": "optional-workspace-uuid"
}
```

**Response:**
```json
{
  "id": "uuid",
  "primary_sector": "semantic|procedural|episodic",
  "sectors": ["semantic"],
  "chunks": 1
}
```

### POST /query
Search memories semantically.

**Request Body:**
```json
{
  "query": "natural language search",
  "k": 5,
  "user_id": "optional-filter"
}
```

**Response:**
```json
{
  "query": "natural language search",
  "result": "Formatted memory results as text",
  "matches": [
    {"id": "uuid", "content": "...", "score": 0.95}
  ]
}
```

### POST /openmemory/reinforce
Reinforce a memory's importance to prevent decay.

**Request Body:**
```json
{
  "memory_id": "uuid",
  "boost_factor": 1.5
}
```

**Response:**
```json
{
  "id": "uuid",
  "reinforced": true,
  "new_importance": 0.95
}
```

### GET /memory/all
List all memories with pagination.

**Query Parameters:**
- `user_id`: Filter by user
- `l`: Limit (default 50)
- `u`: Offset (default 0)
- `key_id`: Filter by workspace

### DELETE /memory/{id}
Delete a specific memory.

## Company Brain
Applies when the workspace's `memory_mode` is `company_brain`. Generic workspaces ignore the extra fields and keep the responses above.

### POST /keys, PATCH /keys/{id}
`{"label": "Company", "memory_mode": "generic" | "company_brain"}`. Invalid mode: `400 {"error": "Invalid memory_mode"}`. `GET /keys` and `GET /keys/stats` include `memory_mode`.

### POST /memory/add (Company Brain fields)
| Field | Values | Default |
|---|---|---|
| `category` | people, companies, meetings, sops, decisions, customer-language, recurring-questions, sales-objections, uncategorized | auto-routed |
| `source` | text | "manual entry" |
| `author` | text | `key:<workspace label>` |
| `captured_at` | epoch ms or ISO date | now |
| `sensitivity` | internal, leadership, confidential | internal |

Response adds `workspace_id, category, routed, trust, sensitivity, source, author, captured_at`. Errors: `400 {"err": "invalid_category" | "invalid_sensitivity" | "invalid_captured_at"}`.

### POST /memory/query and POST /query (Company Brain)
`/memory/query` returns `{query, mode: "company_brain", workspace_id, matches, superseded, low_confidence, unreviewed_count}`; each match adds `category, trust, superseded_by, sensitivity, source, author, captured_at, reviewed_at, reviewed_by`. `/query` adds the same fields to its usual response and prefixes `result` with `Low confidence: N of M sources are unreviewed.` when set.

### GET /brain/review?workspace_id=&limit=
Unreviewed memories, newest first (limit 50, max 200): `{workspace_id, items, skipped_above_sensitivity}`.

### POST /brain/review/{id}
`{"action": "verify" | "deprecate" | "supersede", "superseded_by"?, "reviewed_by"?}` returns `{id, trust, superseded_by, reviewed_at, reviewed_by, ...}`. Errors: `400 invalid_action`, `404 nf`, `400 not_company_brain`, `400 invalid_superseded_by` (missing, other workspace, or not active), `400 workspace_required`, `403 forbidden`. A supplied `reviewed_by` is stored as sent and is not verified (default: the caller). `PATCH /memory/{id}` with new content resets a verified memory to `unreviewed`; `POST /memory/bulk-move` only moves Company Brain memories to another Company Brain workspace.

### DELETE /memory/{id} on a Company Brain memory
`409 {"err": "deprecate_instead"}`. Use review `deprecate`.

## Security Best Practices

1. **API Key Management**
   - Never commit API keys to version control
   - Use environment variables (`OM_API_KEY` or `AHOK_API_KEY`; `OM_API_KEY_COMPANY` for the Company Brain key used with `--company`)
   - Rotate keys regularly
   - Use different keys for dev/staging/production

2. **Data Privacy**
   - Always include `user_id` for multi-user apps
   - Use workspaces (`memory_key_id`) to isolate contexts
   - Implement access controls at application layer
   - Audit stored memories for PII/sensitive data

3. **Rate Limiting & Performance**
   - Implement client-side rate limiting
   - Cache frequently accessed memories
   - Use pagination for large result sets
   - Consider batch operations for bulk updates
