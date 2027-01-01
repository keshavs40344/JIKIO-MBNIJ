export type GateStatus = "VERIFIED" | "FAILED" | "UNVERIFIED" | "BLOCKED";

export interface ReleaseGateCheck {
  id: string;
  scope: "DEMO" | "INTEGRATION" | "LIVE";
  status: GateStatus;
  owner: string;
  evidence?: string;
}

export interface ReleaseGateDecision {
  demoReady: "GO" | "NO-GO";
  integrationTested: "GO" | "NO-GO";
  liveReady: "GO" | "NO-GO";
  blockers: ReleaseGateCheck[];
}

/**
 * Evaluates separate release judgments (Demo vs Integration vs Live).
 * Live is strictly NO-GO if any LIVE-scoped gate is FAILED, UNVERIFIED, or BLOCKED.
 */
export function evaluateReleaseGate(checks: ReleaseGateCheck[]): ReleaseGateDecision {
  const demoChecks = checks.filter((c) => c.scope === "DEMO");
  const integrationChecks = checks.filter((c) => c.scope === "INTEGRATION");
  const liveChecks = checks.filter((c) => c.scope === "LIVE");

  const allOk = (list: ReleaseGateCheck[]) =>
    list.length > 0 && list.every((c) => c.status === "VERIFIED");

  return {
    demoReady: allOk(demoChecks) ? "GO" : "NO-GO",
    integrationTested: allOk(demoChecks) && allOk(integrationChecks) ? "GO" : "NO-GO",
    liveReady: allOk(demoChecks) && allOk(integrationChecks) && allOk(liveChecks) ? "GO" : "NO-GO",
    blockers: checks.filter((c) => c.status !== "VERIFIED"),
  };
}
