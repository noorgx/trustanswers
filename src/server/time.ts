export const daysAgo = (days: number, now = new Date()) => new Date(now.getTime() - days * 86_400_000);
