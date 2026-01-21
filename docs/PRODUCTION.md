# Production Hardening Guide

> Source of truth: [CLAUDE.md](../CLAUDE.md) sections "Security & Hardening", "Environment Validation", "Scaling & Caching"
>
> See also: `.claude/skills/deployment/SKILL.md` for infrastructure patterns

---

## Security Requirements

> Security is paramount. Every production deployment MUST implement these controls.

### Mandatory Requirements

| Requirement | Implementation | Location |
|-------------|----------------|----------|
| Rate Limiting | `@upstash/ratelimit` on every AI endpoint | `src/lib/rate-limit.ts` |
| Bot Protection | `arcjet` middleware on all entry points | `src/middleware.ts` |
| PII Redaction | `guardrails.output.piiRedaction` | `src/lib/ai/guardrails.ts` |
| Env Validation | `@t3-oss/env-nextjs` with Zod | `src/env.mjs` |
| Input Sanitization | `guardrails.input.sanitize` | `src/lib/ai/guardrails.ts` |

---

## Environment Validation

Never hardcode API keys. Always validate environment variables at build time.

### Implementation

```typescript
// src/env.mjs
import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

export const env = createEnv({
  server: {
    OPENAI_API_KEY: z.string().min(1),
    UPSTASH_REDIS_REST_URL: z.string().url(),
    UPSTASH_REDIS_REST_TOKEN: z.string().min(1),
    ARCJET_KEY: z.string().min(1),
    CHROMA_URL: z.string().url(),
  },
  client: {
    // Public env vars (NEXT_PUBLIC_*)
  },
  runtimeEnv: {
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    ARCJET_KEY: process.env.ARCJET_KEY,
    CHROMA_URL: process.env.CHROMA_URL,
  }
});
```

### Required Variables

| Variable | Purpose | Where to Set |
|----------|---------|--------------|
| `OPENAI_API_KEY` | LLM API access | Upsun secrets |
| `UPSTASH_REDIS_REST_URL` | Rate limit storage | Upsun secrets |
| `UPSTASH_REDIS_REST_TOKEN` | Redis auth | Upsun secrets |
| `ARCJET_KEY` | Bot protection | Upsun secrets |
| `CHROMA_URL` | Vector DB connection | Upsun relationship |

---

## Rate Limiting

Every AI endpoint MUST be rate limited.

### Implementation

```typescript
// src/lib/rate-limit.ts
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

export const ratelimit = new Ratelimit({
  redis: Redis.fromEnv(),
  limiter: Ratelimit.slidingWindow(10, '10 s'),
  analytics: true,
  prefix: 'ai-forms',
});
```

### Usage in API Routes

```typescript
// src/app/api/chat/route.ts
import { ratelimit } from '@/lib/rate-limit';
import { getFingerprint } from '@/lib/fingerprint';

export async function POST(request: Request) {
  const identifier = await getFingerprint(request);
  const { success, limit, remaining } = await ratelimit.limit(identifier);
  
  if (!success) {
    return new Response('Rate limited', {
      status: 429,
      headers: {
        'X-RateLimit-Limit': limit.toString(),
        'X-RateLimit-Remaining': remaining.toString(),
      }
    });
  }
  
  // Process request...
}
```

---

## Bot Protection

Use Arcjet middleware on all entry points.

### Implementation

```typescript
// src/middleware.ts
import arcjet, { shield, detectBot } from '@arcjet/next';
import { NextResponse } from 'next/server';

const aj = arcjet({
  key: process.env.ARCJET_KEY!,
  rules: [
    shield({ mode: 'LIVE' }),
    detectBot({
      mode: 'LIVE',
      allow: ['CATEGORY:SEARCH_ENGINE'],
    }),
  ],
});

export async function middleware(request: Request) {
  const decision = await aj.protect(request);
  
  if (decision.isDenied()) {
    return NextResponse.json(
      { error: 'Access denied' },
      { status: 403 }
    );
  }
  
  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};
```

---

## Input/Output Guardrails

### Input Sanitization

All user input MUST pass through sanitization.

