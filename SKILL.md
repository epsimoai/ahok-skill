---
name: ahok-memory
description: "Universal long-term memory for AI agents, plus an optional Company Brain: a team-shared, reviewed knowledge base. Use when: remembering user preferences, storing persistent context, recalling past conversations, personalizing responses, or creating new agent memories that persist across sessions. With the --company flag (e.g. \"/ahok-memory --company <request>\") or phrases like \"use company memory\" or \"company brain\", it uses the shared Company Brain workspace (key OM_API_KEY_COMPANY) instead of personal memory: captures are auto-sorted into people, companies, meetings, SOPs, decisions, customer language, recurring questions and sales objections, recall ranks verified knowledge first, and a review queue verifies, deprecates or supersedes memories."
---

# Ahok Memory Cloud

Universal long-term memory for AI agents. Store and retrieve memories across conversations.

Each workspace runs in one of two modes:
- **Generic memory** (default): personal or agent memory that persists across sessions.
- **Company Brain**: one shared knowledge base for your team. Captures are sorted into categories (people, companies, meetings, SOPs, decisions, customer language, recurring questions, sales objections) and carry author, source, captured date, trust and sensitivity. Recall leaves out deprecated memories, returns superseded ones only as pointers to their replacement, ranks verified ones first and warns when an answer rests on unreviewed sources. A review queue lets your team verify, deprecate or supersede memories instead of deleting them. Load it with `--company`.

## Quick Start

1.  **Get API Key**: Obtain from dashboard.
2.  **Add Memory**: `POST /memory/add` with `content`.
3.  **Recall Memory**: `POST /query` with `query`.

See [references/api_reference.md](references/api_reference.md) for full API documentation.
See [references/examples.md](references/examples.md) for code integration examples.

