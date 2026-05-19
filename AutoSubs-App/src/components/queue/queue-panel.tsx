import * as React from "react"
import { Plus, Trash2, Globe, Speech, Type, Download } from "lucide-react"
import { open } from "@tauri-apps/plugin-dialog"
import { downloadDir } from "@tauri-apps/api/path"
import { toast } from "sonner"
import { getCurrentWebview } from "@tauri-apps/api/webview"
import { useMediaQuery } from "@/hooks/use-media-query"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover"
import { ModelPicker } from "@/components/settings/model-picker"
import { LanguageSelector } from "@/components/settings/language-selector"
import { SpeakerSelector } from "@/components/settings/diarize-selector"
import { TextFormattingPanel } from "@/components/settings/text-formatting-panel"
import { useModels } from "@/contexts/ModelsContext"
import { useSettings } from "@/contexts/SettingsContext"
import { useProgress } from "@/contexts/ProgressContext"
import { useQueue } from "@/contexts/QueueContext"
import { languages, translateLanguages } from "@/lib/languages"
import { useTranslation } from "react-i18next"
import { QueueItemRow } from "@/components/queue/queue-item-row"

const SUPPORTED_MEDIA_EXTENSIONS = [
  "wav", "mp3", "m4a", "flac", "ogg", "aac", "mp4", "mov", "mkv", "webm", "avi", "wmv", "mpeg", "mpg", "m4v", "3gp", "aiff", "opus", "alac",
]

function isSupportedMediaFile(filePath: string): boolean {
  const extension = filePath.split(".").pop()?.toLowerCase()
  return extension ? SUPPORTED_MEDIA_EXTENSIONS.includes(extension) : false
}

