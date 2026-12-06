/// <reference types="astro/client" />
/// <reference types="vite/client" />

type UmamiTrackData = Record<string, string | number | boolean>;
type UmamiTrackPayload = Record<string, unknown>;

interface Window {
  umami?: {
    track(name: string, data?: UmamiTrackData): Promise<void>;
    track(callback: (props: UmamiTrackPayload) => UmamiTrackPayload): Promise<void>;
  };
}
