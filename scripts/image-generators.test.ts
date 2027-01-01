import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { checkGeneratedArtifacts } from "./check-generated-artifacts";
import {
  FilePostMediaStore,
  publishPostMedia,
  readCoverManifest,
  readPostImageManifest,
} from "./lib/post-media-publisher";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { force: true, recursive: true });
  }
});

describe("post media publisher", () => {
  it("encodes WebP/AVIF variants without uploading source PNG/JPEG and updates hashes on content change", async () => {
    const root = createTemporaryDirectory();
    const sourcesDir = path.join(root, "sources");
    const storeDir = path.join(root, "r2");
    fs.mkdirSync(sourcesDir, { recursive: true });

    const coverSource = path.join(sourcesDir, "hero.png");
    const bodySource = path.join(sourcesDir, "demo.jpg");
    await writeFixture(coverSource, "#00ff00", "png", { width: 32, height: 18 });
    await writeFixture(bodySource, "#ff0000", "jpeg", { width: 24, height: 16 });

    const store = new FilePostMediaStore(storeDir);
    const first = await publishPostMedia({
      covers: [{ sourceFile: coverSource, coverFilename: "demo.png" }],
      postImages: [{ sourceFile: bodySource, slug: "post", filename: "demo.jpg" }],
      store,
      rootDir: root,
    });
    expect(first).toEqual({
      coversPublished: 1,
      coversReused: 0,
      postImagesPublished: 1,
      postImagesReused: 0,
      uploadedObjects: 12,
      skippedObjects: 0,
    });

    const coversFile = path.join(root, "src", "lib", "generated", "covers.json");
    const postImagesFile = path.join(root, "src", "lib", "generated", "post-images.json");
    const coverEntry = readCoverManifest(coversFile)["demo.png"];
    const postImageEntry = readPostImageManifest(postImagesFile)["/posts/images/post/demo.jpg"];

    expect(coverEntry).toMatchObject({
      mobile: expect.stringMatching(/^\/cover\/demo-400\.[a-f0-9]{8}\.webp$/),
      desktop: expect.stringMatching(/^\/cover\/demo-800\.[a-f0-9]{8}\.webp$/),
      full: expect.stringMatching(/^\/cover\/demo\.[a-f0-9]{8}\.webp$/),
      mobileAvif: expect.stringMatching(/^\/cover\/demo-400\.[a-f0-9]{8}\.avif$/),
      desktopAvif: expect.stringMatching(/^\/cover\/demo-800\.[a-f0-9]{8}\.avif$/),
      fullAvif: expect.stringMatching(/^\/cover\/demo\.[a-f0-9]{8}\.avif$/),
      width: 32,
      height: 18,
    });
    expect(postImageEntry).toMatchObject({
      webp: expect.stringMatching(/^\/posts\/images\/post\/demo\.[a-f0-9]{8}\.webp$/),
      mobile: expect.stringMatching(/^\/posts\/images\/post\/demo-800w\.[a-f0-9]{8}\.webp$/),
      desktop: expect.stringMatching(/^\/posts\/images\/post\/demo-1200w\.[a-f0-9]{8}\.webp$/),
      avif: expect.stringMatching(/^\/posts\/images\/post\/demo\.[a-f0-9]{8}\.avif$/),
      mobileAvif: expect.stringMatching(/^\/posts\/images\/post\/demo-800w\.[a-f0-9]{8}\.avif$/),
      desktopAvif: expect.stringMatching(/^\/posts\/images\/post\/demo-1200w\.[a-f0-9]{8}\.avif$/),
      width: 24,
      height: 16,
    });

    const storedFiles = listFiles(storeDir);
    expect(storedFiles).toHaveLength(12);
    expect(storedFiles.every((file) => file.endsWith(".webp") || file.endsWith(".avif"))).toBe(
      true,
    );
    expect((await sharp(path.join(storeDir, postImageEntry.webp.slice(1))).metadata()).format).toBe(
      "webp",
    );
    expect((await sharp(path.join(storeDir, postImageEntry.avif.slice(1))).metadata()).format).toBe(
      "heif",
    );

    const repeated = await publishPostMedia({
      covers: [{ sourceFile: coverSource, coverFilename: "demo.png" }],
      postImages: [{ sourceFile: bodySource, slug: "post", filename: "demo.jpg" }],
      store,
      rootDir: root,
    });
    expect(repeated).toEqual({
      coversPublished: 0,
      coversReused: 1,
      postImagesPublished: 0,
      postImagesReused: 1,
      uploadedObjects: 0,
      skippedObjects: 12,
    });

    await writeFixture(bodySource, "#0000ff", "jpeg", { width: 16, height: 24 });
    const updated = await publishPostMedia({
      postImages: [{ sourceFile: bodySource, slug: "post", filename: "demo.jpg" }],
      store,
      rootDir: root,
    });
    expect(updated.postImagesPublished).toBe(1);
    expect(updated.uploadedObjects).toBe(6);

    const updatedEntry = readPostImageManifest(postImagesFile)["/posts/images/post/demo.jpg"];
    expect(updatedEntry).toMatchObject({ width: 16, height: 24 });
    expect(updatedEntry.webp).not.toBe(postImageEntry.webp);
    expect(updatedEntry.avif).not.toBe(postImageEntry.avif);
    // Immutable objects from the previous version remain intact for cached HTML/RSS consumers.
    expect(fs.existsSync(path.join(storeDir, postImageEntry.webp.slice(1)))).toBe(true);
  });

  it("detects generated manifest changes missing from Git while ignoring unrelated files", async () => {
    const root = createTemporaryDirectory();
    const sourcesDir = path.join(root, "sources");
    const storeDir = path.join(root, "r2");
    fs.mkdirSync(sourcesDir, { recursive: true });
    const coverSource = path.join(sourcesDir, "demo.png");
    await writeFixture(coverSource, "#00ff00", "png");

    await publishPostMedia({
      covers: [{ sourceFile: coverSource, coverFilename: "demo.png" }],
      store: new FilePostMediaStore(storeDir),
      rootDir: root,
    });

    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" });
    git("init", "--quiet");
    git("add", "--", "src/lib/generated");
    expect(() => checkGeneratedArtifacts(root)).not.toThrow();

    fs.writeFileSync(path.join(root, "notes.txt"), "unrelated workspace file");
    expect(() => checkGeneratedArtifacts(root)).not.toThrow();

    const coversFile = path.join(root, "src", "lib", "generated", "covers.json");
    fs.appendFileSync(coversFile, "\n");
    expect(() => checkGeneratedArtifacts(root)).toThrow("covers.json");
  });
});

function createTemporaryDirectory(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "post-media-publisher-test-"));
  temporaryDirectories.push(directory);
  return directory;
}

function listFiles(directory: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

async function writeFixture(
  file: string,
  background: string,
  format: "jpeg" | "png",
  dimensions = { width: 24, height: 16 },
) {
  const image = sharp({
    create: {
      ...dimensions,
      channels: 3,
      background,
    },
  });
  await (format === "jpeg" ? image.jpeg() : image.png()).toFile(file);
}
