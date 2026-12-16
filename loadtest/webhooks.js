// Signed Stripe events at a steady rate, 10% of them delivered twice (as Stripe may do).
// Checks: every request answers 2xx and each event id is applied once (inbox table count, see README).
// Run: docker run --rm -e BASE=http://host.docker.internal:3000 -v "$PWD/loadtest:/s" grafana/k6 run /s/webhooks.js
/* global __ENV, __VU, __ITER */
import { check } from "k6";
import crypto from "k6/crypto";
import http from "k6/http";

const BASE = __ENV.BASE || "http://host.docker.internal:3000";
const SECRET = __ENV.WHSEC || "whsec_local_only";
const RUN = __ENV.RUN || String(Date.now());

export const options = {
  scenarios: {
    events: { executor: "constant-arrival-rate", rate: Number(__ENV.RATE || 200), timeUnit: "1s", duration: __ENV.DURATION || "30s", preAllocatedVUs: 50, maxVUs: 200 },
  },
  thresholds: { http_req_failed: ["rate<0.001"], http_req_duration: ["p(95)<100"] },
};

function send(id) {
  const payload = JSON.stringify({ id, object: "event", type: "invoice.paid", api_version: "2026-12-16.endive", created: Math.floor(Date.now() / 1000), data: { object: { id: `in_${id}`, object: "invoice", customer: "cus_load" } } });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.hmac("sha256", SECRET, `${t}.${payload}`, "hex");
  return http.post(`${BASE}/api/stripe/webhook`, payload, { headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${sig}` } });
}

export default function () {
  const id = `evt_load_${RUN}_${__VU}_${__ITER}`;
  const r = send(id);
  check(r, { "2xx": (x) => x.status >= 200 && x.status < 300 });
  if (__ITER % 10 === 0) {
    const again = send(id);
    check(again, { "duplicate answered": (x) => x.status === 200 && x.json("result") === "duplicate" });
  }
}
