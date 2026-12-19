// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SOUND_CHANGED_EVENT } from "@/lib/site-events";
import {
  isSoundEnabled,
  playSound,
  resetSoundEngineForTest,
  setSoundEnabled,
  SOUND_STORAGE_KEY,
  syncSoundPreference,
  toggleSound,
} from "@/lib/sound-engine";

describe("sound-engine preferences", () => {
  beforeEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.sound;
    resetSoundEngineForTest();
  });

  afterEach(() => {
    localStorage.clear();
    delete document.documentElement.dataset.sound;
    resetSoundEngineForTest();
  });

  it("defaults to enabled when storage is empty", () => {
    expect(isSoundEnabled()).toBe(true);
    expect(syncSoundPreference()).toBe(true);
    expect(document.documentElement.dataset.sound).toBe("on");
  });

  it("persists toggle state, syncs data-sound, and dispatches SOUND_CHANGED_EVENT", () => {
    const listener = vi.fn();
    window.addEventListener(SOUND_CHANGED_EVENT, listener);

    expect(toggleSound({ playCue: false })).toBe(false);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe("off");
    expect(document.documentElement.dataset.sound).toBe("off");
    expect(isSoundEnabled()).toBe(false);
    expect(listener).toHaveBeenCalledTimes(1);

    expect(setSoundEnabled(true, { playCue: false })).toBe(true);
    expect(localStorage.getItem(SOUND_STORAGE_KEY)).toBe("on");
    expect(document.documentElement.dataset.sound).toBe("on");
    expect(listener).toHaveBeenCalledTimes(2);

    window.removeEventListener(SOUND_CHANGED_EVENT, listener);
  });

  it("does not play when muted unless bypassMute is set", () => {
    setSoundEnabled(false, { playCue: false });
    expect(playSound("pill-switch")).toBe(false);
  });

  it("skips requireUnlocked sounds before Web Audio is unlocked", () => {
    expect(playSound("stamp-collect", { requireUnlocked: true })).toBe(false);
  });
});
