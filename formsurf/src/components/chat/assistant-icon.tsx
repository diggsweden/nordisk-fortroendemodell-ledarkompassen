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
        d="M24 40c-3.5-.2-5.8-2.8-5-6.2-2.8-1.2-3.2-4.8-.5-6.6-1.7-3.2.7-6.6 4.7-6.2.8-3.6 4.6-5.8 8.4-4.4 1.6-3 5.4-3.6 8.4-1 3-2.6 6.8-2 8.4 1 3.8-1.4 7.6.8 8.4 4.4 4-.4 6.4 3 4.7 6.2 2.7 1.8 2.3 5.4-.5 6.6.8 3.4-1.5 6-5 6.2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M40 16.8V40"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M31.5 19c-6.5 3.2-7.8 12.2-4 19M36.2 18.6c-3.8 5.2-3.8 13.4-.6 20.6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <path
        d="M48.5 19c6.5 3.2 7.8 12.2 4 19M43.8 18.6c3.8 5.2 3.8 13.4.6 20.6"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <rect
        x="23"
        y="40"
        width="34"
        height="15.5"
        rx="6.5"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M23 45.2c-2.6.2-4.2 1.8-4.2 4s1.6 3.8 4.2 4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M57 45.2c2.6.2 4.2 1.8 4.2 4s-1.6 3.8-4.2 4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="32.5" cy="46.6" r="2.15" fill="currentColor" />
      <circle cx="47.5" cy="46.6" r="2.15" fill="currentColor" />
      <path
        d="M34 51.4c2.4 2.6 9.6 2.6 12 0"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
