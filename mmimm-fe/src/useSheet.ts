import { type PointerEvent, type RefObject, type TouchEvent, useRef } from 'react'

export function useSheet(ref: RefObject<HTMLDialogElement | null>, onClose: () => void) {
  const dragY = useRef<number | null>(null)
  const touchY = useRef<number | null>(null)
  const downOnBackdrop = useRef(false)

  const dismiss = () => {
    const d = ref.current
    if (!d || d.classList.contains('closing')) return
    d.classList.add('closing')
    d.style.transition = d.style.translate = ''
    setTimeout(onClose, 250)
  }

  const bind = {
    onPointerDown: (e: PointerEvent<HTMLDialogElement>) => {
      const d = e.currentTarget
      downOnBackdrop.current = e.target === d
      if (!downOnBackdrop.current && e.clientY - d.getBoundingClientRect().top < 56) dragY.current = e.clientY
    },
    onPointerMove: (e: PointerEvent<HTMLDialogElement>) => {
      if (dragY.current === null) return
      const d = e.currentTarget
      const dy = Math.max(0, e.clientY - dragY.current)
      if (dy > 4 && !d.hasPointerCapture(e.pointerId)) d.setPointerCapture(e.pointerId)
      d.style.transition = 'none'
      d.style.translate = `0 ${dy}px`
    },
    onPointerUp: (e: PointerEvent<HTMLDialogElement>) => {
      if (dragY.current === null) return
      const dy = e.clientY - dragY.current
      dragY.current = null
      if (dy > 80) return dismiss()
      e.currentTarget.style.transition = e.currentTarget.style.translate = ''
    },
    onTouchStart: (e: TouchEvent<HTMLDialogElement>) => {
      const target = e.target as HTMLElement
      touchY.current = e.touches.length === 1 && e.currentTarget.scrollTop === 0 && !target.closest('.sheet-head, .detail-head, input, textarea, select') ? e.touches[0].clientY : null
    },
    onTouchMove: (e: TouchEvent<HTMLDialogElement>) => {
      if (touchY.current === null) return
      const d = e.currentTarget
      const dy = e.touches[0].clientY - touchY.current
      if (dy <= 0 || d.scrollTop > 0) {
        if (dy <= 0) touchY.current = null
        return
      }
      d.style.transition = 'none'
      d.style.translate = `0 ${dy}px`
    },
    onTouchEnd: (e: TouchEvent<HTMLDialogElement>) => {
      if (touchY.current === null) return
      const dy = e.changedTouches[0].clientY - touchY.current
      touchY.current = null
      if (dy > 80) return dismiss()
      e.currentTarget.style.transition = e.currentTarget.style.translate = ''
    },
    onClick: (e: React.MouseEvent<HTMLDialogElement>) => {
      if (e.target === e.currentTarget && downOnBackdrop.current) dismiss()
    },
    onCancel: (e: React.SyntheticEvent) => {
      e.preventDefault()
      dismiss()
    },
  }
  return { dismiss, bind: { ...bind, onPointerCancel: bind.onPointerUp, onTouchCancel: bind.onTouchEnd } }
}
