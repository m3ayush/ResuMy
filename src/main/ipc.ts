import { app, type BrowserWindow, dialog, ipcMain, shell } from 'electron'
import { constants } from 'node:fs'
import { copyFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Api } from '../shared/types'
import { fileBase } from '../shared/texSettings'
import { cancelFit, fitToOnePage } from './fit'
import { type Compiler, findTexBin } from './latex/compile'
import type { Matcher } from './match'
import type { JobReader } from './readJob'
import type { Storage } from './storage'

type Handlers = { [K in Exclude<keyof Api, 'onFlush'>]: Api[K] }

export function registerIpc(storage: Storage, compiler: Compiler, matcher: Matcher, reader: JobReader, win: () => BrowserWindow | null): void {
  const ask = async (message: string, detail: string, button: string): Promise<boolean> => {
    const options = { type: 'question' as const, message, detail, buttons: [button, 'Cancel'], defaultId: 0, cancelId: 1 }
    const w = win()
    const { response } = await (w ? dialog.showMessageBox(w, options) : dialog.showMessageBox(options))
    return response === 0
  }
  const downloads = () => process.env.RESUMY_DOWNLOADS || app.getPath('downloads')
  const named = async (id: string, tex: string) => {
    const meta = await storage.meta(id)
    return fileBase(tex, id === 'base' ? '' : meta.company, meta.role)
  }
  /** Saves next to any existing file, never over it. */
  const saveNew = async (name: string, ext: string, write: (path: string) => Promise<void>): Promise<string> => {
    for (let n = 1; ; n++) {
      const path = join(downloads(), `${name}${n > 1 ? `_${n}` : ''}.${ext}`)
      try {
        await write(path)
        return path
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      }
    }
  }
  const saved = new Set<string>()
  const key = (k: string) => {
    if (!/^(preview|main)$/.test(k)) throw new Error('Unknown preview')
    return k
  }

  const handlers: Handlers = {
    latexReady: async () => findTexBin() !== null,
    list: () => storage.list(),
    create: (company, role) => storage.create(company, role),
    open: (id) => storage.open(id),
    save: (id, tex) => storage.save(id, tex),
    rename: (id, company, role) => storage.rename(id, company, role),
    duplicate: (id) => storage.duplicate(id),
    trash: async (id) => {
      if (id === 'base') throw new Error('The base resume can’t be deleted')
      const meta = await storage.meta(id)
      const name = [meta.company, meta.role].filter(Boolean).join(', ') || 'this resume'
      if (!(await ask(`Move “${name}” to the Trash?`, 'Its version history goes with it. You can put it back from the Trash.', 'Move to Trash'))) return false
      await shell.trashItem(storage.dir(id))
      return true
    },
    setAsBase: async (tex) => {
      if (!(await ask('Make this your base resume?', 'Every new resume will start from it. Your current base is kept in the base’s version history.', 'Set as base'))) return false
      await storage.setBase(tex)
      return true
    },
    baseTex: async () => (await storage.open('base')).tex,
    versions: (id) => storage.versions(id),
    readVersion: (id, file) => storage.readVersion(id, file),
    saveVersion: (id, tex, kind) => storage.saveVersion(id, tex, kind),
    compile: (k, tex) => compiler.compile(key(k), tex),
    locate: (k, page, x, y) => compiler.locate(key(k), Number(page), Number(x), Number(y)),
    fit: (tex) => fitToOnePage(compiler, tex),
    cancelFit: async () => cancelFit(compiler),
    download: async (id, tex) => {
      const res = await compiler.compile('download', tex)
      if (res.status === 'no-latex') return { path: null, pages: 0, error: 'LaTeX isn’t installed. Run ./scripts/setup-latex.sh in the project folder, then reopen the app.' }
      if (!res.pdf) return { path: null, pages: 0, error: res.issues[0]?.message ?? 'The PDF could not be made.' }
      const from = join(compiler.dir('download'), 'main.pdf')
      const path = await saveNew(await named(id, tex), 'pdf', (to) => copyFile(from, to, constants.COPYFILE_EXCL))
      saved.add(path)
      await storage.saveVersion(id, tex, 'download')
      return { path, pages: res.pages }
    },
    exportTex: async (id, tex) => {
      const path = await saveNew(await named(id, tex), 'tex', (to) => writeFile(to, tex, { flag: 'wx' }))
      saved.add(path)
      return path
    },
    match: (jd, tex) => matcher.match(jd, tex),
    readJobFile: (name, bytes) => reader.read(name, bytes),
    cancelMatch: async () => { reader.cancel(); matcher.cancel() },
    readMatch: (id) => storage.readMatch(id),
    saveMatch: (id, saved) => storage.saveMatch(id, saved),
    reveal: async (path) => {
      if (saved.has(path)) shell.showItemInFolder(path)
    }
  }
  for (const [name, fn] of Object.entries(handlers)) {
    ipcMain.handle(name, (_e, ...args) => (fn as (...a: unknown[]) => unknown)(...args))
  }
}
