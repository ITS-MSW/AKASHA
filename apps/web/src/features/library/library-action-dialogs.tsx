import { useEffect, useState } from "react"
import {
  AlertDialog,
  Button,
  Label,
  ListBox,
  Select,
  Typography,
} from "@heroui/react"
import type { LibraryFolder } from "@akasha/contracts"
import {
  ActionError,
  DialogForm,
  useDialogAction,
} from "./library-dialog-controls"

type DialogTarget =
  | { folder: LibraryFolder | null; itemCount?: never }
  | { itemCount: number; folder?: never }

function describeTarget({ folder, itemCount }: DialogTarget) {
  if (itemCount === undefined) {
    return {
      open: folder !== null,
      title: folder?.name ?? "folder",
      noun: "folder",
    }
  }
  const noun = itemCount === 1 ? "asset" : "assets"
  return { open: itemCount > 0, title: `${itemCount} ${noun}`, noun }
}

type MoveDialogProps = DialogTarget & {
  destinations: LibraryFolder[]
  onMove: (folderId: string) => Promise<void>
  onOpenChange: (open: boolean) => void
}

export function MoveLibraryDialog(props: MoveDialogProps) {
  const { destinations, folder, onMove, onOpenChange } = props
  const { open, title, noun } = describeTarget(props)
  const [destinationId, setDestinationId] = useState<string | null>(null)
  const { error, setError, isPending, run } = useDialogAction(onOpenChange)

  useEffect(() => {
    if (!open || folder) {
      setDestinationId(null)
      setError(undefined)
    }
  }, [folder, open, setError])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (folder === null || !destinationId) {
      setError("Choose a destination folder.")
      return
    }
    await run(() => onMove(destinationId))
  }

  return (
    <DialogForm
      open={open}
      onOpenChange={onOpenChange}
      heading={`Move ${title}`}
      actionLabel={isPending ? "Moving…" : `Move ${noun}`}
      isPending={isPending}
      onSubmit={submit}
    >
      <div className="grid gap-4">
        <Select
          fullWidth
          placeholder="Choose a folder"
          selectedKey={destinationId}
          onSelectionChange={(key) => setDestinationId(String(key))}
        >
          <Label>Destination</Label>
          <Select.Trigger>
            <Select.Value />
            <Select.Indicator />
          </Select.Trigger>
          <Select.Popover>
            <ListBox>
              {destinations.map((destination) => (
                <ListBox.Item
                  id={destination.id}
                  key={destination.id}
                  textValue={destination.name}
                >
                  {destination.name}
                  <ListBox.ItemIndicator />
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
        <ActionError error={error} />
      </div>
    </DialogForm>
  )
}

type RemoveDialogProps = (
  | {
      folder: LibraryFolder | null
      nestedFolderCount: number
      assetCount: number
      itemCount?: never
    }
  | { folder?: never; itemCount: number }
) & {
  onOpenChange: (open: boolean) => void
  onRemove: () => Promise<void>
}

export function RemoveLibraryDialog(props: RemoveDialogProps) {
  const { folder, onRemove, onOpenChange } = props
  const { open, title, noun } = describeTarget(props)
  const { error, setError, isPending, run } = useDialogAction(onOpenChange)

  useEffect(() => {
    if (!open || folder) setError(undefined)
  }, [open, folder, setError])

  function remove() {
    if (folder !== null) return run(onRemove)
  }

  const description =
    props.itemCount === undefined
      ? `This moves the folder, ${props.nestedFolderCount} nested folders, and ${props.assetCount} assets to trash.`
      : props.itemCount === 1
        ? "The asset will be moved to trash."
        : "The assets will be moved to trash."

  return (
    <AlertDialog.Backdrop isOpen={open} onOpenChange={onOpenChange}>
      <AlertDialog.Container size="sm">
        <AlertDialog.Dialog>
          <AlertDialog.CloseTrigger />
          <AlertDialog.Header>
            <AlertDialog.Icon status="danger" />
            <AlertDialog.Heading>Delete {title}?</AlertDialog.Heading>
          </AlertDialog.Header>
          <AlertDialog.Body>
            <Typography color="muted">{description}</Typography>
            <ActionError error={error} />
          </AlertDialog.Body>
          <AlertDialog.Footer>
            <div className="flex justify-end gap-3">
              <Button slot="close" variant="tertiary">
                Cancel
              </Button>
              <Button isPending={isPending} variant="danger" onPress={remove}>
                {isPending ? "Deleting…" : `Delete ${noun}`}
              </Button>
            </div>
          </AlertDialog.Footer>
        </AlertDialog.Dialog>
      </AlertDialog.Container>
    </AlertDialog.Backdrop>
  )
}
