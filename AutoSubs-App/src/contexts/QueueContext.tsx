import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { writeTextFile } from '@tauri-apps/plugin-fs';
import { join } from '@tauri-apps/api/path';
import { toast } from 'sonner';
import { TranscriptionOptions } from '@/types';
import { useSettings } from '@/contexts/SettingsContext';
import { useModels } from '@/contexts/ModelsContext';
import { useProgress } from '@/contexts/ProgressContext';
import { useTranscript } from '@/contexts/TranscriptContext';
import { diarizeModel } from '@/lib/models';
import { generateSrt } from '@/utils/srt-utils';
import { readTranscript, generateTranscriptTxt } from '@/utils/file-utils';

export type QueueItemStatus = 'pending' | 'processing' | 'done' | 'error' | 'cancelled';

export interface QueueItem {
  id: string;
  filePath: string;
  fileName: string;
  status: QueueItemStatus;
  progress: number;
  error?: string;
  transcriptFilename?: string;
  srtPath?: string;
  addedAt: number;
}

interface QueueContextValue {
  items: QueueItem[];
  addFiles: (paths: string[]) => void;
  removeItem: (id: string) => void;
  retryItem: (id: string) => void;
  clearCompleted: () => void;
  selectedItemId: string | null;
  selectItem: (id: string | null) => void;
  isRunning: boolean;
  currentItemId: string | null;
  startQueue: () => void;
  pendingCount: number;
  bulkExport: (outputDir: string, format: 'srt' | 'txt', includeSpeakers: boolean) => Promise<{ succeeded: number; failed: number }>;
}

const QueueContext = createContext<QueueContextValue | null>(null);

function basename(path: string): string {
  return path.split(/[/\\]/).pop() || path;
}

function stripExtension(name: string): string {
  return name.replace(/\.[^/.\\]+$/, '');
}

function deriveSrtPath(sourcePath: string): string {
  const lastSep = Math.max(sourcePath.lastIndexOf('/'), sourcePath.lastIndexOf('\\'));
  const dir = lastSep >= 0 ? sourcePath.slice(0, lastSep + 1) : '';
  const name = stripExtension(basename(sourcePath));
  return `${dir}${name}.srt`;
}

