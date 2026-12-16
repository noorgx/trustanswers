// Typed errors the route handlers turn into RFC 9457 problem responses.
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const unauthorized = () => new AppError(401, "unauthorized", "Sign in first.");
export const forbidden = (what: string) => new AppError(403, "forbidden", `Your role cannot ${what}.`);
export const notFound = (what: string) => new AppError(404, "not_found", `${what} not found.`);
export const conflict = (message: string) => new AppError(409, "conflict", message);
export const quotaExceeded = (message: string) => new AppError(402, "quota_exceeded", message);
export const invalid = (message: string) => new AppError(422, "invalid", message);

export function problem(err: unknown): Response {
  if (err instanceof AppError) {
    return Response.json(
      { type: `https://trustanswers.test/problems/${err.code}`, title: err.message, status: err.status },
      { status: err.status, headers: { "content-type": "application/problem+json" } },
    );
  }
  console.error(err);
  return Response.json(
    { type: "about:blank", title: "Internal error", status: 500 },
    { status: 500, headers: { "content-type": "application/problem+json" } },
  );
}
