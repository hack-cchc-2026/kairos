import { PostHog } from "posthog-node";

type Usage = { input_tokens: number; output_tokens: number };
type Step = {
  kind: "model" | "step";
  id: string;
  name: string;
  start: number;
  failed: boolean;
  seconds: number;
  usage?: Usage;
};
export class RunTrace {
  private readonly start: number;
  private readonly steps: Step[] = [];
  constructor(
    readonly id: string,
    private readonly modelName: string,
    private readonly now = Date.now,
  ) {
    this.start = now();
  }
  private async measure<T>(
    kind: Step["kind"],
    name: string,
    operation: (step: Step) => Promise<T>,
  ) {
    const step: Step = {
      kind,
      id: crypto.randomUUID(),
      name,
      start: this.now(),
      seconds: 0,
      failed: true,
    };
    this.steps.push(step);
    try {
      const result = await operation(step);
      step.failed = false;
      return result;
    } finally {
      step.seconds = (this.now() - step.start) / 1000;
    }
  }
  step<T>(name: string, operation: () => Promise<T>) {
    return this.measure("step", name, operation);
  }
  model<T extends { usage_metadata?: Usage }>(operation: () => Promise<T>) {
    return this.measure("model", "model", async (step) => {
      const result = await operation();
      step.usage = result.usage_metadata;
      return result;
    });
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
    const root = {
      distinctId: this.id,
      event: "$ai_trace",
      timestamp: new Date(this.start),
      properties: {
        ...common,
        $ai_span_name: "bob.turn",
        $ai_latency: (this.now() - this.start) / 1000,
        $ai_is_error: !success,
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
          $ai_parent_id: this.id,
          $ai_span_id: step.id,
          $ai_span_name: step.name,
          $ai_latency: step.seconds,
          $ai_is_error: step.failed,
          ...(model ? this.generation(step.usage) : {}),
        },
      };
    });
    return [root, ...children];
  }
}
let client: PostHog | undefined;
function configuredClient() {
  const key = process.env.POSTHOG_PROJECT_TOKEN;
  if (!key) return null;
  const region = process.env.POSTHOG_REGION;
  if (region !== "us" && region !== "eu") return null;
  return (client ??= new PostHog(key, {
    host: "https://" + region + ".i.posthog.com",
    privacyMode: true,
    disableGeoip: true,
    enableExceptionAutocapture: false,
    fetchRetryCount: 0,
    requestTimeout: 3000,
  }));
}
export async function publishTrace(
  trace: RunTrace,
  success: boolean,
  destination?: Pick<PostHog, "captureAi" | "flush"> | null,
) {
  try {
    const sink = destination === undefined ? configuredClient() : destination;
    if (!sink) return;
    for (const event of trace.events(success)) sink.captureAi(event);
    await sink.flush();
  } catch {
    console.warn("PostHog trace delivery failed");
  }
}
