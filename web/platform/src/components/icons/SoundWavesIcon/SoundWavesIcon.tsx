import type { IconProps } from "../IconProps";

export function SoundWavesIcon(props: Readonly<IconProps>) {
  return (
    <svg
      {...props}
      aria-hidden="true"
      data-icon="sound-waves"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9a4 4 0 0 1 0 6" />
      <path d="M10 6a8 8 0 0 1 0 12" />
      <path d="M14 3a12 12 0 0 1 0 18" />
    </svg>
  );
}
