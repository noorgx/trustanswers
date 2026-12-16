// Signed-in reviewers reading the review screen and exporting CSV.
// Run: docker run --rm -e BASE=http://host.docker.internal:3000 -e EMAIL=... -e PASSWORD=... -e QID=... -v "$PWD/loadtest:/s" grafana/k6 run /s/review.js
/* global __ENV */
import { check } from "k6";
import http from "k6/http";

const BASE = __ENV.BASE || "http://host.docker.internal:3000";

export const options = {
  scenarios: { readers: { executor: "constant-vus", vus: Number(__ENV.VUS || 20), duration: __ENV.DURATION || "30s" } },
  thresholds: { http_req_failed: ["rate<0.001"], "http_req_duration{page:review}": ["p(95)<500"], "http_req_duration{page:export}": ["p(95)<300"] },
};

export function setup() {
  const res = http.post(`${BASE}/api/auth/sign-in/email`, JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASSWORD }), {
    headers: { "content-type": "application/json", origin: __ENV.ORIGIN || "http://localhost:3000" },
  });
  check(res, { "signed in": (r) => r.status === 200 });
  const cookie = res.headers["Set-Cookie"].split(";")[0];
  return { cookie };
}

export default function ({ cookie }) {
  const h = { headers: { cookie } };
  const page = http.get(`${BASE}/app/questionnaires/${__ENV.QID}`, { ...h, tags: { page: "review" } });
  check(page, { "review 200": (r) => r.status === 200 && r.body.includes("Vendor security review") });
  const csv = http.get(`${BASE}/api/questionnaires/${__ENV.QID}/export`, { ...h, tags: { page: "export" } });
  check(csv, { "export 200": (r) => r.status === 200 && r.body.startsWith("#,Section") });
}
