import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OpenedResume, ResumeMeta, SavedMatch, Version, VersionKind } from '../shared/types'

const KINDS: VersionKind[] = ['download', 'restore', 'manual', 'replaced', 'match']

/** Resumes are plain folders on disk: main.tex, meta.json and versions/. */
export class Storage {
  constructor(private root: string, private starter: string) {}

  async init(): Promise<void> {
    await mkdir(join(this.root, 'resumes'), { recursive: true })
    await mkdir(join(this.root, 'base'), { recursive: true })
    if (!existsSync(join(this.root, 'base/main.tex'))) await atomicWrite(join(this.root, 'base/main.tex'), this.starter)
  }

  dir(id: string): string {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(id)) throw new Error('Unknown resume')
    return id === 'base' ? join(this.root, 'base') : join(this.root, 'resumes', id)
  }

  async list(): Promise<ResumeMeta[]> {
    const names = await readdir(join(this.root, 'resumes'))
    const all = await Promise.all(names.map((n) => this.meta(n).catch(() => null)))
    return all.filter((m) => m !== null).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async meta(id: string): Promise<ResumeMeta> {
    const dir = this.dir(id)
    if (id === 'base') return { id, company: 'Base resume', role: '', createdAt: '', updatedAt: '' }
    const m = JSON.parse(await readFile(join(dir, 'meta.json'), 'utf8')) as Partial<ResumeMeta>
    const createdAt = String(m.createdAt ?? '')
    return { id, company: String(m.company ?? ''), role: String(m.role ?? ''), createdAt, updatedAt: String(m.updatedAt ?? createdAt) }
  }

  async open(id: string): Promise<OpenedResume> {
    return { meta: await this.meta(id), tex: await readFile(join(this.dir(id), 'main.tex'), 'utf8') }
  }

  async create(company: string, role: string, tex?: string): Promise<ResumeMeta> {
    const source = tex ?? (await this.open('base')).tex
    const now = new Date().toISOString()
    const slug = `${company} ${role}`.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
    const id = [now.slice(0, 10), slug, randomBytes(3).toString('hex')].filter(Boolean).join('-').replace(/-+/g, '-')
    const meta: ResumeMeta = { id, company: company.trim(), role: role.trim(), createdAt: now, updatedAt: now }
    await mkdir(this.dir(id), { recursive: true })
    await atomicWrite(join(this.dir(id), 'main.tex'), source)
    await this.writeMeta(meta)
    return meta
  }

  async save(id: string, tex: string): Promise<void> {
    const path = join(this.dir(id), 'main.tex')
    // Never recreate a resume that was deleted while a save was pending.
    if (!existsSync(path)) throw new Error('This resume no longer exists')
    if ((await readFile(path, 'utf8')) === tex) return
    await atomicWrite(path, tex)
    if (id !== 'base') await this.writeMeta({ ...(await this.meta(id)), updatedAt: new Date().toISOString() })
  }

  async rename(id: string, company: string, role: string): Promise<ResumeMeta> {
    if (id === 'base') throw new Error('The base resume has no company or role')
    const meta = { ...(await this.meta(id)), company: company.trim(), role: role.trim() }
    await this.writeMeta(meta)
    return meta
  }

  async duplicate(id: string): Promise<ResumeMeta> {
    const { meta, tex } = await this.open(id)
    return this.create(id === 'base' ? '' : `${meta.company} copy`, meta.role, tex)
  }

  async setBase(tex: string): Promise<void> {
    const current = (await this.open('base')).tex
    if (current !== tex) await this.saveVersion('base', current, 'replaced')
    await this.save('base', tex)
  }

  async versions(id: string): Promise<Version[]> {
    const names = await readdir(join(this.dir(id), 'versions')).catch(() => [])
    return names
      .flatMap((file) => {
        const m = /^(\d+)-(\w+)\.tex$/.exec(file)
        return m ? [{ file, at: Number(m[1]), kind: m[2] as VersionKind }] : []
      })
      .sort((a, b) => b.at - a.at)
  }

  async readVersion(id: string, file: string): Promise<string> {
    if (!/^\d+-\w+\.tex$/.test(file)) throw new Error('Unknown version')
    return readFile(join(this.dir(id), 'versions', file), 'utf8')
  }

  async saveVersion(id: string, tex: string, kind: VersionKind): Promise<void> {
    if (!KINDS.includes(kind)) throw new Error('Unknown version type')
    const all = await this.versions(id)
    if (all[0] && (await this.readVersion(id, all[0].file)) === tex) return
    const dir = join(this.dir(id), 'versions')
    await mkdir(dir, { recursive: true })
    const at = Math.max(Date.now(), (all[0]?.at ?? 0) + 1)
    await atomicWrite(join(dir, `${at}-${kind}.tex`), tex)
  }

  async readMatch(id: string): Promise<SavedMatch | null> {
    const text = await readFile(join(this.dir(id), 'match.json'), 'utf8').catch(() => null)
    if (text === null) return null
    try {
      const m = JSON.parse(text) as Partial<SavedMatch>
      const result = m.result && Array.isArray(m.result.skills) && Array.isArray(m.result.bullets) ? m.result : null
      return { jd: String(m.jd ?? ''), resultFor: String(m.resultFor ?? ''), result, skipped: Array.isArray(m.skipped) ? m.skipped.map(String) : [] }
    } catch {
      return null
    }
  }

  async saveMatch(id: string, saved: SavedMatch): Promise<void> {
    // The base isn't for one job, and a deleted resume must not come back.
    if (id === 'base' || !existsSync(join(this.dir(id), 'main.tex'))) return
    await atomicWrite(join(this.dir(id), 'match.json'), JSON.stringify(saved, null, 2) + '\n')
  }

  private writeMeta(meta: ResumeMeta): Promise<void> {
    return atomicWrite(join(this.dir(meta.id), 'meta.json'), JSON.stringify(meta, null, 2) + '\n')
  }
}

async function atomicWrite(path: string, text: string): Promise<void> {
  const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
  await writeFile(tmp, text)
  await rename(tmp, path)
}
