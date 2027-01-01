import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { fingerprint } from "./artifact-reconciler";
import {
  avifRendererFingerprintParts,
  bunImageRendererFingerprintParts,
  writeAvifVariants,
  writeWebpVariants,
  type WebpVariant,
} from "./bun-image";
import { mapWithConcurrency } from "./concurrency";

const SUPPORTED_SOURCE_EXTENSIONS = new Set([".webp", ".png", ".jpg", ".jpeg"]);
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";
const UPLOAD_CONCURRENCY = 12;

export type CoverVariantKey = "mobile" | "desktop" | "full";
export type CoverAvifVariantKey = "mobileAvif" | "desktopAvif" | "fullAvif";
export type PostImageVariantKey = "webp" | "mobile" | "desktop";
export type PostImageAvifVariantKey = "avif" | "mobileAvif" | "desktopAvif";

export type MediaVariantSpec<Key extends string> = WebpVariant & {
  key: Key;
  suffix: string;
};

export type CoverManifestEntry = Record<CoverVariantKey | CoverAvifVariantKey, string> & {
  width: number;
  height: number;
};

export type PostImageManifestEntry = Record<
  PostImageVariantKey | PostImageAvifVariantKey,
  string
> & {
  width: number;
  height: number;
};

export const COVER_WEBP_VARIANTS: ReadonlyArray<MediaVariantSpec<CoverVariantKey>> = [
  { key: "mobile", suffix: "-400", width: 400, quality: 82 },
  { key: "desktop", suffix: "-800", width: 800, quality: 82 },
  { key: "full", suffix: "", width: null, quality: 85 },
];

export const COVER_AVIF_VARIANTS: ReadonlyArray<MediaVariantSpec<CoverAvifVariantKey>> = [
  { key: "mobileAvif", suffix: "-400", width: 400, quality: 55 },
  { key: "desktopAvif", suffix: "-800", width: 800, quality: 55 },
  { key: "fullAvif", suffix: "", width: null, quality: 55 },
];

export const POST_IMAGE_WEBP_VARIANTS: ReadonlyArray<MediaVariantSpec<PostImageVariantKey>> = [
  { key: "webp", suffix: "", width: null, quality: 85 },
  { key: "mobile", suffix: "-800w", width: 800, quality: 80 },
  { key: "desktop", suffix: "-1200w", width: 1200, quality: 80 },
];

export const POST_IMAGE_AVIF_VARIANTS: ReadonlyArray<MediaVariantSpec<PostImageAvifVariantKey>> = [
  { key: "avif", suffix: "", width: null, quality: 55 },
  { key: "mobileAvif", suffix: "-800w", width: 800, quality: 55 },
  { key: "desktopAvif", suffix: "-1200w", width: 1200, quality: 55 },
];

export interface PostMediaStore {
  has(key: string): Promise<boolean>;
  putImmutable(key: string, body: Uint8Array, contentType: string): Promise<"uploaded" | "skipped">;
  close?(): void;
}

export type R2PostMediaStoreOptions = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

export type R2PostMediaClient = Pick<S3Client, "send" | "destroy">;

type R2MediaEnvironment = Readonly<Record<string, string | undefined>>;

type R2MediaEnvKey =
  | "R2_ACCOUNT_ID"
  | "R2_ACCESS_KEY_ID"
  | "R2_SECRET_ACCESS_KEY"
  | "R2_PHOTO_BUCKET";

export class R2PostMediaStore implements PostMediaStore {
  readonly bucket: string;
  readonly client: R2PostMediaClient;
  private readonly preloadedPrefixes = new Set<string>();
  private readonly knownKeys = new Set<string>();

  constructor(options: R2PostMediaStoreOptions, client?: R2PostMediaClient) {
    this.bucket = options.bucket;
    this.client =
      client ??
      new S3Client({
        endpoint: `https://${options.accountId}.r2.cloudflarestorage.com`,
        region: "auto",
        credentials: {
          accessKeyId: options.accessKeyId,
          secretAccessKey: options.secretAccessKey,
        },
      });
  }

