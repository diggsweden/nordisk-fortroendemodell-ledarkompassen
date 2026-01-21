/**
 * Server-side Effect library utilities for typed error handling and dependency injection.
 * 
 * IMPORTANT: These utilities are for SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 *
 * @example Server Action usage
 * ```typescript
 * // src/app/actions/data.ts
 * 'use server';
 * 
 * import { ValidationError, HttpClient, MainLive } from '@/lib/effect';
 * import { Effect, pipe } from 'effect';
 *
 * export async function fetchData() {
 *   const program = pipe(
 *     HttpClient.get('/api/data'),
 *     Effect.catchTag('NetworkError', (e) =>
 *       Effect.succeed({ error: e.message ?? 'Network error' })
 *     )
 *   );
 *   return Effect.runPromise(Effect.provide(program, MainLive));
 * }
 * ```
 */

// Error types
export {
  // Validation
  ValidationError,
  SchemaError,
  // AI/LLM
  AIError,
  RateLimitError,
  GuardrailError,
  // Resources
  NotFoundError,
  ConfigurationError,
  // Forms
  FormSubmissionError,
  // Union type
  type AppError
} from './errors';

// Services will be exported here as they are implemented
// export { MyService, MyServiceLive } from './services';
