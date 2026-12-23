export interface ResumeMeta {
  id: string
  company: string
  role: string
  createdAt: string
  updatedAt: string
}
export type VersionKind = 'download' | 'restore' | 'manual' | 'replaced' | 'match'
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
export interface SkillMatch {
  name: string
  must: boolean
  /**
   * have: in the skills section. supported: named elsewhere in the resume. unknown: not in the resume.
   * described: the job describes it without naming it, and the resume shows it.
   */
  group: 'have' | 'supported' | 'described' | 'unknown'
  /** Only for skills the job describes without naming: the words in the job description that ask for it. */
  jobQuote?: string
  /** A quote that really is in the resume, or empty. */
  evidence: string
  /** Label of the skills line it belongs on. */
  line: string
  /** Name for a new heading when none of the existing ones fits, or empty. */
  heading?: string
}
export interface BulletMatch {
  before: string
  after: string
  reason: string
}
export interface MatchData {
  skills: SkillMatch[]
  bullets: BulletMatch[]
}
export interface JobFile {
  text: string
  /** Recognised from a picture, so it may contain small mistakes. */
  scanned: boolean
}
export interface SavedMatch {
  jd: string
  /** The job description the results are for. */
  resultFor: string
  result: MatchData | null
  skipped: string[]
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
  /** Null when cancelled. */
  match(jd: string, tex: string): Promise<MatchData | null>
  /** Null when cancelled. */
  readJobFile(name: string, bytes: Uint8Array): Promise<JobFile | null>
  /** Stops reading a file or matching. */
  cancelMatch(): Promise<void>
  readMatch(id: string): Promise<SavedMatch | null>
  saveMatch(id: string, saved: SavedMatch): Promise<void>
  onFlush(cb: () => Promise<void>): void
}
