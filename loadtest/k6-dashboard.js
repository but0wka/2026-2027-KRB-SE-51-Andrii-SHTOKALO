// Load test of DORA Meter for NFR-01 (lab 5): p95 of the response time of
// the dashboard pages and the API <= 300 ms with 50 concurrent users, errors
// below 1 %. Run by .github/workflows/load-test.yml or locally:
//   k6 run -e BASE_URL=https://<domain> -e VUS=50 -e HOLD=3m loadtest/k6-dashboard.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:8080";
const VUS = Number(__ENV.VUS || 50);
const HOLD = __ENV.HOLD || "3m";
const PERIODS = [7, 30, 90];

export const options = {
  scenarios: {
    users: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: VUS }, // ramp up
        { duration: HOLD, target: VUS }, // plateau: NFR-01 is measured here
        { duration: "15s", target: 0 }, // ramp down
      ],
      gracefulRampDown: "10s",
    },
  },
  // The test fails (red workflow) if NFR-01 is not met
  thresholds: {
    http_req_duration: ["p(95)<300"],
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
  },
  summaryTrendStats: ["avg", "med", "p(90)", "p(95)", "p(99)", "max"],
};

export function setup() {
  const res = http.get(`${BASE}/api/repos`);
  check(res, { "API answers": (r) => r.status === 200 });
  return { ids: res.status === 200 ? res.json("repositories").map((r) => r.id) : [] };
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// Behaviour of one user: mostly the dashboard and repository pages,
// sometimes the JSON API and the status page; 1-2 s of "reading" between pages.
export default function (data) {
  const days = pick(PERIODS);
  const r = Math.random();
  let res;
  if (r < 0.45) {
    res = http.get(`${BASE}/?days=${days}`, { tags: { name: "dashboard" } });
  } else if (r < 0.75 && data.ids.length > 0) {
    res = http.get(`${BASE}/repos/${pick(data.ids)}?days=${days}`, { tags: { name: "repository" } });
  } else if (r < 0.92) {
    res = http.get(`${BASE}/api/repos?days=${days}`, { tags: { name: "api" } });
  } else {
    res = http.get(`${BASE}/status`, { tags: { name: "status" } });
  }
  check(res, { "status is 200": (x) => x.status === 200 });
  sleep(1 + Math.random());
}
