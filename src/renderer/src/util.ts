import type { ResumeMeta } from '../../shared/types'

export const errorText = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

export const titleOf = (m: ResumeMeta): string => m.company || m.role || 'Untitled resume'

export const when = (t: string | number): string =>
  new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
