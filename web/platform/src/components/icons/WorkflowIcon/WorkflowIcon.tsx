import type { IconProps } from "../IconProps";

export function WorkflowIcon(props: Readonly<IconProps>) {
  return (
    <svg
      {...props}
      aria-hidden="true"
      data-icon="workflow"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="8" y="3" width="8" height="5" rx="1" />
      <rect x="2.5" y="16" width="7" height="5" rx="1" />
      <rect x="14.5" y="16" width="7" height="5" rx="1" />
      <path d="M12 8v4m-6 4v-3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v3" />
    </svg>
  );
}
