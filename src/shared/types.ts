export interface ResumeMeta {
  id: string
  company: string
  role: string
  createdAt: string
  updatedAt: string
}
export type VersionKind = 'download' | 'restore' | 'manual' | 'replaced'
export interface Version {
  file: string
  at: number
  kind: VersionKind
}
export interface TexIssue {
  severity: 'error' | 'warning'
  line: number | null
  message: string
  raw: string
}
export interface CompileResult {
  status: 'ok' | 'failed' | 'cancelled' | 'no-latex'
  pdf: Uint8Array | null
  pages: number
  issues: TexIssue[]
  ms: number
}
export interface FitSuggestion {
  id: string
  title: string
  detail: string
  tex: string
}
export interface FitResult {
  suggestions: FitSuggestion[]
  /** Set only when no allowed setting fits: the PDF at the tightest settings. */
  tightestPdf: Uint8Array | null
  cancelled: boolean
}
export interface OpenedResume {
  meta: ResumeMeta
  tex: string
}
export interface Api {
  latexReady(): Promise<boolean>
  list(): Promise<ResumeMeta[]>
  create(company: string, role: string): Promise<ResumeMeta>
  open(id: string): Promise<OpenedResume>
  save(id: string, tex: string): Promise<void>
  rename(id: string, company: string, role: string): Promise<ResumeMeta>
  duplicate(id: string): Promise<ResumeMeta>
  trash(id: string): Promise<boolean>
  setAsBase(tex: string): Promise<boolean>
  baseTex(): Promise<string>
  versions(id: string): Promise<Version[]>
  readVersion(id: string, file: string): Promise<string>
  saveVersion(id: string, tex: string, kind: VersionKind): Promise<void>
  compile(key: string, tex: string): Promise<CompileResult>
  locate(key: string, page: number, x: number, y: number): Promise<number | null>
  fit(tex: string): Promise<FitResult>
  cancelFit(): Promise<void>
  download(id: string, tex: string): Promise<{ path: string | null; pages: number; error?: string }>
  exportTex(id: string, tex: string): Promise<string | null>
  reveal(path: string): Promise<void>
  onFlush(cb: () => Promise<void>): void
}
