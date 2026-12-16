// Plans, seats and the monthly AI answer allowance. Prices live in Stripe (lookup keys);
// limits live here because the app enforces them.
export type Plan = "free" | "team" | "business";

export interface PlanLimits {
  name: string;
  seatPriceUsd: number;
  maxSeats: number;
  answersPerSeat: number; // included per billing period, per seat
  overage: boolean; // false: stop at the allowance; true: bill each extra answer
  stripeSeatLookupKey?: string;
}

export const PLANS: Record<Plan, PlanLimits> = {
  free: { name: "Free", seatPriceUsd: 0, maxSeats: 2, answersPerSeat: 25, overage: false },
  team: { name: "Team", seatPriceUsd: 20, maxSeats: 50, answersPerSeat: 150, overage: true, stripeSeatLookupKey: "team_seat" },
  business: {
    name: "Business",
    seatPriceUsd: 45,
    maxSeats: 500,
    answersPerSeat: 400,
    overage: true,
    stripeSeatLookupKey: "business_seat",
  },
};

export const OVERAGE_PRICE_LOOKUP_KEY = "ai_answer_overage";
export const OVERAGE_USD_PER_ANSWER = 0.05;
export const METER_EVENT_NAME = "ai_answer";

export function includedAnswers(plan: Plan, seats: number): number {
  return PLANS[plan].answersPerSeat * Math.max(1, seats);
}

export function planFromLookupKey(key: string | null | undefined): Plan | null {
  if (key === "team_seat") return "team";
  if (key === "business_seat") return "business";
  return null;
}

// Free plans have no Stripe period; they reset on the first of the month (UTC).
export function freePeriodStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
