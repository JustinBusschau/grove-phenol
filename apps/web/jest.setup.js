import '@testing-library/jest-dom'
import { TextDecoder, TextEncoder } from 'util'

Object.assign(globalThis, { TextDecoder, TextEncoder })

// Radix UI primitives measure their anchors and popovers. jsdom does not
// implement ResizeObserver, so provide a no-op that satisfies the API.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

Object.assign(globalThis, { ResizeObserver: ResizeObserverStub })

if (typeof window !== 'undefined') {
  window.ResizeObserver = ResizeObserverStub
}
