import type { ManagedPlan } from "../../src/state/store.js";

export function makePlan(overrides: Partial<ManagedPlan> = {}): ManagedPlan {
  return {
    schemaVersion: 1,
    slug: "demo",
    goal: "demo goal",
    impact: "demo impact",
    entities: ["src/a.ts"],
    integrations: [],
    architectureDelta: "none",
    risk: "moderate",
    validationMode: "runtime",
    updatedAt: new Date().toISOString(),
    features: [
      {
        id: "f1",
        title: "F1",
        behavior: "demo",
        verification: "npm test",
        risk: "moderate",
        state: "not_started",
        evidence: null,
        dependencies: [],
        tasks: [
          {
            id: "f1-t1",
            title: "task",
            workType: "build",
            files: ["src/a.ts"],
            expectedOutcome: "done",
            validation: "npm test",
            state: "not_started",
            notes: null,
          },
        ],
      },
    ],
    ...overrides,
  };
}
