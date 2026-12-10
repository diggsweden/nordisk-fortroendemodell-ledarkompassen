# Debugging production with traces

Production and staging send every request's OpenTelemetry spans to the
self-hosted `jaeger` app (Jaeger v2, Badger, 7-day retention). Effect spans
and the AI SDK's model-call spans share one trace, and every JSON log line
carries the `trace_id`, so a trace is the way into a prod problem. How the
app itself is built and why it has no route is in
[`upsun.md`](./upsun.md#jaeger-composable-image-web).

There are three ways to read the trace store, all through the same SSH
tunnel: the UI, the HTTP API (`/api/v3`), and an MCP server for agents.

## 1. Open the tunnel

```bash
upsun tunnel:single -p 32hkfuqvoipsm -e main --app frontend --relationship jaeger --port 30000
```

Use `-e staging` for staging. The tunnel stays open in the foreground; every
URL below assumes it, at `http://127.0.0.1:30000`. Anyone who can open it can
already SSH into the project, which is why Jaeger has no login.

## 2. UI

<http://127.0.0.1:30000>. Search by service `formsurf`, then open a trace.
AI calls are the `ai.*` spans; `gen_ai.agent.name` says which call it was
(the `functionId`) and `ai.settings.context.*` carries labels such as the
compliance area of a fan-out.

Prompt and completion text is **not** in the spans unless the app runs with
`AI_TELEMETRY_RECORD_CONTENT=true`; model, token counts, duration and finish
reason always are.

## 3. HTTP API (`/api/v3`)

Jaeger 2.21 removed the old `/api/traces` and `/api/services` endpoints, so
scripts use v3:

```bash
J=http://127.0.0.1:30000/api/v3

curl -s $J/services | jq

# Traces of the last hour (times are RFC 3339)
curl -s "$J/traces?query.service_name=formsurf\
&query.start_time_min=$(date -u -d '-1 hour' +%FT%TZ)\
&query.start_time_max=$(date -u +%FT%TZ)" | jq '[.result.resourceSpans[].scopeSpans[].spans[] | {traceId, name}]'

# One trace
curl -s $J/traces/<trace_id> | jq
```

## 4. MCP server, for an agent

Jaeger serves an MCP server on the same port at `/api/ai/mcp/`. With the
tunnel open, add it to Claude Code (or any MCP client):

```bash
claude mcp add --transport http jaeger-prod http://127.0.0.1:30000/api/ai/mcp/
```

It only answers while the tunnel is up. The tools are read-only, but they can
read everything the UI can:

| Tool | Use |
|---|---|
| `search_traces` | Find traces by service, span name, attributes, `with_errors`, `duration_min`/`duration_max`, or a SQL statement (below) |
| `get_trace_errors` | The failing spans of one trace, with their attributes |
| `get_trace_topology`, `get_critical_path` | Where a slow trace spent its time |
| `get_span_details`, `get_span_names`, `get_services`, `get_service_dependencies` | Drill-down and discovery |
| `read_skill` | Jaeger's built-in playbooks (root-causing a failed trace, the SQL dialect) |

A good opening prompt is a trace ID plus the symptom, e.g. *"trace
`<id>` timed out generating the report; find where the time went and which
model call failed"*. Then grep the app log for the same ID:

```bash
upsun log -p 32hkfuqvoipsm -e main --app frontend app | grep <trace_id>
```

### SQL in `search_traces`

`search_traces` takes a `sql` input: one read-only `SELECT` that Jaeger
compiles into a storage filter. Every statement needs both time bounds:

```sql
SELECT DISTINCT trace_id FROM spans s
WHERE between(s.start_time, now() - '1h', now())
  AND s.service = 'formsurf'
  AND s.attributes['gen_ai.request.model'] = 'mistral-large-2512'
  AND s.attributes['error'] = true
LIMIT 20
```

Badger can only serve part of the dialect. Checked against Jaeger 2.23:

| Works | Refused by Badger |
|---|---|
| `=` on `service`, `name`, `attributes['…']` | `OR`, `NOT` |
| `attributes['error'] = true` for failed spans | `status = 'error'` (use the attribute) |
| `SELECT trace_id, root_name, duration, span_count, error_count FROM traces WHERE trace_id IN (…)` | `LIKE` / regex on names |
| | comparisons on `duration` (use the `duration_min` input instead) |

A refused statement fails with *"this storage backend cannot serve this query
filter"*, so nothing silently returns wrong results.
