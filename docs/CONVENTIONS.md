# Code Conventions

> Source of truth: [CLAUDE.md](../CLAUDE.md) sections "Key Conventions", "Do NOT"
>
> See also: `.claude/skills/effect-ts/SKILL.md` for Effect library patterns

---

## File Naming

### Directory Structure

- Use named files, not just `index.ts(x)` in subdirectories
- Re-export from an index file only if necessary
- Co-locate tests with source files

```
# Good
src/components/inputs/
├── wrapper.tsx
├── wrapper.test.tsx
├── text-input.tsx
├── select-input.tsx
└── index.ts          # Re-exports if needed

# Bad
src/components/inputs/
└── index.tsx         # Single index file with everything
```

### Naming Conventions

| Type       | Convention                  | Example             |
| ---------- | --------------------------- | ------------------- |
| Components | PascalCase                  | `AITextInput.tsx`   |
| Utilities  | camelCase                   | `formatDate.ts`     |
| Hooks      | camelCase with `use` prefix | `useFormContext.ts` |
| Types      | PascalCase                  | `FormContext.ts`    |
| Constants  | SCREAMING_SNAKE             | `MAX_RETRIES`       |

---

## Zod v4 Schema Patterns

Schemas use `formRegistry.register()` for typed metadata:

### Field-Specific Metadata

```typescript
import { formRegistry } from "@/lib/schemas";

const formSchema = z.object({
  email: z.email().register(formRegistry, {
    inputType: "email",
    labelKey: "fields.email.label",
    placeholderKey: "fields.email.placeholder",
    aiHint: "Validate format and suggest corrections",
    dependencies: ["firstName", "lastName"],
  }),

  role: z.enum(["admin", "user", "guest"]).register(formRegistry, {
    inputType: "select",
    labelKey: "fields.role.label",
    options: [
      { value: "admin", labelKey: "fields.role.options.admin" },
      { value: "user", labelKey: "fields.role.options.user" },
    ],
  }),
});
```

### Input Types

| Type                                                            | Description                | Options Required |
| --------------------------------------------------------------- | -------------------------- | ---------------- |
| `text`, `email`, `password`, `tel`, `url`, `number`, `textarea` | Text-based inputs          | No               |
| `select`                                                        | Single-select dropdown     | Yes              |
| `radio`                                                         | Single-select button group | Yes              |
| `checkbox`                                                      | Boolean toggle             | No               |
| `checkbox-group`                                                | Multi-select checkboxes    | Yes              |

### Form Layout Options

Control field positioning with `gridColumn`:

```typescript
"first-name": z.string().register(formRegistry, {
  inputType: "text",
  labelKey: "fields.first-name.label",
  gridColumn: "half",  // Side-by-side with another "half" field
}),
"last-name": z.string().register(formRegistry, {
  inputType: "text",
  labelKey: "fields.last-name.label",
  gridColumn: "half",  // Next to first-name
}),
```

| `gridColumn`       | Behavior                        |
| ------------------ | ------------------------------- |
| `"full"` (default) | Spans both columns              |
| `"half"`           | Takes one column (side-by-side) |
| `"start"`          | First column only               |
| `"end"`            | Second column only              |

### Section Headers

Group fields under section headers using `sectionKey`:

```typescript
"organization-number": z.string().register(formRegistry, {
  inputType: "text",
  labelKey: "fields.organization-number.label",
  sectionKey: "sections.organization",  // Renders "Organization" header above
}),
```

Add section translations to messages:

```json
{
  "sections": {
    "organization": "Organization Details"
  }
}
```

### Multi-Column Options

For radio and checkbox-group, display options in columns:

```typescript
"affected-groups": z.array(z.string()).register(formRegistry, {
  inputType: "checkbox-group",
  labelKey: "fields.affected-groups.label",
  optionsColumns: 2,  // Display options in 2 columns
  options: [...]
}),
```

### Form-Global Metadata

```typescript
const formConfig = {
  name: "User Registration",
  description: "New user signup form",
  systemPrompt: "Help users complete registration accurately.",
};
```

---

## AIInputWrapper Pattern

All form inputs must use the `AIInputWrapper` component.

### Required Props

| Prop              | Type      | Purpose                           |
| ----------------- | --------- | --------------------------------- |
| `fieldName`       | `string`  | Field identifier for AI targeting |
| `validationError` | `string?` | Error message to display          |

### Provided Features

| Feature           | Description                                  |
| ----------------- | -------------------------------------------- |
| `isHighlighted`   | Visual highlighting when AI references field |
| `aiSuggestion`    | Display AI-generated suggestions             |
| `validationError` | Real-time error with `role="alert"`          |

### Example Implementation

```tsx
import { AIInputWrapper } from "@/components/inputs/wrapper";
import { Input } from "@/components/ui/input";

export function AITextInput({ name, ...props }) {
  const { register, formState } = useFormContext();

  return (
    <AIInputWrapper
      fieldName={name}
      validationError={formState.errors[name]?.message}
    >
      <Input {...register(name)} {...props} />
    </AIInputWrapper>
  );
}
```

