import { Database, SQLiteError } from "bun:sqlite";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { mapWithConcurrency } from "./concurrency";

const MANIFEST_VERSION = 2;

type ArtifactManifestEntry = {
  fingerprint: string;
  outputFingerprints: string[];
};

type ArtifactManifest = {
  version: typeof MANIFEST_VERSION;
  entries: Record<string, ArtifactManifestEntry>;
};

export type ArtifactPlan = {
  key: string;
  fingerprint(): string;
  outputs: string[];
  generate(): Promise<void>;
};

export type ReconcileArtifactsOptions = {
  outputDirectory: string;
  manifestFile: string;
  artifactExtension: `.${string}` | ReadonlyArray<`.${string}`>;
  plans: ArtifactPlan[];
  recursive?: boolean;
  concurrency?: number;
};

export type ReconcileArtifactsResult = {
  generated: number;
  reused: number;
  removed: number;
};

export async function withArtifactDirectoryLock<T>(
  outputDirectory: string,
  generate: () => Promise<T>,
): Promise<T> {
  fs.mkdirSync(outputDirectory, { recursive: true });
  const directory = fs.realpathSync(outputDirectory);
  // 公开目录会随站点部署，自定义输出也只应包含生成的图片。
  const publicAt = directory.lastIndexOf(`${path.sep}public${path.sep}`);
  const lockDirectory =
    publicAt < 0
      ? path.dirname(directory)
      : path.join(directory.slice(0, publicAt + 1), ".cache", "image-locks");
  fs.mkdirSync(lockDirectory, { recursive: true });

  // SQLite 的写锁随连接或进程退出而释放，Ctrl+C 后可直接重跑。
  using db = new Database(
    path.join(lockDirectory, `.image-lock-${fingerprint([directory])}.sqlite`),
  );
  const deadline = Date.now() + 120_000;
  for (;;) {
    try {
      db.exec("BEGIN IMMEDIATE");
      break;
    } catch (error) {
      if (!(error instanceof SQLiteError) || error.code !== "SQLITE_BUSY") {
        throw error;
      }
      if (Date.now() >= deadline) {
        throw new Error(`等待图片生成超时: ${directory}`, { cause: error });
      }
      await Bun.sleep(50);
    }
  }
  return await generate();
}

export async function reconcileArtifacts(
  options: ReconcileArtifactsOptions,
): Promise<ReconcileArtifactsResult> {
  if (options.plans.length === 0) {
    throw new Error("生成计划至少需要一个产物");
  }

  fs.mkdirSync(options.outputDirectory, { recursive: true });
  const manifest = readManifest(options.manifestFile);
  const expectedOutputs = validatePlans(options.outputDirectory, options.plans);

  const reconciled = await mapWithConcurrency(
    options.plans,
    options.concurrency ?? 1,
    async (
      plan,
    ): Promise<{
      key: string;
      state: "generated" | "reused";
      entry: ArtifactManifestEntry;
    }> => {
      const currentFingerprint = plan.fingerprint();
      const currentEntry = manifest.entries[plan.key];
      if (
        currentEntry?.fingerprint === currentFingerprint &&
        currentEntry.outputFingerprints.length === plan.outputs.length &&
        plan.outputs.every(
          (output, index) =>
            fs.existsSync(output) &&
            fingerprint([fs.readFileSync(output)]) === currentEntry.outputFingerprints[index],
        )
      ) {
        return { key: plan.key, state: "reused", entry: currentEntry };
      }

      await plan.generate();
      return {
        key: plan.key,
        state: "generated",
        entry: {
          fingerprint: currentFingerprint,
          outputFingerprints: plan.outputs.map((output) => {
            if (!fs.existsSync(output)) {
              throw new Error(`生成计划未写入声明的输出: ${output}`);
            }
            return fingerprint([fs.readFileSync(output)]);
          }),
        },
      };
    },
  );

  const nextManifest: ArtifactManifest = {
    version: MANIFEST_VERSION,
    entries: Object.fromEntries(reconciled.map((item) => [item.key, item.entry])),
  };

  const extensions = Array.isArray(options.artifactExtension)
    ? options.artifactExtension
    : [options.artifactExtension];
  const removed = removeUnexpectedArtifacts(
    options.outputDirectory,
    expectedOutputs,
    extensions,
    options.recursive ?? false,
  );
  writeManifest(options.manifestFile, nextManifest);
  return {
    generated: reconciled.filter((item) => item.state === "generated").length,
    reused: reconciled.filter((item) => item.state === "reused").length,
    removed,
  };
}

export function fingerprint(parts: Array<string | Buffer>): string {
  const hash = createHash("sha256");
  for (const part of parts) {
    hash.update(part);
  }
  return hash.digest("hex");
}

function validatePlans(outputDirectory: string, plans: ArtifactPlan[]): Set<string> {
  const root = path.resolve(outputDirectory);
  const keys = new Set<string>();
  const outputs = new Set<string>();

  for (const plan of plans) {
    if (!plan.key || keys.has(plan.key)) {
      throw new Error(`生成计划 key 必须唯一: ${plan.key}`);
    }
    keys.add(plan.key);
    if (plan.outputs.length === 0) {
      throw new Error(`生成计划必须声明输出: ${plan.key}`);
    }

    for (const output of plan.outputs) {
      const resolved = path.resolve(output);
      const relative = path.relative(root, resolved);
      if (relative.startsWith("..") || path.isAbsolute(relative)) {
        throw new Error(`生成输出超出目标目录: ${output}`);
      }
      if (outputs.has(resolved)) {
        throw new Error(`生成输出必须唯一: ${output}`);
      }
      outputs.add(resolved);
    }
  }
  return outputs;
}

function removeUnexpectedArtifacts(
  directory: string,
  expected: Set<string>,
  extensions: readonly string[],
  recursive: boolean,
): number {
  let removed = 0;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!recursive) {
        throw new Error(`生成目录包含嵌套目录: ${entryPath}`);
      }
      removed += removeUnexpectedArtifacts(entryPath, expected, extensions, recursive);
      if (fs.readdirSync(entryPath).length === 0) {
        fs.rmdirSync(entryPath);
      }
      continue;
    }
    if (!entry.isFile()) {
      throw new Error(`生成目录包含非文件条目: ${entryPath}`);
    }
    const isManaged = extensions.some((extension) => entry.name.endsWith(extension));
    if (entry.name === ".DS_Store" || (isManaged && !expected.has(path.resolve(entryPath)))) {
      fs.rmSync(entryPath);
      removed += 1;
      continue;
    }
    if (!isManaged) {
      throw new Error(`生成目录包含非生成文件: ${entryPath}`);
    }
  }
  return removed;
}

function readManifest(file: string): ArtifactManifest {
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<ArtifactManifest>;
    if (value.version === MANIFEST_VERSION && isManifestEntries(value.entries)) {
      return value as ArtifactManifest;
    }
  } catch {
    return emptyManifest();
  }
  return emptyManifest();
}

function emptyManifest(): ArtifactManifest {
  return { version: MANIFEST_VERSION, entries: {} };
}

function isManifestEntries(value: unknown): value is Record<string, ArtifactManifestEntry> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every(isManifestEntry)
  );
}

function isManifestEntry(value: unknown): value is ArtifactManifestEntry {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const entry = value as Partial<ArtifactManifestEntry>;
  return (
    typeof entry.fingerprint === "string" &&
    Array.isArray(entry.outputFingerprints) &&
    entry.outputFingerprints.every((outputFingerprint) => typeof outputFingerprint === "string")
  );
}

function writeManifest(file: string, manifest: ArtifactManifest): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    fs.renameSync(temporary, file);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}
