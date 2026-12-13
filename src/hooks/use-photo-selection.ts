import { untrack, createMemo, createEffect, createSignal } from "solid-js";
import type { PhotoCatalogIndex, PhotoRecord } from "@/lib/photo-catalog";
import { resolvePhotoSelection } from "@/lib/photo-catalog-browser";

export type PhotoSelectionState =
  | { status: "idle" }
  | { status: "loading"; photoId: string }
  | { status: "ready"; photo: PhotoRecord }
  | { status: "error"; photoId: string; message: string };

type UsePhotoSelectionOptions = {
  catalog: PhotoCatalogIndex | null;
  photoId: string | null | undefined;
  resolvePhoto: (photoId: string) => Promise<PhotoRecord | null>;
  onMissing: () => void;
};

export function usePhotoSelection(props: UsePhotoSelectionOptions) {
  const [state, setState] = createSignal<PhotoSelectionState>({ status: "idle" });
  const [retryCount, setRetryCount] = createSignal(0);
  let lastPhotoRef: PhotoRecord | null = null;
  let selectionCatalog: PhotoCatalogIndex | null = null;
  let resolutionGenerationRef = 0;
  const selectedPhoto = createMemo(() => {
    const value = state();
    return value.status === "ready" ? value.photo : null;
  });

  createEffect(
    () => ({
      catalog: props.catalog,
      onMissing: props.onMissing,
      photoId: props.photoId,
      resolvePhoto: props.resolvePhoto,
      retry: retryCount(),
    }),
    ({ catalog, onMissing, photoId, resolvePhoto }) => {
      if (!catalog) {
        setState({ status: "idle" });
        return undefined;
      }
      if (photoId === undefined) {
        return undefined;
      }
      if (photoId === null) {
        setState({ status: "idle" });
        return undefined;
      }

      if (selectionCatalog === catalog && untrack(selectedPhoto)?.id === photoId) {
        return undefined;
      }

      const generation = resolutionGenerationRef + 1;
      resolutionGenerationRef = generation;
      setState({ status: "loading", photoId });

      void resolvePhotoSelection(photoId, resolvePhoto).then((result) => {
        if (resolutionGenerationRef !== generation) {
          return;
        }
        if (result.status === "error") {
          console.error(`定位照片 ${photoId} 失败`, result.cause);
          setState({ status: "error", photoId, message: result.message });
          return;
        }
        if (result.status === "missing") {
          setState({ status: "idle" });
          onMissing();
          return;
        }
        lastPhotoRef = result.photo;
        selectionCatalog = catalog;
        setState({ status: "ready", photo: result.photo });
      });

      return () => {
        if (resolutionGenerationRef === generation) {
          resolutionGenerationRef += 1;
        }
      };
    },
  );

  const select = (photo: PhotoRecord) => {
    resolutionGenerationRef += 1;
    lastPhotoRef = photo;
    selectionCatalog = props.catalog;
    setState({ status: "ready", photo });
  };

  const dismiss = () => {
    resolutionGenerationRef += 1;
    setState({ status: "idle" });
  };

  const retry = () => {
    setRetryCount((current) => current + 1);
  };

  return {
    state,
    selectedPhoto,
    displayPhoto: createMemo(() => selectedPhoto() ?? lastPhotoRef),
    select,
    dismiss,
    retry,
  };
}
