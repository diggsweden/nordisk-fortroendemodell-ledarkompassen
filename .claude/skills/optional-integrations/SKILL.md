---
name: optional-integrations
description: Optional enhancement patterns for observability, durable workflows, and authentication. Use when adding these capabilities to the project.
triggers:
  - implementing observability
  - adding OpenTelemetry
  - durable workflows
  - authentication setup
  - Better Auth integration
---

# Optional Integrations

These tools are recommended for specific scenarios but not required for basic functionality.

## Observability (Production)

Use `@vercel/otel` for OpenTelemetry instrumentation when deploying to production.

### Installation

```bash
pnpm i @opentelemetry/api @vercel/otel
```

### Setup

```typescript
// instrumentation.ts
import { registerOTel } from '@vercel/otel';

export function register() {
  registerOTel({
    serviceName: 'ai-forms',
  });
}
```

### What to Instrument

- AI API calls (latency, token usage)
- Database queries
- External API calls
- Form submission flows

## Durable Workflows (Long-Running Processes)

Use [Workflow DevKit](https://useworkflow.dev/) for multi-step processes that need:

- Automatic retries and state persistence
- Sleep/suspend without consuming resources
- Step-by-step observability

### Installation

```bash
pnpm i @workflow/core
```

### Pattern

```typescript
export async function formSubmissionWorkflow(formId: string) {
  "use workflow";
  
  const data = await validateForm(formId);
  const analysis = await runAIAnalysis(data);
  await sleep("1 hour");  // Wait for human review
  await finalizeSubmission(formId, analysis);
}
```

### Use Cases

- Form submissions requiring human approval
- Multi-step AI analysis pipelines
- Scheduled follow-ups
- Long-running data processing

## Authentication (Deep Integration)

Use [Better Auth](https://www.better-auth.com/) when you need:

- Fine-grained auth control beyond simple OAuth
- Multi-tenant or organization-based access
- Custom session handling with form-level permissions

### Installation

```bash
pnpm i better-auth
```

### When to Use

| Scenario | Solution |
|----------|----------|
| Simple OAuth login | NextAuth.js |
| Multi-tenant with org permissions | Better Auth |
| Form-level access control | Better Auth |
| Session customization | Better Auth |

### Integration Points

- Form access control (who can view/edit)
- AI tool permissions (who can use AI features)
- Analysis page access
- Admin dashboard

## Verification Checklist

- [ ] Observability spans cover critical paths
- [ ] Workflows handle failures gracefully
- [ ] Auth covers all protected routes
- [ ] No secrets in client-side code

## Do NOT

- Add observability overhead to development
- Use workflows for simple synchronous operations
- Implement auth from scratch when libraries exist
- Skip testing auth edge cases (expired tokens, revoked access)