  async preloadPrefix(prefix: string): Promise<number> {
    let count = 0;
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      for (const object of page.Contents ?? []) {
        if (object.Key) {
          this.knownKeys.add(object.Key);
          count += 1;
        }
      }
      if (!page.IsTruncated) {
        break;
      }
      continuationToken = page.NextContinuationToken;
    } while (continuationToken);
    this.preloadedPrefixes.add(prefix);
    return count;
  }

  async has(key: string): Promise<boolean> {
    if (this.knownKeys.has(key)) {
      return true;
    }
    for (const prefix of this.preloadedPrefixes) {
      if (key.startsWith(prefix)) {
        return false;
      }
    }
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      this.knownKeys.add(key);
      return true;
    } catch (error) {
      if (isMissingObject(error)) {
        return false;
      }
      throw error;
    }
  }

  async putImmutable(
    key: string,
    body: Uint8Array,
    contentType: string,
  ): Promise<"uploaded" | "skipped"> {
    if (this.knownKeys.has(key)) {
      return "skipped";
    }
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          CacheControl: IMMUTABLE_CACHE_CONTROL,
          IfNoneMatch: "*",
        }),
      );
      this.knownKeys.add(key);
      return "uploaded";
    } catch (error) {
      if (isConditionalConflict(error)) {
        this.knownKeys.add(key);
        return "skipped";
      }
      throw error;
    }
  }

  close(): void {
    this.client.destroy();
  }
}

export class FilePostMediaStore implements PostMediaStore {
  readonly rootDirectory: string;

  constructor(rootDirectory: string) {
    this.rootDirectory = path.resolve(rootDirectory);
  }

  async has(key: string): Promise<boolean> {
    return fs.existsSync(resolveSafeFilePath(this.rootDirectory, key));
  }

