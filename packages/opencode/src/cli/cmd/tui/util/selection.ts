import { Clipboard } from "./clipboard"

type Toast = {
  show: (input: { message: string; variant: "info" | "success" | "warning" | "error" }) => void
  error: (err: unknown) => void
}

type Renderer = {
  getSelection: () => { getSelectedText: () => string } | null
  clearSelection: () => void
}

export namespace Selection {
  export function copy(renderer: Renderer, toast: Toast): boolean {
    const text = renderer.getSelection()?.getSelectedText()
    if (!text) return false

    Clipboard.copy(text)
      .then(() => toast.show({ message: "Copied to clipboard", variant: "info" }))
      .catch((error) => {
        if (error instanceof Clipboard.VSCodeRemoteClipboardError) {
          toast.show({
            message: `Clipboard unavailable in VS Code Remote. Content saved to temp file.`,
            variant: "warning"
          })
        } else {
          toast.error(error)
        }
      })

    renderer.clearSelection()
    return true
  }
}
