import { CheckCircle2, CircleDashed, Loader2, RotateCcw, Trash2, XCircle } from "lucide-react"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { QueueItem } from "@/contexts/QueueContext"
import { QueueItemProgress } from "@/components/queue/queue-item-progress"

interface QueueItemRowProps {
  item: QueueItem
  isCurrent: boolean
  isSelected: boolean
  currentProgress?: number
  onSelect: () => void
  onRemove: () => void
  onRetry: () => void
}

function StatusBadge({ status }: { status: QueueItem["status"] }) {
  switch (status) {
    case "pending":
      return (
        <Badge variant="outline" className="gap-1">
          <CircleDashed className="h-3 w-3" /> Pending
        </Badge>
      )
    case "processing":
      return (
        <Badge className="gap-1">
          <Loader2 className="h-3 w-3 animate-spin" /> Processing
        </Badge>
      )
    case "done":
      return (
        <Badge variant="secondary" className="gap-1 text-green-700 dark:text-green-400">
          <CheckCircle2 className="h-3 w-3" /> Done
        </Badge>
      )
    case "error":
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircle className="h-3 w-3" /> Error
        </Badge>
      )
    case "cancelled":
      return (
        <Badge variant="outline" className="gap-1">
          Cancelled
        </Badge>
      )
  }
}

export function QueueItemRow({
  item,
  isCurrent,
  isSelected,
  currentProgress,
  onSelect,
  onRemove,
  onRetry,
}: QueueItemRowProps) {
  const progress = isCurrent ? (currentProgress ?? item.progress) : item.progress
  const canRemove = item.status !== "processing"
  const canRetry = item.status === "error" || item.status === "cancelled"

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onSelect()
        }
      }}
      className={cn(
        "flex flex-col gap-2 rounded-md border px-3 py-2 transition-colors cursor-pointer",
        "hover:bg-accent/40",
        isSelected && "border-primary bg-accent/60",
        isCurrent && "border-primary/50",
      )}
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate" title={item.filePath}>
            {item.fileName}
          </div>
          {item.error ? (
            <div className="text-xs text-destructive truncate" title={item.error}>
              {item.error}
            </div>
          ) : item.srtPath ? (
            <div className="text-xs text-muted-foreground truncate" title={item.srtPath}>
              {item.srtPath}
            </div>
          ) : null}
        </div>
        <StatusBadge status={item.status} />
        <div className="flex items-center gap-1">
          {canRetry && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    onRetry()
                  }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Retry</TooltipContent>
            </Tooltip>
          )}
          {canRemove && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={(e) => {
                    e.stopPropagation()
                    onRemove()
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Remove</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {item.status === "processing" && isCurrent ? (
        <QueueItemProgress />
      ) : (item.status === "done" && progress > 0) ? (
        <Progress value={progress} className="h-1.5" />
      ) : null}
    </div>
  )
}