  async putImmutable(
    key: string,
    body: Uint8Array,
    _contentType: string,
  ): Promise<"uploaded" | "skipped"> {
    const target = resolveSafeFilePath(this.rootDirectory, key);
    if (fs.existsSync(target)) {
      return "skipped";
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const temporary = path.join(
      path.dirname(target),
      `.${path.basename(target)}.${randomUUID()}.tmp`,
    );
    try {
      fs.writeFileSync(temporary, body);
      fs.renameSync(temporary, target);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
    return "uploaded";
  }
}

export function createR2PostMediaStore(
  environment: R2MediaEnvironment = process.env,
): R2PostMediaStore {
  const read = (key: R2MediaEnvKey): string => {
    const value = environment[key]?.trim();
    if (!value) {
      throw new Error(`缺少环境变量 ${key}`);
    }
    return value;
  };
  return new R2PostMediaStore({
    accountId: read("R2_ACCOUNT_ID"),
    accessKeyId: read("R2_ACCESS_KEY_ID"),
    secretAccessKey: read("R2_SECRET_ACCESS_KEY"),
    bucket: read("R2_PHOTO_BUCKET"),
  });
}

export type CoverPublishInput = {
  sourceFile: string;
  coverFilename: string;
};

export type PostImagePublishInput = {
  sourceFile: string;
  slug: string;
  filename?: string;
};

export type PublishPostMediaOptions = {
  covers?: CoverPublishInput[];
  postImages?: PostImagePublishInput[];
  store: PostMediaStore;
  coversFile?: string;
  postImagesFile?: string;
  rootDir?: string;
};

export type PublishPostMediaResult = {
  coversPublished: number;
  coversReused: number;
  postImagesPublished: number;
  postImagesReused: number;
  uploadedObjects: number;
  skippedObjects: number;
};

export function defaultPostMediaPaths(rootDir = process.cwd()): {
  coversFile: string;
  postImagesFile: string;
} {
  return {
    coversFile: path.join(rootDir, "src", "lib", "generated", "covers.json"),
    postImagesFile: path.join(rootDir, "src", "lib", "generated", "post-images.json"),
  };
}

export function readCoverManifest(coversFile: string): Record<string, CoverManifestEntry> {
  if (!fs.existsSync(coversFile)) {
    return {};
  }
  return JSON.parse(fs.readFileSync(coversFile, "utf8")) as Record<string, CoverManifestEntry>;
}

export function readPostImageManifest(
  postImagesFile: string,
): Record<string, PostImageManifestEntry> {
  if (!fs.existsSync(postImagesFile)) {
    return {};
  }
  return JSON.parse(fs.readFileSync(postImagesFile, "utf8")) as Record<
    string,
    PostImageManifestEntry
  >;
}

export async function publishPostMedia(
  options: PublishPostMediaOptions,
): Promise<PublishPostMediaResult> {
  const defaults = defaultPostMediaPaths(options.rootDir);
  const coversFile = options.coversFile ?? defaults.coversFile;
  const postImagesFile = options.postImagesFile ?? defaults.postImagesFile;
  const covers = options.covers ?? [];
  const postImages = options.postImages ?? [];

  let coversPublished = 0;
  let coversReused = 0;
  let postImagesPublished = 0;
  let postImagesReused = 0;
  let uploadedObjects = 0;
  let skippedObjects = 0;

  if (covers.length > 0) {
    const manifest = readCoverManifest(coversFile);
    for (const item of covers) {
      const result = await publishSingleImage({
        sourceFile: item.sourceFile,
        manifestKey: item.coverFilename,
        objectPrefix: "cover",
        stem: stripExtension(item.coverFilename),
        webpVariants: COVER_WEBP_VARIANTS,
        avifVariants: COVER_AVIF_VARIANTS,
        metadataVariant: "full",
        existingEntry: manifest[item.coverFilename],
        store: options.store,
      });
      manifest[item.coverFilename] = result.entry;
      if (result.reused) {
        coversReused += 1;
      } else {
        coversPublished += 1;
      }
      uploadedObjects += result.uploadedObjects;
      skippedObjects += result.skippedObjects;
    }
    writeSortedJsonAtomic(coversFile, manifest);
  }

  if (postImages.length > 0) {
    const manifest = readPostImageManifest(postImagesFile);
    for (const item of postImages) {
      const filename = item.filename ?? path.basename(item.sourceFile);
      const manifestKey = `/posts/images/${item.slug}/${filename}`;
      const result = await publishSingleImage({
        sourceFile: item.sourceFile,
        manifestKey,
        objectPrefix: `posts/images/${item.slug}`,
        stem: stripExtension(filename),
        webpVariants: POST_IMAGE_WEBP_VARIANTS,
        avifVariants: POST_IMAGE_AVIF_VARIANTS,
        metadataVariant: "webp",
        existingEntry: manifest[manifestKey],
        store: options.store,
      });
      manifest[manifestKey] = result.entry;
      if (result.reused) {
        postImagesReused += 1;
      } else {
        postImagesPublished += 1;
      }
      uploadedObjects += result.uploadedObjects;
      skippedObjects += result.skippedObjects;
    }
    writeSortedJsonAtomic(postImagesFile, manifest);
  }

  return {
    coversPublished,
    coversReused,
    postImagesPublished,
    postImagesReused,
    uploadedObjects,
    skippedObjects,
  };
}

type SingleImagePublishSpec<Key extends string, AvifKey extends string> = {
  sourceFile: string;
  manifestKey: string;
  objectPrefix: string;
  stem: string;
  webpVariants: ReadonlyArray<MediaVariantSpec<Key>>;
  avifVariants: ReadonlyArray<MediaVariantSpec<AvifKey>>;
  metadataVariant: Key;
  existingEntry: (Record<Key | AvifKey, string> & { width: number; height: number }) | undefined;
  store: PostMediaStore;
};

async function publishSingleImage<Key extends string, AvifKey extends string>(
  spec: SingleImagePublishSpec<Key, AvifKey>,
): Promise<{
  entry: Record<Key | AvifKey, string> & { width: number; height: number };
  reused: boolean;
  uploadedObjects: number;
  skippedObjects: number;
}> {
  const sourceExt = path.extname(spec.sourceFile).toLowerCase();
  if (!SUPPORTED_SOURCE_EXTENSIONS.has(sourceExt)) {
    throw new Error(`不支持的图片格式 "${sourceExt}": ${spec.sourceFile}`);
  }
  if (!fs.existsSync(spec.sourceFile) || !fs.statSync(spec.sourceFile).isFile()) {
    throw new Error(`源图片不存在: ${spec.sourceFile}`);
  }

  const sourceBytes = fs.readFileSync(spec.sourceFile);
  const webpRendererFingerprint = fingerprint([
    JSON.stringify(spec.webpVariants),
    ...bunImageRendererFingerprintParts(),
  ]);
  const avifRendererFingerprint = fingerprint([
    JSON.stringify(spec.avifVariants),
    ...avifRendererFingerprintParts(),
  ]);
  const webpHash = fingerprint([webpRendererFingerprint, sourceBytes]).slice(0, 8);
  const avifHash = fingerprint([avifRendererFingerprint, sourceBytes]).slice(0, 8);

  const webpTargets = spec.webpVariants.map((variant) => ({
    variant,
    objectKey: `${spec.objectPrefix}/${spec.stem}${variant.suffix}.${webpHash}.webp`,
    contentType: "image/webp" as const,
  }));
  const avifTargets = spec.avifVariants.map((variant) => ({
    variant,
    objectKey: `${spec.objectPrefix}/${spec.stem}${variant.suffix}.${avifHash}.avif`,
    contentType: "image/avif" as const,
  }));
  const allTargets = [...webpTargets, ...avifTargets];

  const expectedPaths = Object.fromEntries(
    allTargets.map((target) => [target.variant.key, `/${target.objectKey}`]),
  ) as Record<Key | AvifKey, string>;

  const hasAllRemote = (
    await Promise.all(allTargets.map((target) => spec.store.has(target.objectKey)))
  ).every(Boolean);

  if (
    hasAllRemote &&
    spec.existingEntry &&
    allTargets.every(
      (target) => spec.existingEntry?.[target.variant.key] === `/${target.objectKey}`,
    )
  ) {
    return {
      entry: spec.existingEntry,
      reused: true,
      uploadedObjects: 0,
      skippedObjects: allTargets.length,
    };
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "post-media-publish-"));
  try {
    const webpTempFiles = webpTargets.map((target) =>
      path.join(tempDir, path.basename(target.objectKey)),
    );
    const avifTempFiles = avifTargets.map((target) =>
      path.join(tempDir, path.basename(target.objectKey)),
    );

    await writeWebpVariants(spec.sourceFile, webpTempFiles, [...spec.webpVariants]);
    await writeAvifVariants(spec.sourceFile, avifTempFiles, [...spec.avifVariants]);

    const metadataIndex = spec.webpVariants.findIndex(
      (variant) => variant.key === spec.metadataVariant,
    );
    const { width, height } = await new Bun.Image(webpTempFiles[metadataIndex]).metadata();

    const uploadJobs = [
      ...webpTargets.map((target, index) => ({
        key: target.objectKey,
        file: webpTempFiles[index],
        contentType: target.contentType,
      })),
      ...avifTargets.map((target, index) => ({
        key: target.objectKey,
        file: avifTempFiles[index],
        contentType: target.contentType,
      })),
    ];

    const outcomes = await mapWithConcurrency(uploadJobs, UPLOAD_CONCURRENCY, async (job) =>
      spec.store.putImmutable(job.key, new Uint8Array(fs.readFileSync(job.file)), job.contentType),
    );
    const uploadedObjects = outcomes.filter((outcome) => outcome === "uploaded").length;
    const skippedObjects = outcomes.filter((outcome) => outcome === "skipped").length;

    return {
      entry: { ...expectedPaths, width, height },
      reused: uploadedObjects === 0,
      uploadedObjects,
      skippedObjects,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export function writeSortedJsonAtomic<T>(filePath: string, data: Record<string, T>): void {
  const sorted = Object.fromEntries(
    Object.keys(data)
      .toSorted()
      .map((key) => [key, data[key]]),
  );
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${randomUUID()}.tmp`,
  );
  try {
    fs.writeFileSync(temporary, `${JSON.stringify(sorted, null, 2)}\n`, "utf8");
    fs.renameSync(temporary, filePath);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function stripExtension(filename: string): string {
  const ext = path.extname(filename);
  return ext ? filename.slice(0, -ext.length) : filename;
}

function resolveSafeFilePath(rootDirectory: string, key: string): string {
  const target = path.resolve(rootDirectory, key);
  const relative = path.relative(rootDirectory, target);
  if (relative.length === 0 || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`无效的对象 key: ${key}`);
  }
  return target;
}

function isMissingObject(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const status =
    "$metadata" in error
      ? (error as Error & { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
      : undefined;
  return error.name === "NoSuchKey" || error.name === "NotFound" || status === 404;
}

function isConditionalConflict(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const status =
    "$metadata" in error
      ? (error as Error & { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
      : undefined;
  return status === 409 || status === 412;
}
