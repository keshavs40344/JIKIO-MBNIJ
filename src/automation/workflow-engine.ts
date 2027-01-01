/**
 * Agent 5: Auditable Business Automation Engine (Phase 11).
 * Every workflow requires an explicit trigger, idempotency key, retry cap,
 * manual disable control, execution log, and demo/live separation.
 */

export type WorkflowStatus = "ENABLED" | "DISABLED";

export interface AutomationWorkflow {
  id: string;
  name: string;
  trigger: string;
  maxRetries: number;
  status: WorkflowStatus;
  environment: "DEMO" | "LIVE";
}

export interface AutomationExecutionLog {
  idempotencyKey: string;
  workflowId: string;
  attempt: number;
  outcome: "SUCCEEDED" | "SKIPPED_DISABLED" | "SKIPPED_DUPLICATE" | "FAILED_RETRY_EXHAUSTED";
  error?: string;
  executedAt: string;
}

export class AutomationEngine {
  private readonly workflows = new Map<string, AutomationWorkflow>();
  private readonly executedKeys = new Set<string>();
  private readonly logs: AutomationExecutionLog[] = [];

  register(workflow: AutomationWorkflow): void {
    if (!Number.isSafeInteger(workflow.maxRetries) || workflow.maxRetries < 0 || workflow.maxRetries > 10) {
      throw new Error("maxRetries must be an integer between 0 and 10.");
    }
    this.workflows.set(workflow.id, { ...workflow });
  }

  setStatus(workflowId: string, status: WorkflowStatus): AutomationWorkflow {
    const wf = this.workflows.get(workflowId);
    if (!wf) throw new Error("Workflow not found.");
    wf.status = status;
    return { ...wf };
  }

  run(input: {
    workflowId: string;
    idempotencyKey: string;
    environment: "DEMO" | "LIVE";
    handler: () => void;
    now?: Date;
  }): AutomationExecutionLog {
    const wf = this.workflows.get(input.workflowId);
    if (!wf) throw new Error("Workflow not found.");
    if (wf.environment !== input.environment) {
      throw new Error("ENVIRONMENT_ISOLATION: Workflow cannot cross demo/live boundaries.");
    }
    const nowIso = (input.now ?? new Date()).toISOString();

    if (wf.status === "DISABLED") {
      const entry: AutomationExecutionLog = {
        idempotencyKey: input.idempotencyKey,
        workflowId: wf.id,
        attempt: 0,
        outcome: "SKIPPED_DISABLED",
        executedAt: nowIso,
      };
      this.logs.push(entry);
      return entry;
    }

    const scope = `${wf.id}::${input.idempotencyKey}`;
    if (this.executedKeys.has(scope)) {
      const entry: AutomationExecutionLog = {
        idempotencyKey: input.idempotencyKey,
        workflowId: wf.id,
        attempt: 0,
        outcome: "SKIPPED_DUPLICATE",
        executedAt: nowIso,
      };
      this.logs.push(entry);
      return entry;
    }

    let lastError = "";
    for (let attempt = 1; attempt <= wf.maxRetries + 1; attempt++) {
      try {
        input.handler();
        this.executedKeys.add(scope);
        const entry: AutomationExecutionLog = {
          idempotencyKey: input.idempotencyKey,
          workflowId: wf.id,
          attempt,
          outcome: "SUCCEEDED",
          executedAt: nowIso,
        };
        this.logs.push(entry);
        return entry;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    const failed: AutomationExecutionLog = {
      idempotencyKey: input.idempotencyKey,
      workflowId: wf.id,
      attempt: wf.maxRetries + 1,
      outcome: "FAILED_RETRY_EXHAUSTED",
      error: lastError,
      executedAt: nowIso,
    };
    this.logs.push(failed);
    return failed;
  }

  listWorkflows(): AutomationWorkflow[] {
    return [...this.workflows.values()].map((w) => ({ ...w }));
  }

  listLogs(): AutomationExecutionLog[] {
    return this.logs.map((l) => ({ ...l }));
  }
}

export function buildDefaultAutomationWorkflows(environment: "DEMO" | "LIVE"): AutomationWorkflow[] {
  return [
    { id: "wf_low_stock", name: "Low-stock seller alert", trigger: "inventory.below_threshold", maxRetries: 2, status: "ENABLED", environment },
    { id: "wf_delayed_order", name: "Delayed fulfillment reminder", trigger: "order.dispatch_overdue", maxRetries: 2, status: "ENABLED", environment },
    { id: "wf_return_route", name: "Return request triage routing", trigger: "return.requested", maxRetries: 3, status: "ENABLED", environment },
    { id: "wf_settlement_recon", name: "Daily settlement reconciliation", trigger: "schedule.daily_0030", maxRetries: 3, status: "ENABLED", environment },
    { id: "wf_campaign_sched", name: "Scheduled campaign activation", trigger: "campaign.start_due", maxRetries: 1, status: "DISABLED", environment },
  ];
}
