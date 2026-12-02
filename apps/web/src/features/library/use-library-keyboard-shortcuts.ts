import { useEffect } from "react"

type LibraryView = "all" | "folders"

type LibraryKeyboardShortcutOptions = {
  activeView: LibraryView
  canGoToParent: boolean
  hasItems: boolean
  isSelectionMode: boolean
  onCommandPaletteToggle: () => void
  onExitSelection: () => void
  onGoToParent: () => void
  onMediaFilterCycle: () => void
  onSelectionModeToggle: () => void
  onThemeToggle: () => void
  onUpload: () => void
  onViewToggle: () => void
}

export function useLibraryKeyboardShortcuts(
  options: LibraryKeyboardShortcutOptions
) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event, options)
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [options])
}

function handleKeyDown(
  event: KeyboardEvent,
  options: LibraryKeyboardShortcutOptions
) {
  if (shouldSkipKeyboardEvent(event)) return

  if (isCommandPaletteShortcut(event)) {
    event.preventDefault()
    options.onCommandPaletteToggle()
    return
  }

  if (shouldIgnoreLibraryShortcut(event)) return
  const action = getShortcutAction(event, options)
  if (action) {
    event.preventDefault()
    action()
  }
}

function getShortcutAction(
  event: KeyboardEvent,
  options: LibraryKeyboardShortcutOptions
) {
  switch (event.key.toLowerCase()) {
    case "d":
      return options.onThemeToggle
    case "s":
      return options.onViewToggle
    case "f":
      return options.activeView === "all"
        ? options.onMediaFilterCycle
        : undefined
    case "m":
      return options.activeView === "all" && options.hasItems && !isDialogOpen()
        ? options.onSelectionModeToggle
        : undefined
    case "escape":
      return options.isSelectionMode && !isDialogOpen()
        ? options.onExitSelection
        : undefined
    case "arrowdown":
      return options.canGoToParent && !isInsideDialog(event.target)
        ? options.onGoToParent
        : undefined
    case "u":
      return !isInsideDialog(event.target) ? options.onUpload : undefined
    default:
      return undefined
  }
}

function isCommandPaletteShortcut(event: KeyboardEvent) {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    event.key.toLowerCase() === "k"
  )
}

export function shouldSkipKeyboardEvent(event: KeyboardEvent) {
  return event.defaultPrevented || event.repeat || event.isComposing
}

function shouldIgnoreLibraryShortcut(event: KeyboardEvent) {
  return isEditingTarget(event.target) || hasCommandModifier(event)
}

function hasCommandModifier(event: KeyboardEvent) {
  return event.metaKey || event.ctrlKey || event.altKey
}

export function isEditingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false

  return (
    target.matches("input, textarea, select") ||
    target.isContentEditable ||
    Boolean(target.closest('[contenteditable="true"]'))
  )
}

function isDialogOpen() {
  return Boolean(document.querySelector('[role="dialog"]'))
}

function isInsideDialog(target: EventTarget | null) {
  return (
    target instanceof HTMLElement && Boolean(target.closest('[role="dialog"]'))
  )
}