export function QueuePanel() {
  const { t } = useTranslation()
  const { settings, updateSetting } = useSettings()
  const { modelsState } = useModels()
  const { processingSteps } = useProgress()
  const {
    items,
    addFiles,
    removeItem,
    retryItem,
    clearCompleted,
    selectedItemId,
    selectItem,
    currentItemId,
    isRunning,
    startQueue,
    pendingCount,
    bulkExport,
  } = useQueue()

  const isSmallScreen = useMediaQuery("(max-width: 640px)")
  const [openModelSelector, setOpenModelSelector] = React.useState(false)
  const [openLanguage, setOpenLanguage] = React.useState(false)
  const [openSpeakerPopover, setOpenSpeakerPopover] = React.useState(false)
  const [openTextFormattingPopover, setOpenTextFormattingPopover] = React.useState(false)
  const [openExportPopover, setOpenExportPopover] = React.useState(false)
  const [bulkExportFormat, setBulkExportFormat] = React.useState<'srt' | 'txt'>('srt')
  const [bulkExportSpeakers, setBulkExportSpeakers] = React.useState(true)
  const [isExporting, setIsExporting] = React.useState(false)

  const currentProgress = React.useMemo(() => {
    if (!currentItemId) return undefined
    const active = processingSteps.find((s) => s.isActive && !s.isCompleted)
    if (active) return active.progress
    const last = processingSteps[processingSteps.length - 1]
    return last?.progress
  }, [processingSteps, currentItemId])

  const handleAddFiles = React.useCallback(async () => {
    const result = await open({
      multiple: true,
      directory: false,
      filters: [{
        name: t("actionBar.fileDialog.mediaFiles"),
        extensions: SUPPORTED_MEDIA_EXTENSIONS,
      }],
      defaultPath: await downloadDir(),
    })
    if (!result) return
    const paths = Array.isArray(result) ? result : [result]
    const supported = paths.filter(isSupportedMediaFile)
    if (supported.length === 0) return
    addFiles(supported)
  }, [addFiles, t])

  React.useEffect(() => {
    let unlisten: (() => void) | undefined
    ;(async () => {
      const webview = await getCurrentWebview()
      unlisten = await webview.onDragDropEvent((event: any) => {
        if (event.payload.type === "drop") {
          const files = event.payload.paths as string[] | undefined
          if (files && files.length > 0) {
            const supported = files.filter(isSupportedMediaFile)
            if (supported.length > 0) addFiles(supported)
          }
        }
      })
    })()
    return () => {
      if (unlisten) unlisten()
    }
  }, [addFiles])

  const summary = React.useMemo(() => {
    const total = items.length
    if (total === 0) return null
    const done = items.filter((i) => i.status === "done").length
    const errored = items.filter((i) => i.status === "error").length
    const pending = items.filter((i) => i.status === "pending").length
    const processing = items.filter((i) => i.status === "processing").length
    const parts: string[] = []
    if (processing) parts.push(`${processing} processing`)
    if (pending) parts.push(`${pending} pending`)
    if (done) parts.push(`${done} done`)
    if (errored) parts.push(`${errored} failed`)
    return `${total} total — ${parts.join(", ")}`
  }, [items])

  const hasCompleted = items.some((i) => i.status === "done" || i.status === "error")
  const doneCount = items.filter((i) => i.status === "done").length

  const handleBulkExport = React.useCallback(async () => {
    const folder = await open({ directory: true, multiple: false, defaultPath: await downloadDir() })
    if (!folder) return
    setIsExporting(true)
    try {
      const { succeeded, failed } = await bulkExport(folder as string, bulkExportFormat, bulkExportSpeakers)
      if (failed === 0) {
        toast.success(`Exported ${succeeded} file${succeeded !== 1 ? "s" : ""}`)
      } else {
        toast.warning(`Exported ${succeeded}, failed ${failed}`)
      }
      setOpenExportPopover(false)
    } finally {
      setIsExporting(false)
    }
  }, [bulkExport, bulkExportFormat, bulkExportSpeakers])

  return (
    <div className="h-full flex flex-col relative pb-4">
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 p-4 pb-3 bg-transparent">
        <div className="flex items-center gap-2 min-w-0">
          <ModelPicker
            modelsState={modelsState}
            selectedModelIndex={settings.model}
            selectedLanguage={settings.language}
            onSelectModel={(idx) => updateSetting("model", idx)}
            downloadingModel={null}
            downloadProgress={0}
            open={openModelSelector}
            onOpenChange={setOpenModelSelector}
            isSmallScreen={isSmallScreen}
          />
        </div>
        <div className="flex items-center gap-1">
          {doneCount > 0 && (
            <Popover open={openExportPopover} onOpenChange={setOpenExportPopover}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="text-xs">
                  <Download className="h-3.5 w-3.5" />
                  Export all
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-64 p-3" align="end" side="bottom">
                <div className="space-y-3">
                  <p className="text-sm font-medium">
                    Export {doneCount} transcript{doneCount !== 1 ? "s" : ""}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className={bulkExportFormat === "srt" ? "border-primary bg-primary/10" : ""}
                      onClick={() => setBulkExportFormat("srt")}
                    >
                      SRT
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className={bulkExportFormat === "txt" ? "border-primary bg-primary/10" : ""}
                      onClick={() => setBulkExportFormat("txt")}
                    >
                      TXT
                    </Button>
                  </div>
                  <div className="flex items-center justify-between px-1">
                    <label className="text-sm">Include speaker labels</label>
                    <Switch checked={bulkExportSpeakers} onCheckedChange={setBulkExportSpeakers} />
                  </div>
                  <Button onClick={handleBulkExport} className="w-full" disabled={isExporting}>
                    <Download className="h-4 w-4 mr-2" />
                    {isExporting ? "Exporting…" : "Choose folder…"}
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          )}
          {hasCompleted && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearCompleted}
              className="text-xs"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear completed
            </Button>
          )}
        </div>
      </div>

      <div
        className="flex-1 min-h-0 overflow-y-auto px-4 pb-6"
        style={{
          maskImage: "linear-gradient(to bottom, black 90%, transparent 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, black 90%, transparent 100%)",
        }}
      >
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full space-y-2 pb-12 text-center">
            <img src="/autosubs-logo.png" alt="AutoSubs" className="w-16 h-16" />
            <h2 className="text-lg font-semibold">Transcription queue</h2>
            <p className="max-w-72 pb-2 text-sm text-muted-foreground">
              Add one or more audio or video files. They'll be transcribed sequentially and SRT files saved alongside each source.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {summary && (
              <div className="text-xs text-muted-foreground px-1 pb-1">{summary}</div>
            )}
            {items.map((item) => (
              <QueueItemRow
                key={item.id}
                item={item}
                isCurrent={item.id === currentItemId}
                isSelected={item.id === selectedItemId}
                currentProgress={item.id === currentItemId ? currentProgress : undefined}
                onSelect={() => selectItem(item.id)}
                onRemove={() => removeItem(item.id)}
                onRetry={() => retryItem(item.id)}
              />
            ))}
          </div>
        )}
      </div>

      <div className="flex-shrink-0">
        <Card className="p-3 sticky bottom-4 mx-4 z-50 shadow-lg bg-card">
          <div className="grid w-full gap-3">
            <div className="flex items-center gap-1.5">
              <Popover open={openLanguage} onOpenChange={setOpenLanguage}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="default"
                    role="combobox"
                    aria-expanded={openLanguage}
                    className="dark:bg-background dark:hover:bg-accent rounded-full"
                  >
                    <Globe className="h-4 w-4" />
                    <span className="text-xs truncate">
                      {settings.translate
                        ? `${settings.language === "auto" ? t("actionBar.common.auto") : languages.find((l) => l.value === settings.language)?.label} ${t("actionBar.language.arrow")} ${translateLanguages.find((l) => l.value === settings.targetLanguage)?.label}`
                        : settings.language === "auto" ? t("actionBar.common.auto") : languages.find((l) => l.value === settings.language)?.label}
                    </span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="p-0 w-72" align="start" side="top">
                  <LanguageSelector />
                </PopoverContent>
              </Popover>

              <Popover open={openSpeakerPopover} onOpenChange={setOpenSpeakerPopover}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="default"
                    role="combobox"
                    aria-expanded={openSpeakerPopover}
                    className="dark:bg-background dark:hover:bg-accent rounded-full"
                  >
                    <Speech className="h-4 w-4" />
                    <span className="text-xs">
                      {settings.enableDiarize
                        ? settings.maxSpeakers === null ? t("actionBar.common.auto") : settings.maxSpeakers
                        : t("actionBar.common.off")}
                    </span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-72 p-0" side="top">
                  <SpeakerSelector />
                </PopoverContent>
              </Popover>

              <Popover open={openTextFormattingPopover} onOpenChange={setOpenTextFormattingPopover}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="default"
                    role="combobox"
                    aria-expanded={openTextFormattingPopover}
                    className="dark:bg-background dark:hover:bg-accent rounded-full"
                  >
                    <Type className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0" align="center" onOpenAutoFocus={(e) => e.preventDefault()}>
                  <TextFormattingPanel />
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex gap-2 mt-1">
              <Button
                onClick={handleAddFiles}
                size="default"
                variant="outline"
                className="flex-1"
              >
                <Plus className="h-4 w-4" />
                {isRunning ? "Add more" : "Add files"}
              </Button>
              <Button
                onClick={startQueue}
                size="default"
                variant="default"
                className="flex-1"
                disabled={isRunning || pendingCount === 0}
              >
                {isRunning ? "Processing…" : pendingCount > 0 ? `Start (${pendingCount})` : "Start"}
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  )
}
