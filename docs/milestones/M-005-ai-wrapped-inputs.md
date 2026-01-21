# M-005: AI-Wrapped Input Components

> Design spec for hook architecture. Delete this file after milestone completion.

---

## Goal

Implement the hook system for AI-interactive form fields with render isolation. When complete, AI tools can highlight fields and suggest edits without causing cascading re-renders.

## Architecture

```
FieldHandlersProvider
  Ref-based registry (no state) for AI tool -> field calls
                      |
                      | getHandler(fieldId)
                      v
              useFieldState (per field)
  +------------------+  +----------------------------------+
  | RHF useController|  | Local State (isolated)           |
  | - value (ref)    |  | - isHighlighted                  |
  | - onChange       |  | - editSuggestion                 |
  | - error          |  | - confirm/reject callbacks       |
  +------------------+  +----------------------------------+
```

**Key Principle**: React Hook Form handles values via refs (no re-renders), while AI state (suggestions, highlights) is isolated per-field via local state.

---

## Files to Create

| File | Purpose |
|------|---------|
| `src/hooks/types.ts` | Shared type definitions |
| `src/hooks/useFieldHandlers.tsx` | Context provider + ref-based registry |
| `src/hooks/useFieldState.tsx` | Per-field RHF + AI state hook |
| `src/hooks/useClientTools.tsx` | AI tool execution bridge |
| `src/hooks/index.ts` | Public exports |

---

## Implementation Order

### Step 1: Type Definitions (`src/hooks/types.ts`)

```typescript
// Shared value type for all form fields
export type FieldValue = string | string[] | boolean | number;

// AI suggestion state
export type EditSuggestion = {
  status: 'pending' | 'confirmed' | 'rejected';
  originalValue: FieldValue;
  suggestedValue: FieldValue;
};

// Internal hook state (returned by getMetadata)
export type FieldMetadata = {
  isHighlighted: boolean;
  editSuggestion: EditSuggestion | null;
};

// API payload structure (sent to /api/chat)
export type Field = {
  value: FieldValue;
  isHighlighted?: boolean;
  editSuggestion?: string;
};

// Handler registered by each field
export type FieldHandler = {
  suggestEdit: (value: FieldValue) => void;
  highlight: () => void;
  getMetadata: () => FieldMetadata;
};
```

---

### Step 2: Field Handlers Provider (`src/hooks/useFieldHandlers.tsx`)

Context provider storing handlers in a `Map` ref (not state).

```typescript
// Provider API
const {
  registerHandler,   // Called by useFieldState on mount
  unregisterHandler, // Called on unmount
  getHandler,        // AI tools use this to call field handlers
  getAllFieldIds,    // List all registered fields
  getAllMetadata,    // Collect AI state for context building
} = useFieldHandlers();
```

**Critical**: Use `useRef<Map<string, FieldHandler>>` — never `useState`. The registry must not trigger re-renders when handlers are added/removed.

---

### Step 3: Per-Field State Hook (`src/hooks/useFieldState.tsx`)

Combines RHF's `useController` with local AI state.

```typescript
const {
  // RHF field props (ref-based, no re-render on keystroke)
  value,
  onChange,
  onBlur,
  ref,
  error,

  // AI state (local, isolated per-field)
  isHighlighted,
  editSuggestion,
  confirmEditSuggestion,
  rejectEditSuggestion,
  clearHighlight,
} = useFieldState<string>('fieldName');
```

**Registration pattern**:

```typescript
useEffect(() => {
  registerHandler(fieldId, {
    suggestEdit: (suggestedValue) => {
      setEditSuggestion({ status: 'pending', originalValue, suggestedValue });
      setValue(fieldId, suggestedValue); // Update RHF
    },
    highlight: () => setIsHighlighted(true),
    getMetadata: () => metadataRef.current,
  });
  return () => unregisterHandler(fieldId);
}, [fieldId, ...]);
```

---

### Step 4: Client Tools Hook (`src/hooks/useClientTools.tsx`)

Ref-based callbacks for AI tool execution.

```typescript
const { highlightField, suggestEdit, navigateForm } = useClientTools();

// Each returns a ref containing a callback
highlightField.current(fieldId: string) => string;
suggestEdit.current(fieldId: string, value: FieldValue) => string;
navigateForm.current(direction: 'next' | 'previous') => string;
```

**Execution flow**:

1. AI tool call arrives with `fieldId` and optional `value`
2. `useClientTools` calls `getHandler(fieldId)` from the registry
3. If handler exists, executes `handler.highlight()` or `handler.suggestEdit(value)`
4. If handler not found, returns error with list of available field IDs

**Return values**:

- `'success'` — Tool executed successfully
- `'fieldId "X" not found. Available fields: a, b, c'` — Field not registered

---

### Step 5: Public Exports (`src/hooks/index.ts`)

```typescript
export { FieldHandlersProvider, useFieldHandlers } from './useFieldHandlers';
export { useFieldState } from './useFieldState';
export { useClientTools } from './useClientTools';
export type {
  FieldValue,
  EditSuggestion,
  FieldMetadata,
  Field,
  FieldHandler,
} from './types';
```

---

## Verification

- No cascading re-renders when AI tool is invoked
- Handler registration works correctly in useEffect
- Field isolation confirmed with React DevTools
- Handlers use refs, not state, in FieldHandlersProvider
- TypeScript compiles with strict mode
- Unit tests for each hook

---

## Do NOT

- Store AI field state in form-level or provider-level state (causes full re-renders)
- Bypass `useFieldState` hook for input components
- Use `useState` in `FieldHandlersProvider` (must be ref-based)

---

## Dependencies

- `react-hook-form` (already in stack)
- M-003 (Form Rendering Layer) should be complete first
