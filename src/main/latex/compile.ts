import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { CompileResult } from '../../shared/types'
import { lint, parseLog } from './parseLog'

const TIMEOUT_MS = 30_000

/** TinyTeX first, then a full MacTeX if the user ever installs one. */
export function findTexBin(): string | null {
  const root = join(homedir(), 'Library/TinyTeX/bin')
  const dirs = existsSync(root) ? readdirSync(root).map((d) => join(root, d)) : []
  return [...dirs, '/Library/TeX/texbin'].find((d) => existsSync(join(d, 'pdflatex'))) ?? null
}

interface Job {
  child: ChildProcess | null
  cancelled: boolean
  done: Promise<unknown>
}

/** Runs pdfLaTeX. Each key has its own folder, and a newer request replaces the one in progress. */
export class Compiler {
  private jobs = new Map<string, Job>()
  constructor(private root: string) {}

  dir(key: string): string {
    return join(this.root, key)
  }

  async compile(key: string, tex: string): Promise<CompileResult> {
    const previous = this.jobs.get(key)
    this.stop(previous)
    const job: Job = { child: null, cancelled: false, done: Promise.resolve() }
    this.jobs.set(key, job)
    const work = (async () => {
      await previous?.done.catch(() => {})
      return this.run(key, tex, job)
    })()
    job.done = work
    try {
      return await work
    } finally {
      if (this.jobs.get(key) === job) this.jobs.delete(key)
    }
  }

  cancel(prefix: string): void {
    for (const [key, job] of this.jobs) if (key.startsWith(prefix)) this.stop(job)
  }

  private stop(job?: Job): void {
    if (!job) return
    job.cancelled = true
    job.child?.kill('SIGKILL')
  }

  private async run(key: string, tex: string, job: Job): Promise<CompileResult> {
    const started = Date.now()
    const result = (status: CompileResult['status'], extra: Partial<CompileResult> = {}): CompileResult => ({
      status, pdf: null, pages: 0, issues: [], ms: Date.now() - started, ...extra
    })
    if (job.cancelled) return result('cancelled')
    const bin = findTexBin()
    if (!bin) return result('no-latex')

    const dir = this.dir(key)
    const pdfPath = join(dir, 'main.pdf')
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'main.tex'), tex)

    let log = ''
    let timedOut = false
    for (let pass = 0; pass < 3; pass++) {
      if (job.cancelled) return result('cancelled')
      await rm(pdfPath, { force: true })
      timedOut = await this.pdflatex(bin, dir, job)
      if (job.cancelled) return result('cancelled')
      log = await readFile(join(dir, 'main.log'), 'latin1').then((s) => Buffer.from(s, 'latin1').toString('utf8')).catch(() => '')
      if (timedOut || !/Rerun to get|rerunfilecheck Warning: File .* has changed/.test(log)) break
    }

    const issues = [...parseLog(log), ...lint(tex)]
    if (timedOut) {
      // An interrupted run can leave broken helper files behind.
      await rm(dir, { recursive: true, force: true })
      issues.unshift({ severity: 'error', line: null, raw: 'timeout', message: 'LaTeX took too long and was stopped. Check your last change.' })
      return result('failed', { issues })
    }
    const pages = Number(/Output written on .*?\((\d+) pages?/s.exec(log)?.[1] ?? 0)
    const pdf = pages > 0 ? await readFile(pdfPath).catch(() => null) : null
    if (!pdf) {
      await rm(join(dir, 'main.aux'), { force: true })
      if (!issues.some((i) => i.severity === 'error')) {
        issues.unshift({ severity: 'error', line: null, raw: 'no pdf', message: 'LaTeX produced no page. Is there any text in the resume?' })
      }
      return result('failed', { issues })
    }
    return result('ok', { pdf: new Uint8Array(pdf), pages, issues })
  }

  private pdflatex(bin: string, dir: string, job: Job): Promise<boolean> {
    return new Promise((resolve) => {
      // No -halt-on-error: like Overleaf, keep going and still produce a PDF.
      const child = spawn(
        join(bin, 'pdflatex'),
        ['-interaction=nonstopmode', '-no-shell-escape', '-file-line-error', '-synctex=1', 'main.tex'],
        { cwd: dir, stdio: 'ignore', env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, max_print_line: '2000' } }
      )
      job.child = child
      let timedOut = false
      const timer = setTimeout(() => {
        timedOut = true
        child.kill('SIGKILL')
      }, TIMEOUT_MS)
      const finish = () => {
        clearTimeout(timer)
        job.child = null
        resolve(timedOut)
      }
      child.once('error', finish)
      child.once('close', finish)
    })
  }

  /** Source line for a point on the page, in PDF points from the top left. */
  locate(key: string, page: number, x: number, y: number): Promise<number | null> {
    const bin = findTexBin()
    if (!bin) return Promise.resolve(null)
    return new Promise((resolve) => {
      execFile(
        join(bin, 'synctex'),
        ['edit', '-o', `${page}:${x.toFixed(2)}:${y.toFixed(2)}:main.pdf`],
        { cwd: this.dir(key), timeout: 5000 },
        (_err, out) => resolve(Number(/^Line:(\d+)/m.exec(out ?? '')?.[1]) || null)
      )
    })
  }
}
