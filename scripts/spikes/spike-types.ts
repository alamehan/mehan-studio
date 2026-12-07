export type SpikeStatus = "PASS" | "PASS_WITH_FALLBACK" | "FAIL";

export interface SpikeReceipt {
  id: "U-01" | "U-02" | "U-03" | "U-04" | "U-05" | "U-06";
  title: string;
  status: SpikeStatus;
  elapsedMs: number;
  metrics: Record<string, string | number | boolean | null>;
  notes: string[];
}
