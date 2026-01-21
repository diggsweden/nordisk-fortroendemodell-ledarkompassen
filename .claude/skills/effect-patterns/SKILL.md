---
name: effect-patterns
description: Effect library patterns for server-side typed error handling and dependency injection. Use when implementing API routes, server actions, or AI layer services.
triggers:
  - editing files in src/lib/effect/
  - editing files in src/app/api/
  - editing server actions
  - files using Effect or pipe imports
  - implementing server-side error handling
  - creating services or layers
---

# Effect Patterns (Server-Side Only)

This skill covers the Effect library patterns used in this project for explicit, typed error handling and dependency injection **on the server side**.

## Scope

**Use Effect for:**
- API route handlers (`src/app/api/`)
- Server Actions
- AI layer services (LLM calls, RAG queries)
- Server-side data fetching and processing

**Do NOT use Effect for:**
- React components (client or server components)
- Client-side hooks
- Client-to-server communication (use Server Actions instead)

## Philosophy

Use Effect for explicit, typed error handling on the server. No silent failures. Define services and layers in accordance with Effect best practices.

## Basic Pattern

```typescript
import { Effect, pipe } from 'effect';

const result = pipe(
  fetchData(),
  Effect.mapError(handleError),
  Effect.runPromise
);
```

## Error Handling Pattern

Transform silent failures into explicit Effect errors:

```typescript
// Before: Silent failure (BAD)
async function fetchData() {
  try {
    return await api.get('/data');
  } catch {
    return null; // Silent failure
  }
}

// After: Explicit Effect handling (GOOD)
const fetchData = pipe(
  Effect.tryPromise({
    try: () => api.get('/data'),
    catch: (e) => new FetchError({ cause: e })
  }),
  Effect.mapError(handleError)
);
```

## Service Pattern

Define services as Effect layers for dependency injection:

```typescript
import { Context, Effect, Layer } from 'effect';

// Define the service interface
class ApiService extends Context.Tag('ApiService')<
  ApiService,
  {
    readonly get: (path: string) => Effect.Effect<Response, ApiError>;
    readonly post: (path: string, data: unknown) => Effect.Effect<Response, ApiError>;
  }
>() {}

// Implement the service
const ApiServiceLive = Layer.succeed(
  ApiService,
  {
    get: (path) => Effect.tryPromise({
      try: () => fetch(path),
      catch: (e) => new ApiError({ cause: e })
    }),
    post: (path, data) => Effect.tryPromise({
      try: () => fetch(path, { method: 'POST', body: JSON.stringify(data) }),
      catch: (e) => new ApiError({ cause: e })
    })
  }
);
```

## Custom Error Types

Define typed errors for explicit error handling:

```typescript
import { Data } from 'effect';

class FetchError extends Data.TaggedError('FetchError')<{
  readonly cause: unknown;
  readonly message?: string;
}> {}

class ValidationError extends Data.TaggedError('ValidationError')<{
  readonly field: string;
  readonly message: string;
}> {}

class NotFoundError extends Data.TaggedError('NotFoundError')<{
  readonly resource: string;
  readonly id: string;
}> {}
```

## Composing Effects

Chain effects with proper error handling:

```typescript
const program = pipe(
  validateInput(data),
  Effect.flatMap((validated) => saveToDatabase(validated)),
  Effect.flatMap((saved) => sendNotification(saved)),
  Effect.catchTag('ValidationError', (e) => 
    Effect.succeed({ error: e.message })
  ),
  Effect.catchTag('DatabaseError', (e) =>
    Effect.fail(new ServiceError({ cause: e }))
  )
);
```

## Integration with Three-Layer Architecture

### Client Layer
- **Do NOT use Effect** in client components
- Use standard React patterns (hooks, state, error boundaries)
- Communicate with server via Server Actions or fetch

### API Layer
- Route handlers use Effect for request processing
- Errors are mapped to appropriate HTTP responses
- `Effect.runPromise` at the route handler boundary

### AI Layer
- AI operations wrapped in Effect for retry and error handling
- Rate limiting and guardrails as Effect middleware

## Server Actions Pattern

Server Actions bridge client and server without Effect on the client:

```typescript
// src/app/actions/form.ts
'use server';

import { Effect, pipe } from 'effect';
import { FormService, MainLive } from '@/lib/effect';

export async function submitForm(data: FormData) {
  const program = pipe(
    FormService.submit(data),
    Effect.map((result) => ({ success: true, data: result })),
    Effect.catchAll((error) => Effect.succeed({ success: false, error: error.message }))
  );
  
  return Effect.runPromise(Effect.provide(program, MainLive));
}
```

```tsx
// src/components/form.tsx (Client Component)
'use client';

import { submitForm } from '@/app/actions/form';

export function Form() {
  const handleSubmit = async (data: FormData) => {
    const result = await submitForm(data);
    if (!result.success) {
      // Handle error with React state
    }
  };
  // ...
}
```

## Verification Checklist

- [ ] Effect code is only in server-side files (API routes, server actions, lib/)
- [ ] No Effect imports in React components or client hooks
- [ ] No try/catch blocks that silently swallow errors (server-side)
- [ ] All errors have typed error classes
- [ ] Services defined using Context.Tag pattern
- [ ] Effects composed with pipe, not nested callbacks

## Do NOT

- Use Effect in React components (client or server components)
- Import Effect in client-side hooks
- Use try/catch that returns null or undefined
- Ignore error types in Effect.catchAll
- Run effects outside of proper boundaries (API route or server action)
- Mix async/await with Effect without proper bridging
