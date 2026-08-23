export type Tone = "success" | "warning" | "danger" | "neutral";

export interface DashboardStatusItem {
  label: string;
  value: string;
  tone: Tone;
}

export interface DashboardCommandHint {
  id: string;
  label: string;
  command: string;
  mutates: boolean;
}
