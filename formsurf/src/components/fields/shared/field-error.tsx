/**
 * FieldError - the message a field shows once it has been rejected.
 *
 * Not a live region. The message is linked from the control through
 * `aria-describedby`, so a screen reader hears it whenever the control takes
 * focus — which is how every rejection reaches the user: the wizard's error
 * summary takes focus on a refused Next or submit and links here, and a
 * blur-time rejection is read the moment the user returns to the field.
 *
 * `role="alert"` used to be here. It fired one assertive announcement per
 * rejected field, in the same millisecond, none naming its field, each
 * cutting the previous one off — and it competed with the summary's own
 * focus announcement. One announcer per event: the summary.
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
      data-field-error=""
      className="text-sm font-medium text-digg-error-text"
    >
      {message}
    </p>
  );
}
