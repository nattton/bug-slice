import type { BoothState } from "../types/booth";

export const boothQueryKeys = {
  state: ["booth", "state"] as const,
};

export async function fetchBoothState(): Promise<BoothState> {
  const res = await fetch("/api/state", {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Failed to load booth state (${res.status})`);
  }
  return (await res.json()) as BoothState;
}
