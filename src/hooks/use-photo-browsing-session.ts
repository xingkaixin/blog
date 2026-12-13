import { createMemo, createEffect } from "solid-js";
import { usePhotoLocation } from "@/hooks/use-photo-location";
import { usePhotoSelection } from "@/hooks/use-photo-selection";
import {
  type PhotoCatalogIndex,
  type PhotoMonthCatalog,
  type PhotoPeriod,
  type PhotoRecord,
} from "@/lib/photo-catalog";
import { planPhotoNavigation, type PhotoNavigation } from "@/lib/photo-catalog-browser";
import {
  planOverviewOpen,
  planPhotoClose,
  planPhotoOpen,
  planPhotoSelection,
  planTimelineOpen,
  planTimelineSelection,
} from "@/lib/photo-location";

type UsePhotoBrowsingSessionOptions = {
  index: PhotoCatalogIndex | null;
  months: Readonly<Record<string, PhotoMonthCatalog>>;
  monthErrors: Readonly<Record<string, string>>;
  requestMonth: (period: PhotoPeriod) => void;
  retryMonth: (period: PhotoPeriod) => void;
  resolvePhoto: (photoId: string) => Promise<PhotoRecord | null>;
};

export type PhotoBrowsingNavigation = PhotoNavigation & {
  status: "ready" | "loading" | "error";
};

const OVERVIEW_VIEW = { mode: "overview" } as const;

export function usePhotoBrowsingSession(props: UsePhotoBrowsingSessionOptions) {
  const { location, navigate } = usePhotoLocation(() => props.index);
  const view = createMemo(() => location()?.view ?? OVERVIEW_VIEW);

  const closeMissingPhoto = () => {
    navigate(planPhotoClose(window.location.href, window.history.state));
  };
  const {
    state: selectionState,
    selectedPhoto,
    displayPhoto,
    retry: retryPhoto,
    select,
    dismiss,
  } = usePhotoSelection({
    get catalogReady() {
      return props.index !== null;
    },
    get photoId() {
      return location()?.photoId;
    },
    get resolvePhoto() {
      return props.resolvePhoto;
    },
    onMissing: closeMissingPhoto,
  });

  const albumId = createMemo(() => {
    const current = view();
    return current.mode === "timeline" ? current.albumId : null;
  });
  const navigationPlan = createMemo(() => {
    const photo = displayPhoto();
    return props.index && photo
      ? planPhotoNavigation(props.index, photo, albumId(), props.months)
      : null;
  });
  createEffect(
    () => ({
      request: props.requestMonth,
      errors: props.monthErrors,
      plan: navigationPlan(),
      photo: selectedPhoto(),
    }),
    ({ request, errors, plan, photo }) => {
      if (!photo || !plan) {
        return;
      }
      for (const period of plan.pendingPeriods) {
        if (!errors[period.month]) {
          request(period);
        }
      }
    },
  );

  const retryNavigation = () => {
    const plan = navigationPlan();
    if (!selectedPhoto() || !plan) {
      return;
    }
    for (const period of plan.pendingPeriods) {
      if (props.monthErrors[period.month]) {
        props.retryMonth(period);
      }
    }
  };

  const navigation = createMemo<PhotoBrowsingNavigation | null>(() => {
    const plan = navigationPlan();
    return (
      plan && {
        ...plan.navigation,
        status: plan.pendingPeriods.some((period) => props.monthErrors[period.month])
          ? "error"
          : plan.pendingPeriods.length > 0
            ? "loading"
            : "ready",
      }
    );
  });

  const openPhoto = (photo: PhotoRecord) => {
    navigate(planPhotoOpen(window.location.href, window.history.state, photo.id));
    select(photo);
  };
  const openRandomPhoto = () => {
    const photoIds = props.index ? Object.keys(props.index.photoMonths) : [];
    const photoId = photoIds[Math.floor(Math.random() * photoIds.length)];
    if (photoId) {
      navigate(planPhotoOpen(window.location.href, window.history.state, photoId));
    }
  };
  const selectPhoto = (photo: PhotoRecord) => {
    navigate(planPhotoSelection(window.location.href, window.history.state, photo.id));
    select(photo);
  };
  const closePhoto = () => {
    // 先切换本地状态以立即播放退出动画，URL 随后收敛到同一结果。
    dismiss();
    navigate(planPhotoClose(window.location.href, window.history.state), "manual");
  };
  const openTimeline = (albumId: string | null) => {
    navigate(planTimelineOpen(window.location.href, window.history.state, albumId), "top");
  };
  const selectAlbum = (albumId: string | null) => {
    navigate(planTimelineSelection(window.location.href, window.history.state, albumId), "top");
  };
  const returnToOverview = () => {
    dismiss();
    const plan = planOverviewOpen(window.location.href, window.history.state);
    navigate(plan, plan.history === "back" ? "preserve" : "top");
  };

  return {
    view,
    selectionState,
    selectedPhoto,
    displayPhoto,
    navigation,
    retryNavigation,
    retryPhoto,
    openPhoto,
    openRandomPhoto,
    selectPhoto,
    closePhoto,
    openTimeline,
    selectAlbum,
    returnToOverview,
  };
}
