# 首页唱片机与音乐

曲目：《沙发上的四季》（Seasons from the Sofa），F 大调，72 BPM，40 小节，约 2:18。

乐谱（`src/lib/home-score.ts`）与音色（`src/lib/piano-synth.ts`）同时驱动离线渲染与前端播放同步，改动任一处后必须重新渲染并上传，否则画面节拍会与声音错位。

## 渲染（需本机 ffmpeg）

```bash
# 纯钢琴版
bun run music:render /tmp/home-score.mp3

# 叠加 Lyria 3.5 氛围底轨混音（当前线上版本）
gemini-api music "Minimalist static ambient tape drone in the key of F, sustained warm analog synthesizer pad holding only a soft open fifth on F2, C3, and F3 with gentle low-pass warmth, cozy faint vinyl record crackle and quiet room air, ultra-slow subtle volume breathing, completely beatless, no rhythm, no percussion, no chord changes, no harmonic progression, no arpeggios, no solo instruments, no vocals, tranquil, intimate, soft dark-warm background texture" -m lyria-3.5 --out /tmp/lyria-bed.mp3
bun run music:render /tmp/home-score.mp3 --bed /tmp/lyria-bed.mp3 --bed-pitch 1.05823986
```

- 若生成的氛围底轨中心音高偏移 F 大调，用 `--bed-pitch` 传入移调倍率对齐。
- 混响和击弦噪声带随机成分，每次渲染的 SHA-256 都不同。

## R2 托管与更新

音频托管在公开 R2 bucket（`R2_PHOTO_BUCKET`）的 `audio/` 路径（不进 Git、不参与照片发布与回收）：

```text
https://photos.xingkaixin.me/audio/seasons-from-the-sofa/<sha256前16位>.mp3
```

- 上传头：`Content-Type: audio/mpeg`、`Cache-Control: public, max-age=31536000, immutable`。
- 重新渲染时必须上传到新哈希路径，再更新 `src/components/astro/RecordPlayer.astro` 的 `src`，不要覆盖已缓存的旧文件。
- 原生 `<audio>` 不启用 `crossorigin`，无需修改照片 CORS 配置。
