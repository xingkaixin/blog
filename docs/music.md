# 首页音乐

当前首页的 `src/components/astro/FlightHome.astro` 播放《四点半的窗台 · 远帆》（Half Past Four · Distant Sail），时长约 2 分 38 秒。钢琴、大提琴、竖琴和弦乐使用 PlainScore 0.4.0 与 S. Christian Collins 的 MuseScore General 音色库（MIT）渲染。

更换录音时，更新该组件的音频地址和中英文曲名。

## 旧版客厅唱片机

《四点半的窗台》（Half Past Four）是 D 大调钢琴独奏，6/8 拍，60 小节，约 2 分 26 秒。

钢琴单音采样来自 Alexander Holm 的 [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3)（[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)），经过移调、包络处理和混音。录音的署名保存在 MP3 元数据和片尾字幕中。

`src/lib/half-past-four.json` 记录与录音对齐的演奏数据。时间单位为毫秒。

- `duration` 包含结尾余音。`beatTimes` 按附点四分音符记拍，每小节两拍，末项为最后一小节的结束时间。
- `chords` 按小节列出可供合奏的音级，C 为 0。
- `notes` 每项依次为起音时间、MIDI 音高、按键时长、力度和左右手标记（左手 0，右手 1）。

`src/lib/home-score.ts` 将演奏数据转换成首页琴键、节拍动画、合奏和 B 面变奏共用的乐谱。更换录音时要同步更新乐谱及中英文曲名。

`bun run music:render /tmp/home-score.mp3` 使用首页合成器生成乐谱试听版，需要安装 ffmpeg。合成器也用于访客合奏和 B 面变奏，音色与正式录音不同。

## R2 托管与更新

音频托管在公开 R2 bucket（`R2_PHOTO_BUCKET`）的 `audio/` 路径（不进 Git、不参与照片发布与回收）：

```text
https://photos.xingkaixin.me/audio/half-past-four/<sha256前16位>.mp3
```

- 上传头：`Content-Type: audio/mpeg`、`Cache-Control: public, max-age=31536000, immutable`。
- 重新渲染时必须上传到新哈希路径，再更新对应播放器的 `src`，不要覆盖已缓存的旧文件。
- 原生 `<audio>` 不启用 `crossorigin`，无需修改照片 CORS 配置。
