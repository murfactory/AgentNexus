import { z } from "zod";

export const TestCaseStepSchema = z.object({
  step: z.string().describe("Was der Tester tut"),
  expected: z.string().describe("Was dabei passieren soll"),
});

export const TestCaseSchema = z.object({
  title: z.string().min(1),
  steps: z.array(TestCaseStepSchema).optional(),
  expectedResult: z.string().optional(),
});

export const TaskSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  testCases: z.array(TestCaseSchema),
});

export const RequirementSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  tasks: z.array(TaskSchema),
});

export const FeatureSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  requirements: z.array(RequirementSchema),
});

export const EpicSchema = z.object({
  title: z.string().min(1),
  description: z.string(),
  features: z.array(FeatureSchema),
});

export const ProposalSchema = z.object({
  epics: z.array(EpicSchema),
});

export type TestCaseStep = z.infer<typeof TestCaseStepSchema>;
export type TestCase = z.infer<typeof TestCaseSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type Requirement = z.infer<typeof RequirementSchema>;
export type Feature = z.infer<typeof FeatureSchema>;
export type Epic = z.infer<typeof EpicSchema>;
export type Proposal = z.infer<typeof ProposalSchema>;

export type WorkItemKind = "Epic" | "Feature" | "Requirement" | "Task" | "Test Case";
