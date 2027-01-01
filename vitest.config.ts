import fs from "node:fs";
import path from "node:path";
import solid from "@solidjs/vite-plugin";
import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

const ROOT = import.meta.dirname;
const TEST_PATTERNS = ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.{ts,tsx}"];

function findIsolatedTestFiles(): string[] {
  const files: string[] = [];
  for (const pattern of TEST_PATTERNS) {
    for (const file of fs.globSync(pattern, { cwd: ROOT })) {
      const source = fs.readFileSync(path.join(ROOT, file), "utf8");
      if (/\bvi\.(?:mock|doMock)\(|^\/\/ vitest: isolated\b/m.test(source)) {
        files.push(file);
      }
    }
  }
  return files.toSorted();
}

class LongestFirstSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { cache, config } = this.ctx;
    const ranked = files.map((spec) => {
      const relative = path.relative(config.root, spec.moduleId);
      return {
        spec,
        duration: cache.getTestSpecificationResult(spec)?.duration,
        // Cold CI has no Vitest duration cache; tag-routes spawns a full Astro build.
        priority: relative.endsWith("tag-routes.test.ts") ? 1 : 0,
        size: fs.statSync(spec.moduleId, { throwIfNoEntry: false })?.size ?? 0,
      };
    });
    ranked.sort((a, b) => {
      if (a.priority !== b.priority) {
        return b.priority - a.priority;
      }
      if (a.duration !== undefined && b.duration !== undefined) {
        return b.duration - a.duration;
      }
      if (a.duration !== b.duration) {
        return a.duration === undefined ? -1 : 1;
      }
      return b.size - a.size;
    });
    return ranked.map(({ spec }) => spec);
  }
}

const sharedProjectConfig = defineConfig({
  plugins: [solid()],
  resolve: {
    conditions: ["browser", "development"],
    alias: {
      "@": path.resolve(ROOT, "src"),
    },
  },
  test: {
    environment: "node",
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    server: { deps: { inline: [/node_modules\/(solid-js|@solidjs)\//] } },
  },
});

const isolatedFiles = findIsolatedTestFiles();

export default defineConfig({
  test: {
    sequence: { sequencer: LongestFirstSequencer },
    reporters: process.env.GITHUB_ACTIONS ? ["dot", "github-actions"] : ["default"],
    projects: [
      mergeConfig(
        sharedProjectConfig,
        defineConfig({
          test: {
            name: "shared",
            isolate: false,
            exclude: [...configDefaults.exclude, ...isolatedFiles],
          },
        }),
      ),
      ...(isolatedFiles.length > 0
        ? [
            mergeConfig(
              sharedProjectConfig,
              defineConfig({
                test: {
                  name: "isolated",
                  isolate: true,
                  include: isolatedFiles,
                },
              }),
            ),
          ]
        : []),
    ],
  },
});
