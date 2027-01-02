import { useToast } from '../design/Toast'

/**
 * Runs a write and says so when it could not be saved.
 *
 * Writes land on this device first and almost always succeed, but "almost always" is not always:
 * a device out of room, or private browsing with no store to write to, fails. Without this the
 * screen shows the change, nothing is kept, and nobody is told. Use it for anything that makes or
 * destroys data. A setting that simply does not move needs no message.
 */
export function useWrite(): (run: () => Promise<unknown>) => void {
  const { toast } = useToast()
  return (run) => {
    void run().catch((error: unknown) => {
      console.error('write failed:', error)
      toast({ message: 'Not saved. Try that again.' })
    })
  }
}
