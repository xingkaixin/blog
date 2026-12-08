import type { Locale } from "@/lib/i18n";

const photos = {
  zh: (count: number) => `${count} 张`,
  en: (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`,
};

const zh = {
  title: "照片墙",
  description: "XingKaiXin 按拍摄时间整理的照片与旅行相册。",
  home: "首页",
  photos: photos.zh,
  previewFailed: "相册预览加载失败",
  checkNetwork: "请检查网络后重试。",
  retryPreview: "重试预览",
  intro: (albums: number, count: number) =>
    `走过的 ${albums} 座城市，一共 ${count} 张。每座城市是一卷胶卷：按城市翻，或者沿着时间倒着走。`,
  browseAll: "按时间浏览全部 →",
  random: "随机抽一张",
  cityRolls: "城市胶卷",
  otherRolls: (count: number) => `其余 ${count} 卷`,
  openAlbum: (title: string, count: number) => `打开${title}，${count}张照片`,
  developLog: "冲洗记录",
  monthCell: (month: string, count: number) => `${month}，${count} 张，跳到这个月`,
  loadingAlbums: "正在加载相册",
  loadFailed: "照片暂时无法加载",
  reload: "重新加载",
  readingArchive: "正在读取照片档案",
  viewSwitch: "浏览方式",
  byCity: "按城市",
  byDate: "按时间",
  photoOpenFailed: "照片暂时无法打开",
  retry: "重试",
  breadcrumb: "位置",
  backToRolls: "← 城市胶卷",
  allPhotos: "全部照片",
  filterCitiesLabel: "按城市筛选",
  all: "全部",
  emptyAlbum: "这个相册还没有照片",
  empty: "还没有照片",
  emptyHint: "新照片发布后会按拍摄时间出现在这里。",
  backToWall: "← 回到照片墙",
  lightboxTitle: "照片大图",
  closeLightbox: "关闭大图",
  previous: "上一张照片",
  next: "下一张照片",
  sameMonth: "同一个月的照片",
  viewPhoto: (time: string) => `查看${time}拍摄的照片`,
  loadingNeighbors: "正在加载相邻照片…",
  neighborsFailed: "相邻照片加载失败",
  swipeHint: "左右滑动切换",
  keyHint: "← → 切换 · Esc 关闭",
  monthFailed: "这个月份的照片暂时无法加载。",
  loadingMonth: "正在加载这个月份的照片",
  timeline: "照片时间线",
  jumpToMonth: "按月份跳转",
  scrollLeft: "向左滚动",
  scrollRight: "向右滚动",
};

export type PhotoMessages = typeof zh;

const en: PhotoMessages = {
  title: "Photo Wall",
  description: "XingKaiXin's photos and travel albums, arranged by when they were taken.",
  home: "Home",
  photos: photos.en,
  previewFailed: "Couldn't load album previews",
  checkNetwork: "Check your connection and try again.",
  retryPreview: "Retry previews",
  intro: (albums, count) =>
    `${photos.en(count)} from ${albums} cities I've walked through. Each city is a roll of film: browse by city, or walk back through time.`,
  browseAll: "Browse everything by date →",
  random: "Pick one at random",
  cityRolls: "City rolls",
  otherRolls: (count) => `${count} more rolls`,
  openAlbum: (title, count) => `Open ${title}, ${photos.en(count)}`,
  developLog: "Developing log",
  monthCell: (month, count) => `${month}, ${photos.en(count)}, jump to this month`,
  loadingAlbums: "Loading albums",
  loadFailed: "Photos couldn't load",
  reload: "Reload",
  readingArchive: "Reading the photo archive",
  viewSwitch: "View",
  byCity: "By city",
  byDate: "By date",
  photoOpenFailed: "This photo couldn't open",
  retry: "Retry",
  breadcrumb: "Location",
  backToRolls: "← City rolls",
  allPhotos: "All photos",
  filterCitiesLabel: "Filter by city",
  all: "All",
  emptyAlbum: "This album has no photos yet",
  empty: "No photos yet",
  emptyHint: "New photos show up here by capture date once they're published.",
  backToWall: "← Back to the photo wall",
  lightboxTitle: "Photo viewer",
  closeLightbox: "Close photo viewer",
  previous: "Previous photo",
  next: "Next photo",
  sameMonth: "Photos from the same month",
  viewPhoto: (time) => `View the photo taken ${time}`,
  loadingNeighbors: "Loading nearby photos…",
  neighborsFailed: "Couldn't load nearby photos",
  swipeHint: "Swipe to browse",
  keyHint: "← → to browse · Esc to close",
  monthFailed: "Photos from this month couldn't load.",
  loadingMonth: "Loading photos from this month",
  timeline: "Photo timeline",
  jumpToMonth: "Jump to a month",
  scrollLeft: "Scroll left",
  scrollRight: "Scroll right",
};

export const photoMessages: Record<Locale, PhotoMessages> = { zh, en };

/** 英文版没有相册英文名，相册 id 本身就是城市的英文或拼音，如 chiang-mai → Chiang Mai。 */
export function englishAlbumTitle(albumId: string): string {
  return albumId
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
