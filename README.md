# AutoSubs – Subtitles Made Simple

> **Fork:** This is a personal fork of [AutoSubs](https://github.com/tmoroney/auto-subs) by [Tom Moroney](https://github.com/tmoroney). See [Credits](#credits) below.

Create high‑quality subtitles with **one click**. AutoSubs delivers **fast, accurate, and fully customisable** subtitles in a sleek, intuitive interface — works standalone or integrated with DaVinci Resolve.

---

## What AutoSubs Does

AutoSubs runs **AI transcription models locally** on your machine — no cloud, no subscription. Drop in any audio or video file, and it produces accurate, timestamped subtitles with speaker labels.

**Core capabilities:**
- Fast, accurate transcription in many languages
- Speaker diarization with automatic labeling and colors
- Translation to English (more languages coming)
- Export to SRT, plain text, or directly into DaVinci Resolve
- Per-speaker subtitle styling (color, outline, border) when using Resolve
- **Batch queue** — add multiple files and process them sequentially, unattended

Generate Subtitles & Label Speakers |  Advanced Settings
:-------------------------:|:-------------------------:
<img width="800" alt="Transcription Page" src="https://github.com/user-attachments/assets/ca00769b-93e2-4127-b604-a9108bf8451a"> | <img width="800" alt="Advanced Settings" src="https://github.com/user-attachments/assets/be1a111a-71c5-4d8d-ad8c-d9e889e3e7ab">

---

## Architecture Overview

AutoSubs is a [Tauri](https://tauri.app) desktop app — a **React + TypeScript** frontend backed by a **Rust** engine, packaged as a native app for Windows, macOS, and Linux.

```mermaid
graph TB
    subgraph Frontend ["Frontend (React + TypeScript)"]
        UI[UI Components]
        CTX[State Contexts\nTranscript · Models · Progress · Settings]
        UI <--> CTX
    end

    subgraph Tauri ["Tauri Bridge"]
        IPC[IPC Commands + Events]
    end

    subgraph Backend ["Rust Backend"]
        API[Command Handlers]
        AP[Audio Preprocessor]
        API --> AP
    end

    subgraph Engine ["Transcription Engine"]
        EM[Engine Manager]
        EM --> W[Whisper]
        EM --> P[Parakeet / Moonshine]
        EM --> D[Pyannote Diarization]
        EM --> FMT[Formatter\nline breaking · timing · CPS]
        EM --> TR[Translator]
    end

    subgraph External ["External"]
        FF[FFmpeg Sidecar]
        HF[HuggingFace Hub\nmodel downloads]
    end

    subgraph Resolve ["DaVinci Resolve (Optional)"]
        LUA[AutoSubs.lua Script]
    end

    Frontend <--> Tauri
    Tauri <--> Backend
    Backend --> Engine
    AP --> FF
    Engine --> HF
    LUA <-.->|IPC| Tauri
```

**How a transcription works end-to-end:**
1. User selects a file and clicks Transcribe
2. Rust backend preprocesses audio via FFmpeg (normalization, format conversion)
3. Transcription engine runs the chosen AI model (Whisper / Parakeet / Moonshine) locally
4. Optionally runs Pyannote for speaker diarization and Google Translate for translation
5. Formatter applies line-breaking, timing constraints, and language-specific rules
6. Results stream back to the UI in real time; user edits and exports

---

## Quick Start

### 1) Download & Install

**🪟 Windows + 🍎 macOS + 🐧 Linux:**
No pre-built releases are available for this fork yet. Build from source using the [Dev Setup](#dev-setup) instructions below.

> To use the original AutoSubs without the queue feature, download the official release from [tmoroney/auto-subs](https://github.com/tmoroney/auto-subs/releases/latest).

### 2) Choose a Workflow

#### Standalone Mode
1. Launch AutoSubs and select an audio/video file.
2. Pick your model and language/translation options.
3. Click **Transcribe**. Edit speakers/subtitles as needed.
4. Export as SRT, text, or copy to clipboard.

#### DaVinci Resolve Mode
1. Open DaVinci Resolve → **Workspace → Scripts → AutoSubs**.
2. Select your timeline/audio source and settings.
3. Click **Transcribe**. Edit speakers/subtitles as needed.
4. Send styled subtitles back to Resolve.

> [!WARNING]
> AutoSubs will not work with the Mac App Store version of DaVinci Resolve. Re-install from the [official website](https://www.blackmagicdesign.com/products/davinciresolve/) if needed.

---

## What's New in This Fork

### Batch Transcription Queue
The original AutoSubs processes one file at a time. This fork adds a **queue panel** that lets you load multiple files and walk away.

- **Add any number of files** via file picker or drag-and-drop (wav, mp3, m4a, mp4, mov, mkv, and 15 other formats)
- **Sequential processing** — files run one at a time, fully utilizing your hardware per file
- **Live progress per item** — step name and percentage shown for the active file
- **Status tracking** — each item moves through `pending → processing → done` (or `error` / `cancelled`)
- **Per-item controls** — remove pending items, retry failed or cancelled ones
- **Clear completed** — one click to remove all finished items
- **Bulk export** — export all completed transcripts at once as SRT or plain text, with optional speaker labels

---

## What's New in V3 (upstream)
- **New, cleaner UI** — easier to use and more consistent
- **Faster + lighter** — ~3× lower idle memory on a new Rust backend
- **Smarter models** — more choices, easy delete, and clear status badges
- **Better timing** — accurate with variable frame rates and drop-frame
- **Standalone mode** — transcribe any file, no Resolve required
- **Powerful editors** — modern subtitle editor and advanced per-speaker styling

---

## Contributing

PRs are welcome! For a full breakdown of the codebase before diving in, see the **[AutoSubs DeepWiki](https://deepwiki.com/tmoroney/auto-subs)**.

### Dev Setup

1. Clone the repo.
2. Install prerequisites: Node.js + Rust toolchain — see [tauri.app](https://tauri.app).
3. Start the app in dev mode:
   ```bash
   cd AutoSubs-App
   npm install
   npm run tauri dev
   ```
4. For Resolve integration during development, copy `AutoSubs-App/src-tauri/resources/Testing-AutoSubs.lua` into your Resolve scripts folder:
   - **Windows:** `%appdata%/Blackmagic Design/DaVinci Resolve/Support/Fusion/Scripts/Utility`
   - **macOS:** `/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility`

   Then change the path in `Testing-AutoSubs.lua` to point to your local AutoSubs installation and open it from Resolve via **Workspace → Scripts → Testing-AutoSubs**.

Backend code lives under `AutoSubs-App/src-tauri/`.

---

## Credits

This project is a fork of [AutoSubs](https://github.com/tmoroney/auto-subs) by [Tom Moroney](https://github.com/tmoroney), licensed under the [MIT License](LICENSE). The original copyright notice is preserved in full.

Additional modifications by [Sean Shvo](https://github.com/seanshvo).
