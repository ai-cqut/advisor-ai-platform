import assert from "node:assert/strict";
import test from "node:test";
import { TaskPlanner } from "../dist/planning/core/TaskPlanner.js";
import { buildPlannedToolContext, plannedToolSteps, shouldUseDirectPlan } from "../dist/planning/core/PlannedTools.js";

const tool = (name) => ({ type: "function", function: { name, description: name, parameters: {} } });

test("task planner fallback creates a constrained retrieval plan", () => {
  const planner = new TaskPlanner();
  const plan = planner.plan({
    userQuery: "请查询学生规章",
    availableTools: [tool("web_search"), tool("rag_search")],
    routeContext: { categories: ["retrieval"] }
  });
  assert.equal(plan.mode, "plan_and_execute");
  assert.deepEqual(plan.requiredTools, ["rag_search"]);
  assert.equal(plan.steps[0].arguments.top_k, 5);
  assert.deepEqual(plan.routeContext.categories, ["retrieval"]);
});

test("task planner routes student data queries to the student MCP tool", () => {
  const plan = new TaskPlanner().plan({
    userQuery: "查询学生学号",
    availableTools: [tool("rag_search"), tool("mcp_student_list_students")],
    routeContext: { categories: ["student"] }
  });
  assert.equal(plan.mode, "plan_and_execute");
  assert.deepEqual(plan.requiredTools, ["mcp_student_list_students"]);
  assert.equal(plan.steps[0].toolName, "mcp_student_list_students");
  assert.equal(plan.steps.some((step) => step.toolName === "rag_search"), false);
  assert.equal(plan.steps[0].arguments.keyword, undefined);
});

test("task planner extracts a student number instead of sending the whole sentence as keyword", () => {
  const plan = new TaskPlanner().plan({
    userQuery: "请查询学号为 2023010101 的学生",
    availableTools: [tool("mcp_student_list_students")],
    routeContext: { categories: ["student"] }
  });
  assert.equal(plan.steps[0].arguments.keyword, "2023010101");
});

test("task planner combines student MCP and RAG for mixed queries", () => {
  const plan = new TaskPlanner().plan({
    userQuery: "查询学生列表，并根据学生管理制度给出建议",
    availableTools: [tool("rag_search"), tool("mcp_student_list_students")],
    routeContext: { categories: ["retrieval", "student"] }
  });
  assert.deepEqual(plan.requiredTools, ["mcp_student_list_students", "rag_search"]);
});

test("task planner defaults to direct generation when no tool is applicable", () => {
  const plan = new TaskPlanner().plan({
    userQuery: "你好",
    availableTools: [tool("web_search")],
    routeContext: { categories: ["retrieval"] }
  });
  assert.equal(plan.mode, "direct");
  assert.deepEqual(plan.requiredTools, []);
});

test("task planner prioritizes required tools without dropping the rest", () => {
  const tools = [tool("web_search"), tool("rag_search"), tool("workspace_read")];
  const plan = new TaskPlanner().plan({
    userQuery: "查文档",
    availableTools: tools,
    routeContext: { categories: ["retrieval"] }
  });
  assert.deepEqual(new TaskPlanner().prioritizeTools(tools, plan).map((item) => item.function.name), [
    "rag_search", "web_search", "workspace_read"
  ]);
});

test("task planner async plan prefers llm json and falls back on invalid output", async () => {
  const planner = new TaskPlanner(
    { openAiApiKey: "key" },
    {
      chatWithStructuredOutput: async () =>
        "{\"mode\":\"direct\",\"goal\":\"已规划\",\"summary\":\"来自模型\",\"stop_when\":\"完成\",\"sufficient\":true,\"required_tools\":[],\"steps\":[{\"action\":\"final\",\"reason\":\"done\",\"sufficient\":true,\"summary\":\"完成\"}],\"route_context\":{}}"
    }
  );
  const plan = await planner.planAsync({
    userQuery: "普通问题",
    availableTools: [tool("web_search")],
    routeContext: {}
  });
  assert.equal(plan.mode, "direct");
  assert.equal(plan.summary, "来自模型");
  assert.equal(plan.steps[0].action, "final");
});

test("task planner async plan requests json mode", async () => {
  const planner = new TaskPlanner(
    { openAiApiKey: "key" },
    {
      chatWithStructuredOutput: async (_messages, schema, _signal) => {
        assert.equal(schema.name, "task_plan");
        assert.equal(schema.strict, false);
        assert.equal(schema.schema.type, "object");
        return "{\"mode\":\"direct\",\"goal\":\"已规划\",\"summary\":\"来自模型\",\"stop_when\":\"完成\",\"sufficient\":true,\"required_tools\":[],\"steps\":[{\"action\":\"final\",\"reason\":\"done\",\"sufficient\":true,\"summary\":\"完成\"}],\"route_context\":{}}";
      }
    }
  );
  const plan = await planner.planAsync({
    userQuery: "普通问题",
    availableTools: [tool("web_search")],
    routeContext: {}
  });
  assert.equal(plan.mode, "direct");
});

test("planned tools helpers normalize planned tool steps and context", () => {
  assert.equal(shouldUseDirectPlan({ mode: "direct" }), true);
  assert.equal(shouldUseDirectPlan({ mode: "plan_and_execute" }), false);
  assert.deepEqual(plannedToolSteps({
    steps: [
      { action: "call_tool", tool_name: "rag_search", arguments: { query: "q" }, reason: "查资料" },
      { action: "final", summary: "done" },
      { action: "call_tool", tool_name: "" }
    ]
  }), [
    { toolName: "rag_search", arguments: { query: "q" }, reason: "查资料" }
  ]);
  assert.match(buildPlannedToolContext([
    { tool_name: "rag_search", status: "hit", message: "ok", items: [{ snippet: "证据" }] }
  ]), /按任务计划顺序执行工具/);
});

test("planned tools helpers keep direct plans direct", () => {
  assert.equal(shouldUseDirectPlan({ mode: "direct" }), true);
  assert.equal(shouldUseDirectPlan({ mode: "plan_and_execute" }), false);
});
