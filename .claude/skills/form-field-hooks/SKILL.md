---
name: form-field-hooks
description: Hook specifications for AI-interactive form fields. Covers rendering optimization, handler registration, and field isolation patterns.
triggers:
  - editing files in src/hooks/
  - editing files in src/components/inputs/
  - implementing new form input types
  - debugging re-render issues in forms
---

# Form Field Hooks

This skill covers the hook architecture for AI-interactive form fields, including rendering optimization patterns and handler specifications.

## Rendering Optimization Architecture

The form system is designed to prevent cascading re-renders when:

1. Users type in any field (keystroke isolation)
2. AI tools suggest edits or highlight fields (per-field updates only)
3. AI responses stream back from the server

**Key Principle**: React Hook Form handles values via refs (no re-renders), while AI state (suggestions, highlights) is isolated per-field via local state.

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

## Hook Specifications

### useFieldHandlers - Ref-Based Handler Registry

Context provider that stores field handlers in a Map ref (not state). AI tools call handlers directly without triggering provider re-renders.

```typescript
type FieldHandler = {
  suggestEdit: (value: FieldValue) => void;  // AI suggests a value
  highlight: () => void;                      // AI highlights field
  getMetadata: () => FieldMetadata;           // Get current AI state
};

// Provider API
const {
  registerHandler,   // Called by useFieldState on mount
  unregisterHandler, // Called on unmount
  getHandler,        // AI tools use this to call field handlers
  getAllFieldIds,    // List all registered fields
  getAllMetadata,    // Collect AI state for context building
} = useFieldHandlers();
```

**Why refs, not state**: When an AI tool calls `getHandler(fieldId).suggestEdit(value)`, only that specific field re-renders. The registry itself never re-renders.

### useFieldState - Per-Field State Hook

Combines RHF's useController with local AI state. Each field manages its own suggestion/highlight state independently.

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
  editSuggestion,      // { status, originalValue, suggestedValue }
  confirmEditSuggestion,
  rejectEditSuggestion,
  clearHighlight,
} = useFieldState<string>('fieldName');
```

**Registration pattern**: On mount, registers handlers with FieldHandlersProvider.

```typescript
// Inside useFieldState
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

### useClientTools - AI Tool Execution Bridge

Provides ref-based callbacks for executing AI tools on the client.

```typescript
const { highlightField, suggestEdit, navigateForm } = useClientTools();

// Each returns a ref containing a callback
highlightField.current(fieldId: string) => string;
suggestEdit.current(fieldId: string, value: FieldValue) => string;
navigateForm.current(direction: 'next' | 'previous') => string;
```

**Execution flow**:

1. AI tool call arrives with fieldId and optional value
2. useClientTools calls getHandler(fieldId) from the registry
3. If handler exists, executes handler.highlight() or handler.suggestEdit(value)
4. If handler not found, returns error with list of available field IDs

**Error handling**: Returns descriptive strings for the AI:

- `'success'` - Tool executed successfully
- `'fieldId "X" not found. Available fields: a, b, c'` - Field not registered

## Type Definitions

```typescript
// Shared value type for all form fields
type FieldValue = string | string[] | boolean | number;

// AI suggestion state
type EditSuggestion = {
  status: 'pending' | 'confirmed' | 'rejected';
  originalValue: FieldValue;
  suggestedValue: FieldValue;
};

// Internal hook state (returned by getMetadata)
type FieldMetadata = {
  isHighlighted: boolean;
  editSuggestion: EditSuggestion | null;
};

// API payload structure (sent to /api/chat)
type Field = {
  value: FieldValue;
  isHighlighted?: boolean;
  editSuggestion?: string;
};
```

## Input Components

All inputs use AIInputWrapper which consumes useFieldState and provides:

- isHighlighted - Visual highlighting when AI references a field
- editSuggestion - Display AI-generated suggestions with accept/reject UI
- error - Real-time validation error display with role="alert"

## Verification Checklist

- [ ] No cascading re-renders when AI tool is invoked
- [ ] Handler registration works correctly in useEffect
- [ ] Field isolation confirmed with React DevTools
- [ ] Handlers use refs, not state, in FieldHandlersProvider

## Do NOT

- Store AI field state in form-level or provider-level state (causes full re-renders)
- Bypass useFieldState hook for input components
- Use useState in FieldHandlersProvider (must be ref-based)
