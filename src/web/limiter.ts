// How often one address may ask. Kept in memory. The shared limit for everybody
// together comes from the spending record instead, so a restart doesn't reset it.
export type Limiter = { enter: (player: string) => (() => void) | null };

export function createLimiter({ perMinute, atOnce, perHour = Infinity }: { perMinute: number; atOnce: number; perHour?: number }, now: () => number): Limiter {
  const players = new Map<string, { asked: number[]; open: number }>();
  const remembered = perHour === Infinity ? 60_000 : 3_600_000;
  return {
    // Null when this player has to wait. Otherwise a function to call when the answer is out.
    enter(player) {
      const time = now();
      for (const [name, seen] of players) {
        seen.asked = seen.asked.filter((at) => time - at < remembered);
        if (seen.asked.length === 0 && seen.open === 0) players.delete(name);
      }
      const seen = players.get(player) ?? { asked: [], open: 0 };
      const lastMinute = seen.asked.filter((at) => time - at < 60_000).length;
      if (lastMinute >= perMinute || seen.asked.length >= perHour || seen.open >= atOnce) return null;
      seen.asked.push(time);
      seen.open++;
      players.set(player, seen);
      let left = false;
      return () => {
        if (!left) seen.open--;
        left = true;
      };
    },
  };
}
