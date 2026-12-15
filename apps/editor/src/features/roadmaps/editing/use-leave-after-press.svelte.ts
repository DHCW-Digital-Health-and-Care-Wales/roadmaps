/** The bubbling focus handlers a field of several controls spreads on its container. */
export interface LeaveHandlers {
  readonly onfocusin: (
    event: FocusEvent & { currentTarget: HTMLElement },
  ) => void
  readonly onfocusout: (
    event: FocusEvent & { currentTarget: HTMLElement },
  ) => void
}

/**
 * Says when the Product Lead has left a field of several controls (STY-080 S5): by a
 * press or a tap outside it, or by Tab. Not for a move between its own controls, nor
 * while the window has lost focus, nor for focus the page takes itself, as the session
 * warning does, which gives it back: the field stays, with what was typed. It waits for
 * a press that took focus away to end, and then a task more, so the press's click lands
 * where it was aimed before `onLeave` closes the field and the page moves up under the
 * pointer. A tap moves focus only once the finger has lifted, its click following, so
 * the task's wait covers it too. Focus back in the field by then cancels the leave, and
 * so does `watching` turning false, as the field closes.
 */
export function useLeaveAfterPress(
  watching: boolean | (() => boolean),
  onLeave: () => void,
): LeaveHandlers {
  const getWatching = typeof watching === "function" ? watching : () => watching
  // The field, once it has had focus.
  let fieldEl: HTMLElement | null = null
  let pressing = false
  // Whether the last press since the field had focus began outside it.
  let pressedOutside = false
  // Whether Tab is moving focus, in the task of its key press.
  let tabbing = false
  // A leave waiting for the press under way to end.
  let leaveAtRelease: (() => void) | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

  $effect(() => {
    if (!getWatching()) return
    const press = (event: PointerEvent) => {
      pressing = true
      pressedOutside = !(
        event.target instanceof Node && fieldEl?.contains(event.target)
      )
    }
    const release = () => {
      pressing = false
      const leave = leaveAtRelease
      leaveAtRelease = null
      leave?.()
    }
    let tabbed: ReturnType<typeof setTimeout> | undefined
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return
      tabbing = true
      clearTimeout(tabbed)
      tabbed = setTimeout(() => {
        tabbing = false
      })
    }
    window.addEventListener("pointerdown", press, true)
    window.addEventListener("pointerup", release, true)
    window.addEventListener("pointercancel", release, true)
    window.addEventListener("keydown", key, true)
    return () => {
      window.removeEventListener("pointerdown", press, true)
      window.removeEventListener("pointerup", release, true)
      window.removeEventListener("pointercancel", release, true)
      window.removeEventListener("keydown", key, true)
      pressing = false
      pressedOutside = false
      tabbing = false
      leaveAtRelease = null
      clearTimeout(tabbed)
      clearTimeout(timer)
    }
  })

  return {
    onfocusin: (event) => {
      fieldEl = event.currentTarget
      // The press that opened the field, or one before focus came back, left nothing.
      if (!pressing) pressedOutside = false
    },
    onfocusout: (event) => {
      const left = event.currentTarget
      const to = event.relatedTarget
      if (to instanceof Node && left.contains(to)) return
      // The window lost focus, not the field, which has it back on return.
      if (!document.hasFocus()) return
      if (!pressedOutside && !tabbing) return
      const leaveSoon = () => {
        clearTimeout(timer)
        timer = setTimeout(() => {
          if (!left.contains(document.activeElement)) onLeave()
        })
      }
      if (pressing) leaveAtRelease = leaveSoon
      else leaveSoon()
    },
  }
}
