import { cn } from "@/lib/utils";

type AssistantIconProps = {
  className?: string;
};

export function AssistantIcon({ className }: AssistantIconProps) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 80 80"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("size-20", className)}
    >
      <path
        d="M40 8C24.536 8 12 20.536 12 36c0 8.2 3.4 15.6 8.9 20.9L16 68l12.4-5.2C33.2 66.6 36.5 67 40 67c15.464 0 28-12.536 28-28S55.464 8 40 8Z"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M28 34c0-1.1.9-2 2-2h20c1.1 0 2 .9 2 2v2c0 1.1-.9 2-2 2H30c-1.1 0-2-.9-2-2v-2Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="32" cy="32" r="2" fill="currentColor" />
      <circle cx="48" cy="32" r="2" fill="currentColor" />
      <path
        d="M34 42c2.5 2 9.5 2 12 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M34 24c2-3 10-3 12 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