export function QueueProvider({ children }: { children: React.ReactNode }) {
  const { settings } = useSettings();
  const { modelsState, downloadedModelValues, checkDownloadedModels } = useModels();
  const { clearProgressSteps, completeAllProgressSteps, setupEventListeners } = useProgress();
  const { processTranscriptionResults, loadSubtitles } = useTranscript();

  const [items, setItems] = useState<QueueItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [currentItemId, setCurrentItemId] = useState<string | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const itemsRef = useRef<QueueItem[]>([]);
  const workerBusyRef = useRef(false);
  const settingsRef = useRef(settings);
  const modelsRef = useRef(modelsState);
  const downloadedRef = useRef(downloadedModelValues);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    modelsRef.current = modelsState;
  }, [modelsState]);

  useEffect(() => {
    downloadedRef.current = downloadedModelValues;
  }, [downloadedModelValues]);

  const updateItem = useCallback((id: string, patch: Partial<QueueItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }, []);

  const processOne = useCallback(async (item: QueueItem) => {
    const s = settingsRef.current;
    const models = modelsRef.current;
    const downloaded = downloadedRef.current;

    const isModelCached = models[s.model]?.isDownloaded ?? false;
    const isDiarizeDownloaded = downloaded.includes(diarizeModel.value);
    const hasPendingDownloads = !isModelCached || (s.enableDiarize && !isDiarizeDownloaded);

    clearProgressSteps();
    setupEventListeners({
      targetLanguage: s.targetLanguage,
      language: s.language,
      isResolveMode: false,
      hasPendingDownloads,
      enableDiarize: s.enableDiarize,
    });

    const options: TranscriptionOptions = {
      audioPath: item.filePath,
      offset: 0,
      model: models[s.model].value,
      lang: s.language,
      translate: s.translate,
      targetLanguage: s.targetLanguage,
      enableDtw: s.enableDTW,
      enableGpu: s.enableGpu,
      enableDiarize: s.enableDiarize,
      maxSpeakers: s.maxSpeakers,
      density: s.textDensity,
      maxLines: s.maxLinesPerSubtitle,
      fastMode: s.fastMode,
      textCase: s.textCase,
      removePunctuation: s.removePunctuation,
      censoredWords: s.enableCensor ? s.censoredWords : [],
    };

    const transcript: any = await invoke('transcribe_audio', { options });
    completeAllProgressSteps();

    const forcedStandaloneSettings = { ...s, isStandaloneMode: true };
    const filename = await processTranscriptionResults(
      transcript,
      forcedStandaloneSettings,
      item.filePath,
      'standalone',
    );

    let srtPath: string | undefined;
    try {
      const segments = transcript?.segments ?? [];
      const srt = generateSrt(segments.map((seg: any, idx: number) => ({
        id: idx,
        start: seg.start,
        end: seg.end,
        text: (seg.text ?? '').trim(),
        words: seg.words ?? [],
        speaker_id: seg.speaker_id || undefined,
      })));
      if (srt && srt.trim().length > 0) {
        srtPath = deriveSrtPath(item.filePath);
        await writeTextFile(srtPath, srt);
      }
    } catch (err) {
      console.error('Auto-export SRT failed:', err);
    }

    await checkDownloadedModels();
    return { filename, srtPath };
  }, [clearProgressSteps, completeAllProgressSteps, setupEventListeners, processTranscriptionResults, checkDownloadedModels]);

  const bulkExport = useCallback(async (
    outputDir: string,
    format: 'srt' | 'txt',
    includeSpeakers: boolean,
  ): Promise<{ succeeded: number; failed: number }> => {
    const doneItems = itemsRef.current.filter((it) => it.status === 'done' && it.transcriptFilename);
    let succeeded = 0;
    let failed = 0;

    for (const item of doneItems) {
      try {
        const transcript = await readTranscript(item.transcriptFilename!);
        if (!transcript) throw new Error('Transcript not found');

        const segments = transcript.segments || [];
        const speakers = transcript.speakers || [];
        const baseName = stripExtension(item.fileName);
        const content = format === 'srt'
          ? generateSrt(segments, speakers, includeSpeakers)
          : generateTranscriptTxt(segments, speakers, includeSpeakers);

        const outPath = await join(outputDir, `${baseName}.${format}`);
        await writeTextFile(outPath, content);
        succeeded++;
      } catch (err) {
        console.error('Bulk export failed for:', item.fileName, err);
        failed++;
      }
    }

    return { succeeded, failed };
  }, []);

  const runWorker = useCallback(async () => {
    if (workerBusyRef.current) return;
    workerBusyRef.current = true;
    setIsRunning(true);

    try {
      while (true) {
        const next = itemsRef.current.find((it) => it.status === 'pending');
        if (!next) break;

        setCurrentItemId(next.id);
        updateItem(next.id, { status: 'processing', progress: 0, error: undefined });

        try {
          const { filename, srtPath } = await processOne(next);
          updateItem(next.id, {
            status: 'done',
            progress: 100,
            transcriptFilename: filename,
            srtPath,
          });
          setSelectedItemId((prev) => prev ?? next.id);
        } catch (err) {
          console.error('Queue item failed:', next.fileName, err);
          const message = err instanceof Error ? err.message : String(err);
          updateItem(next.id, { status: 'error', error: message });
          toast.error(`Failed: ${next.fileName}`, { description: message });
        }
      }
    } finally {
      setCurrentItemId(null);
      setIsRunning(false);
      workerBusyRef.current = false;
    }
  }, [processOne, updateItem]);

  const addFiles = useCallback((paths: string[]) => {
    if (paths.length === 0) return;
    const newItems: QueueItem[] = paths.map((p) => ({
      id: crypto.randomUUID(),
      filePath: p,
      fileName: basename(p),
      status: 'pending',
      progress: 0,
      addedAt: Date.now(),
    }));
    setItems((prev) => [...prev, ...newItems]);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (!target) return prev;
      if (target.status === 'processing') return prev;
      return prev.filter((it) => it.id !== id);
    });
    setSelectedItemId((prev) => (prev === id ? null : prev));
  }, []);

  const retryItem = useCallback((id: string) => {
    setItems((prev) => prev.map((it) =>
      it.id === id && (it.status === 'error' || it.status === 'cancelled')
        ? { ...it, status: 'pending', progress: 0, error: undefined }
        : it,
    ));
    queueMicrotask(() => { void runWorker(); });
  }, [runWorker]);

  const clearCompleted = useCallback(() => {
    setItems((prev) => prev.filter((it) => it.status !== 'done' && it.status !== 'error'));
  }, []);

  const selectItem = useCallback((id: string | null) => {
    setSelectedItemId(id);
    if (!id) return;
    const target = itemsRef.current.find((it) => it.id === id);
    if (!target || target.status !== 'done') return;
    loadSubtitles(true, target.filePath, 'standalone').catch((err) => {
      console.error('Failed to load subtitles for queue item:', err);
    });
  }, [loadSubtitles]);

  const value: QueueContextValue = {
    items,
    addFiles,
    removeItem,
    retryItem,
    clearCompleted,
    selectedItemId,
    selectItem,
    isRunning,
    currentItemId,
    startQueue: () => { void runWorker(); },
    pendingCount: items.filter((it) => it.status === 'pending').length,
    bulkExport,
  };

  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
}

export function useQueue(): QueueContextValue {
  const ctx = useContext(QueueContext);
  if (!ctx) {
    throw new Error('useQueue must be used within a QueueProvider');
  }
  return ctx;
}
