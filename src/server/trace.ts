import { AsyncLocalStorage } from "node:async_hooks";
import type { PostHog } from "posthog-node";
import { configuredClient } from "./posthog";
import { logTurn } from "./logs";
import type { AgentId, SubagentId } from "../shared/agents";

type Usage = { input_tokens: number; output_tokens: number };
export type Actor = AgentId | SubagentId;
type Step = {
  kind: "model" | "step";
  id: string;
  parentId: string;
  actor: Actor;
  name: string;
  start: number;
  failed: boolean;
  seconds: number;
  usage?: Usage;
};

function outcome(failed: boolean, label: string) {
  return failed
    ? { $ai_is_error: true, $ai_error: label }
    : { $ai_is_error: false };
}

export class RunTrace {
  errorCode?: import("./files").AttachmentError;
  private readonly start: number;
  private readonly steps: Step[] = [];
  // USD a tool paid on top of tokens, such as a web search call.
  private fees = 0;
  // A step started while another runs becomes its child, so a subagent's work nests under its delegation.
  private readonly parent = new AsyncLocalStorage<string>();
  constructor(
    readonly id: string,
    private readonly agent: AgentId,
    private readonly modelName: string,
    private readonly now = Date.now,
  ) {
    this.start = now();
  }
  private async measure<T>(
    kind: Step["kind"],
    actor: Actor,
    name: string,
    operation: (step: Step) => Promise<T>,
  ) {
    const step: Step = {
      kind,
      id: crypto.randomUUID(),
      parentId: this.parent.getStore() ?? this.id,
      actor,
      name,
      start: this.now(),
      seconds: 0,
      failed: true,
    };
    this.steps.push(step);
    try {
      const result = await this.parent.run(step.id, () => operation(step));
      step.failed = false;
      return result;
    } finally {
      step.seconds = (this.now() - step.start) / 1000;
    }
  }
  step<T>(actor: Actor, name: string, operation: () => Promise<T>) {
    return this.measure("step", actor, name, operation);
  }
  model<T extends { usage_metadata?: Usage }>(
    actor: Actor,
    operation: () => Promise<T>,
  ) {
    return this.measure("model", actor, actor, async (step) => {
      const result = await operation();
      step.usage = result.usage_metadata;
      return result;
    });
  }
  charge(usd: number) {
    this.fees += usd;
  }
  feesUsd() {
    return this.fees;
  }
  usage() {
    const total = { input: 0, output: 0 };
    for (const step of this.steps) {
      total.input += step.usage?.input_tokens ?? 0;
      total.output += step.usage?.output_tokens ?? 0;
    }
    return total;
  }
  private generation(usage?: Usage) {
    if (!usage) return { $ai_model: this.modelName };
    return {
      $ai_model: this.modelName,
      $ai_input_tokens: usage.input_tokens,
      $ai_output_tokens: usage.output_tokens,
    };
  }
  events(success: boolean) {
    const common = { $ai_trace_id: this.id, $process_person_profile: false };
    const turnName = this.agent + ".turn";
    const root = {
      distinctId: this.id,
      event: "$ai_trace",
      timestamp: new Date(this.start),
      properties: {
        ...common,
        $ai_span_name: turnName,
        $ai_latency: (this.now() - this.start) / 1000,
        ...outcome(!success, this.errorCode ?? turnName),
        actor: this.agent,
        ...(this.errorCode ? { error_code: this.errorCode } : {}),
      },
    };
    const children = this.steps.map((step) => {
      const model = step.kind === "model";
      return {
        distinctId: this.id,
        event: model ? "$ai_generation" : "$ai_span",
        timestamp: new Date(step.start),
        properties: {
          ...common,
          $ai_parent_id: step.parentId,
          $ai_span_id: step.id,
          $ai_span_name: step.name,
          $ai_latency: step.seconds,
          ...outcome(
            step.failed,
            step.actor + "." + (model ? "model" : step.name),
          ),
          actor: step.actor,
          ...(model ? this.generation(step.usage) : {}),
        },
      };
    });
    const events: [typeof root, ...typeof children] = [root, ...children];
    return events;
  }
}
export async function publishTrace(
  trace: RunTrace,
  success: boolean,
  destination?: Pick<PostHog, "captureAi" | "captureLog" | "flush"> | null,
) {
  try {
    const sink = destination === undefined ? configuredClient() : destination;
    if (!sink) return;
    const events = trace.events(success);
    logTurn(sink, events[0].properties);
    for (const event of events) sink.captureAi(event);
    await sink.flush();
  } catch {
    console.warn("PostHog trace delivery failed");
  }
}
