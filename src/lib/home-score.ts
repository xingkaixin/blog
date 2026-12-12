import score from "./half-past-four.json";

type Hand = "melody" | "left";

export interface ScoreNote {
  midi: number;
  hand: Hand;
  beat: number;
  /** 秒 */
  time: number;
  duration: number;
  velocity: number;
}

export interface ScoreChord {
  beat: number;
  /** 和弦内音的音级，0 为 C */
  tones: number[];
}

/** 唱片机播放时逐个派发的旋律音，jam 为访客轻点弹出的音 */
export interface RecordNote {
  midi: number;
  velocity: number;
  duration: number;
  jam: boolean;
  bSide?: boolean;
}

export interface Song {
  notes: ScoreNote[];
  chords: ScoreChord[];
  totalBeats: number;
  /** 含末尾余音的秒数 */
  duration: number;
  timeOf(beat: number): number;
  beatOf(time: number): number;
}

// 六八拍按附点四分音符计拍。保留演奏的速度变化，避免画面和录音逐渐错位。
const beatTimes = score.beatTimes.map((ms) => ms / 1000);
const totalBeats = beatTimes.length - 1;

function timeOf(beat: number) {
  const index = Math.max(0, Math.min(Math.floor(beat), totalBeats - 1));
  return beatTimes[index] + (beat - index) * (beatTimes[index + 1] - beatTimes[index]);
}

function beatOf(time: number) {
  if (time <= beatTimes[0]) {
    return 0;
  }
  let low = 0;
  let high = totalBeats;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (beatTimes[middle] <= time) {
      low = middle;
    } else {
      high = middle;
    }
  }
  return low + (time - beatTimes[low]) / (beatTimes[high] - beatTimes[low]);
}

export const homeSong: Song = {
  notes: score.notes.map(([onsetMs, midi, durationMs, velocity, rightHand]) => ({
    midi,
    hand: rightHand ? "melody" : "left",
    time: onsetMs / 1000,
    duration: durationMs / 1000,
    beat: beatOf(onsetMs / 1000),
    // 将这次弱奏的力度映射到首页合成器与粒子动画的动态范围。
    velocity: velocity / 80,
  })),
  chords: score.chords.map((tones, bar) => ({ beat: bar * 2, tones })),
  totalBeats,
  duration: score.duration / 1000,
  timeOf,
  beatOf,
};
