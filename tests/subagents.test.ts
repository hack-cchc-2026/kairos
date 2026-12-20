import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { checkProfile, defineTool, profiles } from "../src/profile";
import { defineSubagentLimits } from "../src/profile/limits";
import type { ToolContext } from "../src/profile/schemas";
import { runTurn } from "../src/server/agent";
import { RunTrace } from "../src/server/trace";
import { searchPages } from "../src/server/search";
import { answered, fakeModel, type ModelRequest } from "./fake-model";

vi.mock("../src/server/search", () => ({ searchPages: vi.fn(async () => []) }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const probe = vi.fn(
  async (_: { q: string }, context: ToolContext) =>
    "probe for " + context.caller.subagent,
);
const probeTool = defineTool({
  name: "probeTender",
  description: "Test tool",
  input: z.object({ q: z.string() }),
  output: z.string(),
  execute: probe,
});
const profile = checkProfile({
  ...profiles.kai,
  subagents: [
    {
      name: "history-analyst",
      description: "Reads the previous tender",
      instructions: "TEST SUBAGENT",
      tools: ["readPages", probeTool],
      limits: defineSubagentLimits(),
    },
  ],
});
const fromSubagent = (request: ModelRequest) =>
  request.system.includes("TEST SUBAGENT");
function turn(trace = new RunTrace("run", "kai", "gpt-test")) {
  const emitted: string[] = [];
  const result = runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "Find the previous tender",
      history: [],
      files: [],
      artifact: null,
    },
    profile,
    AbortSignal.timeout(10000),
    (event) => {
      if (event.type === "delta") emitted.push(event.text);
    },
    "live",
    trace,
  );
  return { result, emitted, trace };
}

it("delegates to a declared subagent that sees only its tools and reports only to the agent", async () => {
  const requests = fakeModel((request) => {
    if (fromSubagent(request))
      return answered(request)
        ? { text: "subagent report" }
        : { call: "probeTender", args: { q: "id" } };
    return answered(request)
      ? { text: "KAI reply" }
      : {
          call: "delegate",
          args: { subagent: "history-analyst", task: "Find the ID" },
        };
  });
  const { result, emitted, trace } = turn();
  expect((await result).text).toBe("KAI reply");
  expect(emitted.join("")).toBe("KAI reply");
  expect(probe).toHaveBeenCalledWith(
    { q: "id" },
    expect.objectContaining({
      caller: { agent: "kai", subagent: "history-analyst" },
      conversation: { id: "c", ownerId: "u" },
      files: [],
    }),
  );
  const [agent, subagent] = [
    requests.find((r) => !fromSubagent(r))!,
    requests.find(fromSubagent)!,
  ];
  expect(agent.tools).toEqual([
    "cite",
    "createDocument",
    "delegate",
    "readPages",
    "readTender",
    "registerNeed",
    "searchPages",
  ]);
  expect(subagent.tools).toEqual(["probeTender", "readPages"]);
  expect(JSON.stringify(requests.at(-1)!.messages)).toContain(
    "subagent report",
  );

  const [root, ...events] = trace.events(true);
  const delegation = events.find(
    (e) =>
      e.properties.$ai_span_name === "history-analyst" &&
      e.event === "$ai_span",
  )!;
  expect(delegation.properties).toMatchObject({
    actor: "kai",
    $ai_parent_id: "run",
  });
  const nested = events.filter(
    (e) => e.properties.$ai_parent_id === delegation.properties.$ai_span_id,
  );
  expect(
    nested.map((e) => [
      e.event,
      e.properties.$ai_span_name,
      e.properties.actor,
    ]),
  ).toEqual([
    ["$ai_generation", "history-analyst", "history-analyst"],
    ["$ai_span", "probeTender", "history-analyst"],
    ["$ai_generation", "history-analyst", "history-analyst"],
  ]);
  expect(root.properties.$ai_span_name).toBe("kai.turn");
  expect(trace.usage()).toEqual({ input: 40, output: 8 });
});

it.each(["searchPages", "delegate", "probeTender_typo"])(
  "rejects a subagent that requests %s outside its list",
  async (name) => {
    fakeModel((request) => {
      if (fromSubagent(request)) return { call: name, args: { query: "x" } };
      return {
        call: "delegate",
        args: { subagent: "history-analyst", task: "Search" },
      };
    });
    const { result, trace } = turn();
    await expect(result).rejects.toThrow(
      "Tool denied: history-analyst → " + name,
    );
    expect(searchPages).not.toHaveBeenCalled();
    expect(probe).not.toHaveBeenCalled();
    const delegation = trace
      .events(false)
      .slice(1)
      .find((e) => e.properties.$ai_span_name === "history-analyst")!;
    expect(delegation.properties.$ai_is_error).toBe(true);
  },
);

it("stops a subagent at its own model budget", async () => {
  const requests = fakeModel((request) =>
    fromSubagent(request)
      ? { call: "probeTender", args: { q: "again" } }
      : { call: "delegate", args: { subagent: "history-analyst", task: "Go" } },
  );
  const limited = checkProfile({
    ...profile,
    subagents: profile.subagents.map((s) => ({
      ...s,
      limits: defineSubagentLimits({ maxModelCalls: 2, maxToolCalls: 5 }),
    })),
  });
  await expect(
    runTurn(
      {
        conversationId: "c",
        ownerId: "u",
        text: "x",
        history: [],
        files: [],
        artifact: null,
      },
      limited,
      AbortSignal.timeout(10000),
      () => {},
      "live",
    ),
  ).rejects.toThrow("Model limit");
  expect(requests.filter(fromSubagent)).toHaveLength(2);
});

it("does not offer delegation to an agent without subagents", async () => {
  const requests = fakeModel(() => ({ text: "Bob reply" }));
  await runTurn(
    {
      conversationId: "c",
      ownerId: "u",
      text: "x",
      history: [],
      files: [],
      artifact: null,
    },
    checkProfile({ ...profiles.bob, subagents: [] }),
    AbortSignal.timeout(10000),
    () => {},
    "live",
  );
  expect(requests[0].tools).not.toContain("delegate");
  expect(requests[0].system).toContain("Sos Bob");
});

it("validates declared subagents when the profile loads", () => {
  const spec = profile.subagents[0];
  expect(() => checkProfile({ ...profile, subagents: [spec, spec] })).toThrow(
    "Duplicate subagent",
  );
  expect(() =>
    checkProfile({
      ...profile,
      subagents: [{ ...spec, tools: [probeTool, probeTool] }],
    }),
  ).toThrow("Duplicate tool name in history-analyst");
  expect(() =>
    checkProfile({
      ...profile,
      subagents: [{ ...spec, tools: [{ ...probeTool, name: "delegate" }] }],
    }),
  ).toThrow("shadows an engine tool");
});

it.each(["createDocument", "reviseDocument"])(
  "keeps the %s name for the engine's document tool",
  (name) => {
    const spec = profile.subagents[0];
    expect(() =>
      checkProfile({ ...profile, tools: [{ ...probeTool, name }] }),
    ).toThrow("Duplicate tool name: " + name);
    expect(() =>
      checkProfile({
        ...profile,
        subagents: [{ ...spec, tools: [{ ...probeTool, name }] }],
      }),
    ).toThrow("shadows an engine tool");
  },
);
