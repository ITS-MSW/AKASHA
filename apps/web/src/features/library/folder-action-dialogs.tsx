import { useEffect, useState } from "react"
import {
  Button,
  FieldError,
  Input,
  Label,
  TextField,
  Typography,
} from "@heroui/react"
import type { LibraryFolder } from "@akasha/contracts"
import { DialogForm, useDialogAction } from "./library-dialog-controls"

type FolderNameDialogProps = {
  onOpenChange: (open: boolean) => void
  onSave: (name: string) => Promise<void>
} & (
  | { folder: LibraryFolder | null }
  | { open: boolean; parentName: string; triggerLabel?: string }
)

export function FolderNameDialog(props: FolderNameDialogProps) {
  const { onSave, onOpenChange } = props
  const folder = "folder" in props ? props.folder : undefined
  const open = "open" in props ? props.open : props.folder !== null
  const [name, setName] = useState("")
  const { error, setError, isPending, run } = useDialogAction(onOpenChange)

  useEffect(() => {
    if (!open || folder) {
      setName(folder?.name ?? "")
      setError(undefined)
    }
  }, [open, folder, setError])

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (folder === null || !name.trim()) {
      setError("Enter a folder name.")
      return
    }
    await run(() => onSave(name))
  }

  const field = (
    <TextField fullWidth isInvalid={Boolean(error)}>
      <Label>Folder name</Label>
      <Input
        autoFocus
        maxLength={120}
        value={name}
        placeholder={folder === undefined ? "Campaign references" : undefined}
        onChange={(event) => setName(event.target.value)}
      />
      <FieldError>{error}</FieldError>
    </TextField>
  )
  const actionLabel =
    "folder" in props
      ? isPending
        ? "Renaming…"
        : "Rename"
      : isPending
        ? "Creating…"
        : "Create folder"

  return (
    <>
      {"triggerLabel" in props && props.triggerLabel ? (
        <Button onPress={() => onOpenChange(true)}>{props.triggerLabel}</Button>
      ) : null}
      <DialogForm
        open={open}
        onOpenChange={onOpenChange}
        heading={"folder" in props ? "Rename folder" : "Create a folder"}
        actionLabel={actionLabel}
        isPending={isPending}
        onSubmit={submit}
      >
        {"parentName" in props ? (
          <div className="grid gap-4">
            <Typography color="muted" type="body-sm">
              Add a folder inside {props.parentName}.
            </Typography>
            {field}
          </div>
        ) : (
          field
        )}
      </DialogForm>
    </>
  )
}
