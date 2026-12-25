// The pretend host with settings that open it and a Sarvam that answers.
import { pretendHost as host } from "../scripts/pretend-host.ts";
import type { Sarvam } from "../scripts/pretend-host.ts";
import type { OnlineSettings } from "../src/online/gate.ts";
import { deck, KEY, ok, reply } from "./helpers.ts";

export const SITE = "https://puriyudha.example.workers.dev";
export const APPROVED: OnlineSettings = {
  SARVAM_API_KEY: KEY,
  ONLINE_OPENING: "first",
  APPROVED_ONLINE_ATTEMPTS: "3000",
  APPROVED_ONLINE_ATTEMPTS_PER_DAY: "3000",
  APPROVED_ONLINE_BUDGET_INR: "10",
  ONLINE_DATA_SETTINGS_CHECKED: "2026-12-25",
};

export const pretendHost = (settings: OnlineSettings = {}, behave: Sarvam = () => ok(reply("stack", 0.9))) => host(SITE, deck, { ...APPROVED, ...settings }, behave);
export const numberFrom = async (host: ReturnType<typeof pretendHost>) => (await host.tell({ do: "number" })) as number;
