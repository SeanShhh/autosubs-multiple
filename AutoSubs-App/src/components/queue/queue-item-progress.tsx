import { useProgress } from "@/contexts/ProgressContext"
import { Progress } from "@/components/ui/progress"

export function QueueItemProgress(): JSX.Element | null {
  const { processingSteps } = useProgress()

  const active =
    processingSteps.find((s) => s.isActive && !s.isCompleted) ??
    [...processingSteps].reverse().find((s) => s.progress > 0) ??
    null

  if (!active) return null

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{active.title}</span>
        <span>{Math.round(active.progress)}%</span>
      </div>
      <Progress value={active.progress} className="h-1.5" />
    </div>
  )
}
