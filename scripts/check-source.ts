#!/usr/bin/env bun

import { spawn } from "node:child_process";
import path from "node:path";

type Step = {
  name: string;
  command: string[];
};

type StepResult = {
  name: string;
  code: number;
};

const ASTRO_BIN = path.resolve("node_modules", ".bin", "astro");

function runStep(step: Step): Promise<StepResult> {
  const started = performance.now();
  return new Promise((resolve) => {
    const child = spawn(step.command[0], step.command.slice(1), {
      stdio: ["ignore", "pipe", "pipe"],
    });
    const output: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => output.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => output.push(chunk));
    child.on("error", (error) => {
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      console.error(`── ${step.name} (${seconds}s): ${error.message}`);
      resolve({ name: step.name, code: 1 });
    });
    child.on("close", (code) => {
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      const text = Buffer.concat(output).toString().trimEnd();
      const status = code === 0 ? "" : `: exit ${code ?? 1}`;
      console.log(`── ${step.name} (${seconds}s)${status}${text ? `\n${text}` : ""}`);
      resolve({ name: step.name, code: code ?? 1 });
    });
  });
}

// astro sync writes .astro/types.d.ts non-atomically; run type-aware checks after it finishes.
const typeAwarePromise = runStep({
  name: "astro sync",
  command: [ASTRO_BIN, "sync"],
}).then((syncResult) => {
  if (syncResult.code !== 0) {
    return [syncResult];
  }
  return Promise.all([
    runStep({ name: "lint", command: ["bun", "run", "lint"] }),
    runStep({
      name: "typecheck",
      command: ["bun", "check", "-b", "--no-pretty", "--runExternalCode"],
    }),
  ]);
});

const [formatResult, testResult, typeAwareResults] = await Promise.all([
  runStep({ name: "format:check", command: ["bun", "run", "format:check"] }),
  runStep({ name: "test", command: ["bun", "run", "test"] }),
  typeAwarePromise,
]);

const failed = [formatResult, testResult, ...typeAwareResults].filter(
  (result) => result.code !== 0,
);
if (failed.length > 0) {
  for (const { name, code } of failed) {
    console.error(`check:source failed: ${name} (exit ${code})`);
  }
  process.exit(1);
}