---

## Server-Only Modules

For modules that must only run on the server, use the `server-only` package instead of comments:

```typescript
import "server-only";

// Rest of the module...
```

This causes a **build-time error** if the module is accidentally imported from a client component.

**Do NOT** rely on comments like `// SERVER-SIDE USE ONLY` - they are not enforced.

### When to Use

Add `import "server-only"` to any module that:

- Uses Node.js APIs (`fs`, `path`, `crypto`, etc.)
- Contains database clients or storage services
- Imports secrets from environment variables
- Contains Effect services (`src/lib/effect/`)
- Contains AI/LLM utilities with API keys

---

## Effect Error Handling (Server-Side Only)

Use Effect for explicit, typed error handling **on the server only**. No silent failures.

> **Important**: Effect is used exclusively for server-side code (API routes, server actions, AI services). Client components use standard React patterns and communicate with the server via Server Actions.

### Where to Use Effect

| Location                        | Use Effect? |
| ------------------------------- | ----------- |
| `src/app/api/**`                | Yes         |
| Server Actions (`'use server'`) | Yes         |
| `src/lib/effect/`               | Yes         |
| `src/lib/ai/`                   | Yes         |
| React components                | No          |
| Client hooks                    | No          |

### Basic Pattern (Server)

```typescript
// In API route or server action
import { Effect, pipe } from "effect";

const result = pipe(
  fetchData(),
  Effect.mapError(handleError),
  Effect.runPromise
);
```

### Server Action Pattern

```typescript
// src/app/actions/form.ts
"use server";

import { Effect, pipe } from "effect";
import { FormService, MainLive } from "@/lib/effect";

export async function submitForm(data: FormData) {
  const program = pipe(
    FormService.submit(data),
    Effect.catchAll((e) => Effect.succeed({ error: e.message }))
  );
  return Effect.runPromise(Effect.provide(program, MainLive));
}
```

### Client Component (No Effect)

```tsx
"use client";

import { submitForm } from "@/app/actions/form";
import { useState } from "react";

export function Form() {
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (data: FormData) => {
    const result = await submitForm(data);
    if ("error" in result) {
      setError(result.error);
    }
  };
  // ...
}
```

---

## Styling

### Use Tailwind Classes

```tsx
// Good
<div className="flex items-center gap-4 p-4 bg-white rounded-lg shadow">
  <Input className="w-full" />
</div>

// Bad - No inline styles
<div style={{ display: 'flex', padding: '16px' }}>
  <Input style={{ width: '100%' }} />
</div>
```

### Component Variants

Use `cva` or `class-variance-authority` for component variants:

```typescript
import { cva } from "class-variance-authority";

const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-md font-medium",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground",
        outline: "border border-input bg-background",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);
```

---

## Import Organization

```typescript
// 1. React/Next.js
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

// 2. External libraries
import { z } from "zod";
import { Effect, pipe } from "effect";

// 3. Internal aliases (@/)
import { Button } from "@/components/ui/button";
import { AIInputWrapper } from "@/components/inputs/wrapper";

// 4. Relative imports
import { formSchema } from "./schema";
import type { FormProps } from "./types";
```

---

## Do / Don't Summary

| Do                                          | Don't                                |
| ------------------------------------------- | ------------------------------------ |
| Use `jose` for JWT operations               | Use `jsonwebtoken` (CommonJS issues) |
| Use named files in subdirectories           | Create only `index.ts(x)`            |
| Use Tailwind classes                        | Use inline styles                    |
| Use native HTML elements                    | Use ARIA when native element exists  |
| Add a11y attributes to interactive elements | Skip accessibility attributes        |
| Use Effect for server-side error handling   | Silently catch and ignore errors     |
| Test repository code                        | Test pnpm package internals          |
| Use `.meta()` for AI field hints            | Store AI metadata separately         |
| Run `pnpm licenses list`                    | Add deps without checking licenses   |

---

## TypeScript Guidelines

### Running TypeScript Checks

There is no dedicated `typecheck` script in `formsurf`. To run a TypeScript-only check:

```bash
pnpm -C formsurf exec tsc -p tsconfig.json --noEmit
```

If you run `pnpm -C formsurf build`, note that `next/font/google` may require network access to fetch fonts (e.g. Geist). In restricted/offline environments you can still typecheck with `tsc --noEmit`.

### Strict Mode

- Enable `strict: true` in tsconfig
- Never use `@ts-ignore`
- Prefer `unknown` over `any`

### Type Exports

```typescript
// Export types explicitly
export type { FormContext, FieldState } from "./types";

// Re-export with type modifier
export { type FormProps } from "./form";
```

### Inference over Annotation

```typescript
// Good - let TypeScript infer
const formSchema = z.object({ ... });
type FormData = z.infer<typeof formSchema>;

// Avoid redundant annotations
const value = 'hello'; // not: const value: string = 'hello';
```
