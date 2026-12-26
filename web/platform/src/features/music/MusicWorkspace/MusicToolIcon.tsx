import type { MusicOperationID } from "./MusicWorkspace";

export type MusicToolIconKind = MusicOperationID | "own_lyrics" | "instrumental" | "settings";

const paths: Record<MusicToolIconKind, string> = {
  generate: "M9 17V6l10-2v11M9 9l10-2M9 17a3 2 0 1 1-3-2 3 2 0 0 1 3 2ZM19 15a3 2 0 1 1-3-2 3 2 0 0 1 3 2ZM3 6h4M5 4v4",
  own_lyrics: "M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h13v-5M8 8h4M8 12h3M8 16h1M12 16l1-4 5.5-5.5 3 3L16 15l-4 1Zm4.8-7.8 3 3",
  instrumental: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 7v7m4-7v7m4-7v7M7 5v7h2V5m6 0v7h2V5",
  lyrics: "M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9m-1-18 5 5m-5-5v5h5v4M8 9h3m-3 4h5m5 7v-6l4-1v6m-4 1a1.5 1 0 1 1-3 0 1.5 1 0 0 1 3 0Zm4-1a1.5 1 0 1 1-3 0 1.5 1 0 0 1 3 0Z",
  sounds: "M2 12h3l2.5-6 3 12 3.5-13 3 11 2-4h3m-3-6h4m-2-2v4",
  cover: "M5 7a8.5 8.5 0 0 1 14.5 1M20 4v4h-4M19 17a8.5 8.5 0 0 1-14.5-1M4 20v-4h4m7-4a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
  mashup: "M3 6h5c4 0 4 12 8 12h5m-3-3 3 3-3 3M3 18h5c4 0 4-12 8-12h5m-3-3 3 3-3 3",
  stems: "M3 12h5m0 0c3 0 3-6 6-6h3m-9 6c3 0 3 6 6 6h3m4-12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-4 10v4m3-5v6m3-4v2",
  stems_all: "M3 12h5m0 0 4-7h4m-8 7h8m-8 0 4 7h4m2-16h4v4h-4Zm0 7h4v4h-4Zm0 7h4v4h-4Z",
  add_vocals: "M8 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 8a6 6 0 0 0 12 0m-6 6v4m-3 0h6m7-14h5m-2.5-2.5v5",
  add_instrumental: "M3 8h9m-9 4h9m-9 4h6m9 2V9l4-1m-4 10a2.5 2 0 1 1-2.5-2 2.5 2 0 0 1 2.5 2ZM6 3v4M4 5h4",
  upload_cover: "M9 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3m-4-7V2m-3 3 3-3 3 3m-1 9a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-4 0a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z",
  upload_extend: "M8 10V3m-3 3 3-3 3 3M3 14h3l2-3 2 7 2-4h2m2 0h5m-2.5-2.5v5M3 18v3h18v-3",
  inspo: "M13 2l1.8 5.2L20 9l-5.2 1.8L13 16l-1.8-5.2L6 9l5.2-1.8L13 2ZM3 14v4m-2-2h4m13 1v5m-2.5-2.5h5",
  upload: "M12 15V3m-4 4 4-4 4 4M3 14v5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5m-15 2h2m8 0h2",
  create_model: "M7 6 17 6m2 3v6m-4 4H9m-4-4V9m2-3a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm14 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm0 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM9 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm3-8 2 2-2 2-2-2 2-2Z",
  extend: "M3 12h2l2-5 3 10 2-5h8m-3-3 3 3-3 3m4-10v2m0 10v2",
  remaster: "M5 18 17 6m-9 9 2 2m4-14 3 3 3-3m0 5 2 2-2 2M4 5l2 2-2 2M3 20l2 2 2-2",
  upsample_tags: "M3 5h7l8 8-5 5-10-10V5Zm4 3h.01M16 5h6m-3-3v6m-2 12h4m-2-2v4",
  add_stem: "M3 5h13M3 9h10M3 13h7m-7 4h7m7-5v8m-4-4h8",
  voice: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Zm-6 8a6 6 0 0 0 12 0m-6 6v4m-3 0h6M3 7v3m18-3v3",
  persona: "M4 7V5a2 2 0 0 1 2-2h2m8 0h2a2 2 0 0 1 2 2v2m0 10v2a2 2 0 0 1-2 2h-2m-8 0H6a2 2 0 0 1-2-2v-2m11-7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm-7 7c1.5-3 6.5-3 8 0",
  replace_section: "M3 6h18M3 18h18m-14-6h10m-3-3 3 3-3 3M6 3v6m12 6v6",
  remove_section: "M3 6h18M3 18h18m-13-8v4m8-4v4m-5-3 2 2m0-2-2 2",
  crop: "M7 3v14h14M3 7h14v14M11 13l2-2",
  fade_in: "M3 4v16h18M6 16v-2m4 2v-4m4 4V9m4 7V6",
  fade_out: "M3 4v16h18M6 16V6m4 10V9m4 7v-4m4 4v-2",
  adjust_speed: "M4 17a8 8 0 1 1 16 0M12 14l4-5m-8 8h8M5 9l1 1m13-1-1 1m-6-4v2",
  concat: "M9 12H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2m3 4h4a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2m-4-4h8",
  sample: "M5 6H3v12h2m14-12h2v12h-2M6 12h2l2-4 3 8 2-4h3",
  midi: "M3 5h18v14H3Zm5 0v8m4-8v8m4-8v8m-8 2v4m4-4v4m4-4v4",
  aligned_lyrics: "M3 5h12M3 9h9m-9 4h5m-5 4h5m14-1a5 5 0 1 1-10 0 5 5 0 0 1 10 0Zm-5-3v3h2",
  bpm: "M9 4h6l4 16H5L9 4Zm3 12 5-9m-10 9h10m-5-8h.01m-2 3h.01",
  generate_video: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm6 4 5 3-5 3V9Zm-7-1h3m-3 8h3m12-8h3m-3 8h3",
  export: "M11 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4m-11-3h12m-4-4 4 4-4 4",
  settings: "M4 6h16M4 12h16M4 18h16M9 3v6m6 0v6m-6 0v6",
};

export function MusicToolIcon({ kind }: Readonly<{ kind: MusicToolIconKind }>) {
  return (
    <svg aria-hidden="true" focusable="false" data-icon={kind} fill="none" viewBox="0 0 24 24"
      stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[kind]} />
    </svg>
  );
}
