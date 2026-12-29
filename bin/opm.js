#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// load .env from root
const loadenv = () => {
  const envp = path.join(__dirname, '..', '..', '.env');
  if (!fs.existsSync(envp)) return;
  const lns = fs.readFileSync(envp, 'utf8').split('\n');
  for (const ln of lns) {
    const trim = ln.trim();
    if (!trim || trim.startsWith('#')) continue;
    const m = trim.match(/^([A-Z_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
};
loadenv();

const port = process.env.OM_PORT || '8080';
const url = process.env.OPENMEMORY_URL || `http://localhost:${port}`;
const argv = process.argv.slice(2);
// options are only read before a `--` terminator; everything after it is literal text
const dd = argv.indexOf('--');
const head = dd < 0 ? argv : argv.slice(0, dd);
const tail = dd < 0 ? [] : argv.slice(dd + 1);
const company = head.includes('--company');
const company_key =
  process.env.OPENMEMORY_API_KEY_COMPANY || process.env.OM_API_KEY_COMPANY || '';
const key = company
  ? company_key
  : process.env.OPENMEMORY_API_KEY || process.env.OM_API_KEY || '';
const company_setup = `[error] --company needs a Company Brain workspace key, and OM_API_KEY_COMPANY is not set.
To set it up:
  1. In the dashboard, open Workspaces and create a workspace with memory mode "Company Brain"
     (or call POST /keys {"label":"Company","memory_mode":"company_brain"} with your personal key).
  2. Copy the workspace secret key (opm_sk_...).
  3. export OM_API_KEY_COMPANY=opm_sk_...   (OPENMEMORY_API_KEY_COMPANY also works)`;

const helptext = `
ahok memory cli (ahok; the old opm command still works)

usage: ahok <command> [options]

commands:
  add <text>            add memory
  query <text>          search memories
  list                  show all memories
  delete <id>           delete memory
  stats                 show stats
  users                 list users
  user <id>             get user summary
  health                ping server
  mcp                   start mcp server (stdio)
  review [list]         list unreviewed Company Brain memories (--company)
  review <action> <id>  verify | deprecate | supersede (--by <id>) (--company)
options:
  --user <id>           user id (WARNING: Only use with Admin Tokens! Regular API keys securely auto-derive UUIDs. Supplying this manually will orphan the memory from your UI Dashboard!)
  --tags <t1,t2>        comma tags
  --limit <n>           result limit (default: 10)
  --company             use the Company Brain workspace key (OM_API_KEY_COMPANY)
  --category <c>        company add: people, companies, meetings, sops, decisions,
                        customer-language, recurring-questions, sales-objections
                        (omit to auto-route)
  --source <s>          company add: where the fact came from
  --author <a>          company add: who captured it
  --sensitivity <s>     company add: internal | leadership | confidential
  --by <id>             review supersede: replacing memory id
  -h, --help            show help
  --                    end of options: everything after it is literal text

env vars:
  OPENMEMORY_URL        api url (default: http://localhost:8080)
  OPENMEMORY_API_KEY    auth key
  OM_API_KEY            alt auth key
  OM_API_KEY_COMPANY    Company Brain workspace key, used with --company
                        (alt: OPENMEMORY_API_KEY_COMPANY)
examples:
  ahok add "user likes dark mode" --tags prefs
  ahok query "preferences"
  ahok list --limit 5
  ahok user u123
  ahok stats
  ahok add "we decided to drop the free plan" --company --category decisions
  ahok query "pricing decisions" --company
  ahok review --company
  ahok review verify <id> --company
  ahok add --tags notes -- "--company is a flag name"
`;

const hdrs = {
  'content-type': 'application/json',
  ...(key && { authorization: `Bearer ${key}` }),
};

const req = async (pth, opts = {}) => {
  const target = `${url}${pth}`;
  try {
    const res = await fetch(target, {
      ...opts,
      headers: { ...hdrs, ...opts.headers },
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => 'no response');
      throw new Error(`http ${res.status}: ${txt}`);
    }
    return await res.json();
  } catch (e) {
    console.error(`[error] ${e.message}`);
    process.exit(1);
  }
};

const addmem = async (txt, opts) => {
  const body = { content: txt };
  if (opts.usr) body.user_id = opts.usr;
  if (opts.tags) body.tags = opts.tags.split(',');
  if (company) {
    for (const f of ['category', 'source', 'author', 'sensitivity']) {
      if (opts[f]) body[f] = opts[f];
    }
  }
  const r = await req('/memory/add', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  console.log('[ok] memory added');
  console.log(`id: ${r.id}`);
  console.log(`sector: ${r.primary_sector}`);
  console.log(`salience: ${r.salience?.toFixed(3) || 'n/a'}`);
  if (r.category) {
    console.log(`category: ${r.category} (${r.routed})`);
    console.log(`trust: ${r.trust} | sensitivity: ${r.sensitivity}`);
  }
};

const querymem = async (txt, opts) => {
  const body = { query: txt, k: opts.lim || 10 };
  if (opts.usr) body.filters = { user_id: opts.usr };
  const r = await req('/memory/query', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const items = r.memories || r.matches || [];
  if (r.low_confidence) {
    console.log(
      `[low confidence] ${r.unreviewed_count} of ${items.length} sources are unreviewed`,
    );
  }
  console.log(`[results] ${items.length} found\n`);
  items.forEach((m, i) => {
    const tag = m.category ? `${m.category}, ${m.trust}` : m.primary_sector;
    console.log(`${i + 1}. [${tag}] ${m.content}`);
    console.log(`   id: ${m.id}`);
    console.log(
      `   score: ${m.score?.toFixed(3) || 'n/a'} | sal: ${m.salience?.toFixed(3) ?? 'n/a'}`,
    );
    if (m.tags) console.log(`   tags: ${m.tags}`);
    console.log();
  });
  (r.superseded || []).forEach((p) => {
    console.log(`- ${p.id} (superseded, see ${p.superseded_by})`);
  });
};
const review = async (args, opts) => {
  const action = args[0] || 'list';
  if (action === 'list') {
    const r = await req(`/brain/review?limit=${opts.lim || 50}`);
    console.log(`[review] ${r.items.length} waiting\n`);
    r.items.forEach((m, i) => {
      console.log(`${i + 1}. [${m.category}] ${m.content}`);
      console.log(`   id: ${m.id} | source: ${m.source} | author: ${m.author}`);
      console.log();
    });
    if (r.skipped_above_sensitivity) {
      console.log(`${r.skipped_above_sensitivity} more above your sensitivity level`);
    }
    return;
  }
  if (!['verify', 'deprecate', 'supersede'].includes(action)) {
    throw new Error('review action must be list, verify, deprecate or supersede');
  }
  const id = args[1];
  if (!id) throw new Error(`id required: ahok review ${action} <id> --company`);
  const body = { action };
  if (action === 'supersede') {
    if (!opts.by) throw new Error('supersede needs --by <replacing memory id>');
    body.superseded_by = opts.by;
  }
  const r = await req(`/brain/review/${id}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  console.log(`[ok] memory ${r.id} is now ${r.trust}`);
};
const listmem = async (opts) => {
  const lim = opts.lim || 10;
  const off = 0;
  let r;
  if (opts.usr) {
    r = await req(`/users/${opts.usr}/memories?l=${lim}&u=${off}`);
  } else {
    r = await req(`/memory/all?limit=${lim}&offset=${off}`);
  }
  const items = r.items || r.memories || [];
  console.log(`[memories] showing ${items.length}\n`);
  items.forEach((m, i) => {
    console.log(`${i + 1}. [${m.primary_sector}] ${m.content}`);
    console.log(`   id: ${m.id} | user: ${opts.usr || 'system'}`);
    console.log(`   sal: ${m.salience.toFixed(3)}`);
    if (m.tags) console.log(`   tags: ${m.tags}`);
    console.log();
  });
};

const delmem = async (id) => {
  await req(`/memory/${id}`, { method: 'DELETE' });
  console.log(`[ok] memory ${id} deleted`);
};

const getstats = async () => {
  const r = await req('/dashboard/stats');
  console.log('[stats]\n');
  console.log(`total memories: ${r.totalMemories || 0}`);
  console.log(`recent memories (24h): ${r.recentMemories || 0}`);
  console.log(`avg salience: ${r.avgSalience || 'n/a'}`);
  console.log(`\nmemories by sector:`);
  Object.entries(r.sectorCounts || {}).forEach(([sec, cnt]) => {
    console.log(`  ${sec}: ${cnt}`);
  });
  if (r.decayStats) {
    console.log(`\ndecay stats:`);
    console.log(`  avg lambda: ${r.decayStats.avgLambda}`);
    console.log(`  min salience: ${r.decayStats.minSalience}`);
    console.log(`  max salience: ${r.decayStats.maxSalience}`);
  }
};

const listusers = async () => {
  const r = await req('/users');
  console.log(`[users] ${r.users.length} found\n`);
  r.users.forEach((u, i) => {
    console.log(`${i + 1}. ${u.user_id}`);
    console.log(`   memories: ${u.memory_count || 0}`);
    console.log(`   reflections: ${u.reflection_count || 0}`);
    if (u.summary) console.log(`   summary: ${u.summary.substring(0, 100)}...`);
    console.log();
  });
};

const getuser = async (uid) => {
  const r = await req(`/users/${uid}/summary`);
  console.log(`[user] ${uid}\n`);
  console.log(`summary:\n${r.summary || 'no summary'}\n`);
  console.log(`memories: ${r.memory_count || 0}`);
  console.log(`reflections: ${r.reflection_count || 0}`);
};

const health = async () => {
  const r = await req('/health');
  console.log(`[health] ${r.status}`);
  if (r.version) console.log(`version: ${r.version}`);
  if (r.uptime) console.log(`uptime: ${Math.floor(r.uptime / 1000)}s`);
};

// parse args
// --company may appear anywhere before `--`; drop it before reading the command, options and positionals
const args = head.filter((a) => a !== '--company');
const cmd = args[0];

if (!cmd || cmd === '--help' || cmd === '-h') {
  console.log(helptext);
  process.exit(0);
}

// options take a value; everything else that is not an option is a positional word,
// so options may come before, between or after positionals
const valopts = {
  '--user': 'usr',
  '--tags': 'tags',
  '--limit': 'lim',
  '--category': 'category',
  '--source': 'source',
  '--author': 'author',
  '--sensitivity': 'sensitivity',
  '--by': 'by',
};
const opts = {};
const pos = [];
for (let i = 1; i < args.length; i++) {
  const name = valopts[args[i]];
  if (name) {
    const v = args[++i];
    opts[name] = name === 'lim' ? parseInt(v) : v;
  } else if (args[i].startsWith('--')) {
    console.error(
      `[error] unknown option: ${args[i]} (see ahok --help; put text that starts with -- after a -- terminator)`,
    );
    process.exit(1);
  } else pos.push(args[i]);
}
pos.push(...tail);
if (company && !company_key) {
  console.error(company_setup);
  process.exit(1);
}
if (cmd === 'review' && !company) {
  console.error('[error] review works on a Company Brain workspace: add --company');
  process.exit(1);
}

// run command
(async () => {
  try {
    switch (cmd) {
      case 'add':
        if (!pos.length) throw new Error('content required: ahok add "text"');
        await addmem(pos.join(' '), opts);
        break;
      case 'query':
        if (!pos.length) throw new Error('query text required: ahok query "text"');
        await querymem(pos.join(' '), opts);
        break;
      case 'list':
        await listmem(opts);
        break;
      case 'delete':
        if (!pos[0]) throw new Error('id required: ahok delete <id>');
        await delmem(pos[0]);
        break;
      case 'stats':
        await getstats();
        break;
      case 'users':
        await listusers();
        break;
      case 'user':
        if (!pos[0]) throw new Error('user id required: ahok user <id>');
        await getuser(pos[0]);
        break;
      case 'review':
        await review(pos, opts);
        break;
      case 'health':
        await health();
        break;
      case 'mcp':
        // Start MCP server (requires build)
        try {
            const mcp = require('../dist/ai/mcp.js');
            if (mcp && mcp.start_mcp_stdio) {
                await mcp.start_mcp_stdio();
            } else {
                console.error('[error] mcp module missing start_mcp_stdio export');
                process.exit(1);
            }
        } catch (e) {
            console.error('[error] failed to start mcp server. ensure project is built (npm run build).');
            console.error(e.message);
            process.exit(1);
        }
        break;
      default:
        console.error(`[error] unknown command: ${cmd}`);
        console.log(helptext);
        process.exit(1);
    }
  } catch (e) {
    console.error(`[error] ${e.message}`);
    process.exit(1);
  }
})();
