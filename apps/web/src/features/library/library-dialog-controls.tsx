import { useState } from "react"
import type { FormEventHandler, ReactNode } from "react"
import { Button, Modal, Typography } from "@heroui/react"

type DialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  heading: string
  actionLabel: string
  isPending: boolean
  children: ReactNode
}

export function useDialogAction(onOpenChange: (open: boolean) => void) {
  const [error, setError] = useState<string>()
  const [isPending, setIsPending] = useState(false)

  async function run(action: () => Promise<void>) {
    setError(undefined)
    setIsPending(true)
    try {
      await action()
      onOpenChange(false)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to complete the action. Try again."
      )
    } finally {
      setIsPending(false)
    }
  }

  return { error, setError, isPending, run }
}

export function DialogForm({
  open,
  onOpenChange,
  heading,
  children,
  actionLabel,
  isPending,
  onSubmit,
}: DialogProps & { onSubmit: FormEventHandler<HTMLFormElement> }) {
  return (
    <Modal.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <Modal.Container size="sm">
        <Modal.Dialog>
          <Modal.CloseTrigger />
          <form className="grid gap-4" onSubmit={onSubmit}>
            <Modal.Header>
              <Modal.Heading>{heading}</Modal.Heading>
            </Modal.Header>
            <Modal.Body>{children}</Modal.Body>
            <Modal.Footer>
              <div className="flex justify-end gap-3">
                <Button slot="close" type="button" variant="tertiary">
                  Cancel
                </Button>
                <Button isPending={isPending} type="submit">
                  {actionLabel}
                </Button>
              </div>
            </Modal.Footer>
          </form>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  )
}

export function ActionError({ error }: { error?: string }) {
  return error ? (
    <Typography color="muted" role="alert" type="body-sm">
      {error}
    </Typography>
  ) : null
}