```typescript
// src/lib/ai/guardrails.ts
export const guardrails = {
  input: {
    sanitize: (input: string): string => {
      // Remove potential prompt injection patterns
      // Strip HTML/script tags
      // Limit length
      return sanitized;
    },
    
    validate: (input: string): boolean => {
      // Check for malicious patterns
      // Verify length limits
      return isValid;
    }
  },
  
  output: {
    piiRedaction: (output: string): string => {
      // Redact emails, phone numbers, SSNs
      // Mask credit card numbers
      return redacted;
    }
  }
};
```

### Usage

```typescript
// In API route
import { guardrails } from '@/lib/ai/guardrails';

const sanitizedInput = guardrails.input.sanitize(userMessage);

// Before sending to client
const safeOutput = guardrails.output.piiRedaction(aiResponse);
```

---

## Caching Strategy

| Data Type | Strategy | TTL | Provider |
|-----------|----------|-----|----------|
| Embeddings | Redis | 24h | Valkey (Upsun) |
| RAG results | LRU | 1h | In-memory |
| Form schemas | ISR | 1h | CDN |
| User sessions | Redis | 30m | Valkey (Upsun) |
| AI responses | No cache | - | - |

### Implementation

```typescript
// src/lib/cache.ts
import { LRUCache } from 'lru-cache';

export const ragCache = new LRUCache<string, string[]>({
  max: 500,
  ttl: 1000 * 60 * 60, // 1 hour
});

export const getFromCache = async (key: string) => {
  const cached = ragCache.get(key);
  if (cached) return cached;
  
  const result = await fetchFromChromaDB(key);
  ragCache.set(key, result);
  return result;
};
```

---

## Production Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                      Edge Layer                             │
│  Fastly CDN (Upsun) / Ingress → Rate Limit → Bot Detection  │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      Cache Layer                            │
│  Redis (Upstash or Upsun Redis service)                     │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      Application Layer                      │
│  Next.js Containers → Connection Pooling                    │
└─────────────────────┬───────────────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────────────┐
│                      Data Layer                             │
│  ChromaDB (Upsun service / K8s StatefulSet)                 │
└─────────────────────────────────────────────────────────────┘
```

---

## Request Fingerprinting

Identify requests for rate limiting without requiring authentication.

```typescript
// src/lib/fingerprint.ts
import { headers } from 'next/headers';

export async function getFingerprint(request: Request): Promise<string> {
  const headersList = headers();
  
  const components = [
    headersList.get('x-forwarded-for'),
    headersList.get('user-agent'),
    headersList.get('accept-language'),
  ].filter(Boolean);
  
  // Hash the components
  const encoder = new TextEncoder();
  const data = encoder.encode(components.join('|'));
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}
```

---

## Error Handling

Never expose internal errors to clients.

```typescript
// In API routes
try {
  // Process request
} catch (error) {
  console.error('Internal error:', error);
  
  // Generic error to client
  return new Response(
    JSON.stringify({ error: 'Internal server error' }),
    { status: 500 }
  );
}
```

---

## Deployment Checklist

Before deploying to production:

- [ ] All environment variables set in Upsun
- [ ] Rate limiting configured and tested
- [ ] Bot protection enabled
- [ ] PII redaction verified
- [ ] Input sanitization in place
- [ ] Error logging configured
- [ ] Health checks responding
- [ ] SSL/TLS configured
- [ ] CORS properly restricted
- [ ] Content Security Policy headers set

---

## Monitoring

### Observability

```bash
pnpm i @opentelemetry/api @vercel/otel
```

```typescript
// instrumentation.ts
import { registerOTel } from '@vercel/otel';

export function register() {
  registerOTel({
    serviceName: 'ai-forms',
  });
}
```

### Key Metrics

| Metric | Threshold | Action |
|--------|-----------|--------|
| Response time | > 500ms | Investigate |
| Error rate | > 1% | Alert |
| Rate limit hits | > 10% | Increase limits or investigate abuse |
| Memory usage | > 80% | Scale horizontally |

---

## Incident Response

1. **Detection**: Monitoring alerts
2. **Triage**: Assess severity and impact
3. **Mitigation**: Rate limit, block IPs, disable features
4. **Resolution**: Fix root cause
5. **Post-mortem**: Document and prevent recurrence
