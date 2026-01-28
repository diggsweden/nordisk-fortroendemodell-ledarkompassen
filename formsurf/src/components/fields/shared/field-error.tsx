/**
 * FieldError - Accessible error message component for form fields.
 */

type FieldErrorProps = {
  id: string;
  message?: string;
};

export function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null;

  return (
    <p
      id={id}
      role="alert"
      className="text-sm font-medium text-red-600 dark:text-red-400"
    >
      {message}
    </p>
  );
}
