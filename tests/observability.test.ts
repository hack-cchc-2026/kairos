import { gunzipSync } from "node:zlib";
import { expect, it, vi } from "vitest";
import { RunTrace, publishTrace } from "../src/server/trace";

it("links generations and failed tools without collecting private content", async () => {
  let time = 20;
  const trace = new RunTrace("run-id", "kai", "gpt-test", () => time);
  await trace.model("kai", async () => {
    time += 40;
    return {
      usage_metadata: { input_tokens: 100, output_tokens: 30 },
      text: "secret completion",
    };
  });
  await expect(
    trace.step("kai", "readPages", async () => {
      time += 20;
      throw new Error("secret");
    }),
  ).rejects.toThrow();
  const events = trace.events(false);
  expect(events).toMatchObject([
    {
      event: "$ai_trace",
      properties: {
        $ai_span_name: "kai.turn",
        $ai_latency: 0.06,
        $ai_is_error: true,
        $ai_error: "kai.turn",
      },
    },
    {
      event: "$ai_generation",
      properties: {
        $ai_parent_id: "run-id",
        $ai_input_tokens: 100,
        $ai_output_tokens: 30,
        $ai_model: "gpt-test",
        $ai_latency: 0.04,
      },
    },
    {
      event: "$ai_span",
      properties: {
        $ai_parent_id: "run-id",
        $ai_span_name: "readPages",
        $ai_error: "kai.readPages",
        $ai_latency: 0.02,
        $ai_is_error: true,
      },
    },
  ]);
  expect(events[1].properties).not.toHaveProperty("$ai_error");
  for (const event of events)
    expect(event.properties.$ai_trace_id).toBe("run-id");
  expect(JSON.stringify(events)).not.toContain("secret");
});
it("labels a failed model call separately from the delegation that propagated it", async () => {
  const trace = new RunTrace("run", "kai", "test");
  await expect(
    trace.step("kai", "history-analyst", () =>
      trace.model("history-analyst", async () => {
        throw new Error("private provider response");
      }),
    ),
  ).rejects.toThrow("private provider response");
  const events = trace.events(false);
  expect(events[1].properties).toHaveProperty(
    "$ai_error",
    "kai.history-analyst",
  );
  expect(events[2].properties).toHaveProperty(
    "$ai_error",
    "history-analyst.model",
  );
  expect(JSON.stringify(events)).not.toContain("private provider response");
});

it("does not turn missing usage into a zero or a simulated run into a model call", async () => {
  const trace = new RunTrace("run", "bob", "demo");
  await trace.step("bob", "demo", async () => 0);
  for (const event of trace.events(true))
    expect(event.properties).not.toHaveProperty("$ai_error");
  expect(trace.events(true).map((e) => e.event)).toEqual([
    "$ai_trace",
    "$ai_span",
  ]);
  const live = new RunTrace("run", "bob", "live");
  await live.model("bob", async () => ({ usage_metadata: undefined }));
  expect(live.events(true)[1].properties).not.toHaveProperty(
    "$ai_input_tokens",
  );
});
it("keeps telemetry optional and isolates capture errors", async () => {
  const client = {
    captureLog: vi.fn(),
    captureAi: vi.fn().mockImplementation(() => {
      throw Error("private");
    }),
    flush: vi.fn(),
  };
  const trace = new RunTrace("run", "kai", "demo");
  await publishTrace(trace, true, null);
  await expect(publishTrace(trace, true, client)).resolves.toBeUndefined();
  expect(client.captureAi).toHaveBeenCalledOnce();
});
it("delivers a trace and span to the Node SDK transport without private inputs", async () => {
  const { PostHog } = await import("posthog-node");
  const payloads: string[] = [];
  const client = new PostHog("phc_local_test", {
    privacyMode: true,
    disableCompression: true,
    enableExceptionAutocapture: false,
    fetch: async (_url, options) => {
      payloads.push(
        options.body instanceof Uint8Array
          ? gunzipSync(options.body).toString()
          : String(options.body),
      );
      return {
        status: 200,
        text: async () => '{"results":{}}',
        json: async () => ({}),
      };
    },
  });
  const trace = new RunTrace(crypto.randomUUID(), "kai", "demo");
  await trace.step("kai", "demo", async () => "private-response");
  await expect(
    trace.step("history-analyst", "readStatedFacts", async () => {
      throw new Error("private-exception");
    }),
  ).rejects.toThrow();
  await publishTrace(trace, false, client);
  await client.shutdown();
  const payload = payloads.join("");
  expect(payload).toContain("$ai_trace");
  expect(payload).toContain("$ai_span");
  expect(payload).toContain("agent_turn");
  expect(payload).toContain(trace.id);
  expect(payload).toContain("history-analyst.readStatedFacts");
  expect(payload).not.toContain("private-exception");
  expect(payload).not.toContain("private-response");
});
it("does not confuse a tool named model with a generation", async () => {
  const trace = new RunTrace("id", "kai", "test");
  await trace.step("kai", "model", async () => null);
  expect(trace.events(true)[1].properties.$ai_span_name).toBe("model");
  expect(trace.events(true)[1].event).toBe("$ai_span");
});