## Flags
- **No flag (default)**: generic personal/agent memory with `OM_API_KEY`. Behaves exactly as before.
- **`--company`** (or the user says "use company memory" / "company brain"): use the Company Brain workspace. Authenticate with the separate setting **`OM_API_KEY_COMPANY`** (a Company Brain workspace secret key), never with `OM_API_KEY`. See [Company Brain mode](#company-brain-mode).

Example: `/ahok-memory --company what did we decide about pricing?`

If `--company` is requested and `OM_API_KEY_COMPANY` is not set, stop and tell the user:
1. Create a Company Brain workspace: dashboard **Workspaces** > choose memory mode **Company Brain**, or `POST /keys {"label": "Company", "memory_mode": "company_brain"}` with the personal key.
2. Copy its secret key (`opm_sk_...`).
3. Set `OM_API_KEY_COMPANY=opm_sk_...` in the environment, or add a second MCP server entry with that key (see below).

The bundled CLI (`ahok`; the old `opm` command still works) supports the same flag: `ahok add "..." --company`, `ahok query "..." --company`, `ahok review --company`.

## Best Practices

1.  **DO NOT explicitly pass user_id** if invoking using a standard Workspace API Key! The middleware natively derives the proper internal dashboard scope UUID directly from the key. Supplying one manually overrides this bridge and renders the memories orphaned from the UI dashboard.
2.  **Use tags** for easier filtering and organization.
3.  **Query at conversation start** to personalize responses based on past interactions.
4.  **Store important facts** as they are shared by users (e.g., preferences, project details).
5.  **Use workspaces** to effectively isolate memories by different project domains entirely on the backend auto-magically.

## Claude Desktop Integration (MCP)

Add to `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "ahok-memory": {
      "command": "npx",
      "args": ["-y", "-p", "ahok-skill", "ahok", "mcp"],
      "env": {
        "OM_API_KEY": "your-api-key-here"
      }
    }
  }
}
```

Or connect via hosted MCP:

```json
{
  "mcpServers": {
    "ahok-memory": {
      "url": "https://memtool.ahok.io/mcp",
      "headers": {
        "x-api-key": "your-api-key-here"
      }
    }
  }
}
```

For `--company`, add a second server that uses the Company Brain key:
```json
{
  "mcpServers": {
    "ahok-memory": {
      "url": "https://memtool.ahok.io/mcp",
      "headers": { "x-api-key": "your-api-key-here" }
    },
    "ahok-company-brain": {
      "url": "https://memtool.ahok.io/mcp",
      "headers": { "x-api-key": "${OM_API_KEY_COMPANY}" }
    }
  }
}
```
Use `ahok-memory` by default and `ahok-company-brain` only when `--company` is active.

## Available MCP Tools

Once connected, Claude will have access to:

- **openmemory_query** - Search memories semantically
- **openmemory_store** - Save new memories
- **openmemory_list** - List recent memories
- **openmemory_get** - Fetch a specific memory
- **openmemory_reinforce** - Boost memory importance
- **openmemory_workspace_mode** - Show or switch the workspace mode (`generic` | `company_brain`). Only offered to workspace keys.
- **openmemory_review** - Company Brain review: `action: list | verify | deprecate | supersede`, with `id`, `superseded_by`, `limit`. Only offered when the workspace (or one you own) is a Company Brain.

## Company Brain mode
A workspace is either **generic** (default agent memory) or **Company Brain**: a shared, reviewed knowledge base for a team. Use it for company facts that several people or agents rely on: people, companies, meetings, SOPs, decisions, customer language, recurring questions and sales objections. Keep personal preferences in generic memory.

**Create or switch**: create with `POST /keys {"label", "memory_mode": "company_brain"}`, switch with `PATCH /keys/{id} {"memory_mode"}` (both directions), or call `openmemory_workspace_mode {mode}` with the workspace key.

**Capture** (`POST /memory/add` or `openmemory_store` with the company key). Optional fields:
- `category`: `people`, `companies`, `meetings`, `sops`, `decisions`, `customer-language`, `recurring-questions`, `sales-objections`, `uncategorized`. Omit it to let the server auto-route (no clear match goes to `uncategorized`; ask the user if it matters).
- `source` (default "manual entry"), `author` (default the key label), `captured_at` (ms or ISO date, default now), `sensitivity`: `internal` (default), `leadership`, `confidential`.
- Every capture starts `trust: "unreviewed"`. The response adds `category`, `routed` (`auto` | `explicit`), `trust`, `sensitivity`, `source`, `author`, `captured_at`.

**Recall** (`POST /memory/query` or `openmemory_query`): only that workspace is searched, deprecated memories are hidden, superseded ones come back as `superseded: [{id, superseded_by}]` pointers, and verified memories rank first. When `low_confidence` is true (more than half the results unreviewed), tell the user the answer rests on unreviewed sources and suggest a review. Workspace keys see `internal` memories only; the owner's personal key sees `leadership` and `confidential` too.

**Review**: list with `GET /brain/review` (or `openmemory_review {action: "list"}`), then `POST /brain/review/{id} {"action": "verify" | "deprecate" | "supersede", "superseded_by"?}`. Do not delete Company Brain memories: `DELETE /memory/{id}` returns `409 deprecate_instead`. Deprecate or supersede them instead. The `superseded_by` memory must be active (unreviewed or verified) and in the same workspace. Editing a verified memory's content puts it back to `unreviewed`. `reviewed_by` defaults to the caller; a value you pass is stored as sent and is not verified. Do not switch a Company Brain back to generic unless the user asks: generic mode allows deletion again.

## API Endpoints

### Authentication
All requests require an API key in the `x-api-key` header.
Get your API key from the Ahok Memory dashboard.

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
Reinforce a memory's importance (prevents decay).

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

## Memory Sectors

Memories are automatically classified into sectors:
- **semantic**: Facts, knowledge, preferences
- **procedural**: How-to, processes, workflows
- **episodic**: Events, conversations, experiences

## Security Best Practices

1. **API Key Management**
   - Never commit API keys to version control
   - Use environment variables for API keys
   - Rotate keys regularly
   - Use different keys for development/production

2. **Data Privacy**
   - Always use `user_id` for multi-user applications
   - Use workspaces (`memory_key_id`) to isolate sensitive data
   - Implement proper access controls in your application layer
   - Regularly audit stored memories for sensitive information

3. **Rate Limiting**
   - Implement application-level rate limiting
   - Cache frequently accessed memories
   - Use batch operations when available

4. **Network Security**
   - Always use HTTPS endpoints
   - Validate SSL certificates
   - Consider using API gateways for additional security layers

## Integration Examples

### Python
```python
import requests
import os

API_KEY = os.getenv("AHOK_API_KEY")
BASE_URL = "https://memtool.ahok.io"

def remember(content, user_id=None):
    return requests.post(f"{BASE_URL}/memory/add",
        headers={"x-api-key": API_KEY},
        json={"content": content, "user_id": user_id}
    ).json()

def recall(query, k=5):
    return requests.post(f"{BASE_URL}/query",
        headers={"x-api-key": API_KEY},
        json={"query": query, "k": k}
    ).json()
```

### TypeScript
```typescript
const API_KEY = process.env.AHOK_API_KEY;
const BASE_URL = "https://memtool.ahok.io";

async function remember(content: string, userId?: string) {
  const res = await fetch(`${BASE_URL}/memory/add`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": API_KEY! },
    body: JSON.stringify({ content, user_id: userId })
  });
  return res.json();
}

async function recall(query: string, k = 5) {
  const res = await fetch(`${BASE_URL}/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": API_KEY! },
    body: JSON.stringify({ query, k })
  });
  return res.json();
}
```

See [references/api_reference.md](references/api_reference.md) for full API documentation.
See [references/examples.md](references/examples.md) for more integration examples
