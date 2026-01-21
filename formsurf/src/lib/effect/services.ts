/**
 * Server-side service pattern templates for dependency injection.
 * 
 * IMPORTANT: These services are for SERVER-SIDE USE ONLY.
 * - Use in API routes (src/app/api/)
 * - Use in Server Actions ('use server')
 * - Do NOT import in React components or client-side code
 * 
 * Services are defined using Effect's Context.Tag pattern.
 * Add services here as needed during implementation.
 */

// Services will be added here as the application develops.
// Example pattern:
//
// import { Context, Effect, Layer } from 'effect';
//
// export class MyService extends Context.Tag('MyService')<
//   MyService,
//   {
//     readonly doSomething: (input: string) => Effect.Effect<Result, MyError>;
//   }
// >() {}
//
// export const MyServiceLive = Layer.succeed(MyService, {
//   doSomething: (input) => Effect.succeed({ result: input })
// });
