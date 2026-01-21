---
name: effect-patterns
description: Effect library patterns for typed error handling and dependency injection. Use when implementing services, handling errors, or working with Effect-based code.
triggers:
  - editing files in src/lib/effect/
  - files using Effect or pipe imports
  - implementing error handling
  - creating services or layers
---

# Effect Patterns

This skill covers the Effect library patterns used in this project for explicit, typed error handling and dependency injection.

## Philosophy

Use Effect for explicit, typed error handling. No silent failures. Define services and layers in accordance with Effect best practices and structure the application around Effect-style typed error handling and dependency injection support.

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
- Effects are run at the edge of the client layer
- Use `Effect.runPromise` for async operations

### API Layer
- Route handlers use Effect for request processing
- Errors are mapped to appropriate HTTP responses

### AI Layer
- AI operations wrapped in Effect for retry and error handling
- Rate limiting and guardrails as Effect middleware

## Verification Checklist

- [ ] No try/catch blocks that silently swallow errors
- [ ] All errors have typed error classes
- [ ] Services defined using Context.Tag pattern
- [ ] Effects composed with pipe, not nested callbacks

## Do NOT

- Use try/catch that returns null or undefined
- Ignore error types in Effect.catchAll
- Run effects outside of proper boundaries
- Mix async/await with Effect without proper bridging
