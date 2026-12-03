import { Typography } from "@heroui/react"

export function AkashaMark({ size }: { size: number }) {
  return (
    <img
      alt=""
      className="shrink-0"
      height={size}
      src="/brand/fold-64.png"
      width={size}
    />
  )
}

export function AkashaBrand({ className }: { className?: string }) {
  return (
    <div
      className={`flex items-center gap-3 font-heading ${className ?? "text-accent"}`}
    >
      <AkashaMark size={28} />
      <Typography className="text-inherit" type="h4">
        AKASHA
      </Typography>
    </div>
  )
}
