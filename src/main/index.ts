import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol } from 'electron'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, normalize, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { registerIpc } from './ipc'
import { Compiler } from './latex/compile'
import { Matcher } from './match'
import { JobReader } from './readJob'
import { Storage } from './storage'

const here = dirname(fileURLToPath(import.meta.url))
const ui = join(here, '../renderer')
let win: BrowserWindow | null = null
let quitting = false

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

function createWindow(): void {
  win = new BrowserWindow({
    width: 1480, height: 940, minWidth: 980, minHeight: 600,
    titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 19 },
    show: false,
    webPreferences: { preload: join(here, '../preload/index.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  const w = win
  w.once('ready-to-show', () => w.show())
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', (e) => e.preventDefault())

  // Let the editor write any unsaved typing before the window goes away.
  let flushed = false
  w.on('close', (e) => {
    if (flushed || w.webContents.isCrashed()) return
    e.preventDefault()
    const finish = () => {
      if (flushed) return
      flushed = true
      clearTimeout(timer)
      ipcMain.removeListener('flushed', finish)
      w.close()
      if (quitting) app.quit()
    }
    const timer = setTimeout(finish, 3000)
    ipcMain.once('flushed', finish)
    w.webContents.send('flush')
  })
  w.on('closed', () => { win = null })
  void w.loadURL(process.env.ELECTRON_RENDERER_URL ?? 'app://resumy/index.html')
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { win?.show(); win?.focus() })
  app.on('before-quit', () => { quitting = true })
  app.on('window-all-closed', () => app.quit())

  void app.whenReady().then(async () => {
    protocol.handle('app', (req) => {
      const path = normalize(join(ui, decodeURIComponent(new URL(req.url).pathname)))
      if (!path.startsWith(ui + sep)) return new Response('Not found', { status: 404 })
      return net.fetch(pathToFileURL(path).toString()).then((r) => {
        const headers = new Headers(r.headers)
        // CodeMirror adds its styles at run time, hence 'unsafe-inline' for styles only.
        headers.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'")
        return new Response(r.body, { status: r.status, headers })
      })
    })
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' }, { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
      { role: 'windowMenu' }
    ]))
    const starter = join(app.isPackaged ? process.resourcesPath : join(here, '../../resources'), 'base.tex')
    const storage = new Storage(process.env.RESUMY_HOME || join(homedir(), 'ResuMy'), readFileSync(starter, 'utf8'))
    await storage.init()
    const work = mkdtempSync(join(tmpdir(), 'resumy-'))
    const matcher = new Matcher(join(work, 'claude'))
    const reader = new JobReader(join(work, 'job'))
    app.on('will-quit', () => { matcher.cancel(); reader.cancel(); rmSync(work, { recursive: true, force: true }) })
    registerIpc(storage, new Compiler(work), matcher, reader, () => win)
    createWindow()
  }).catch((e: unknown) => {
    dialog.showErrorBox('ResuMy could not start', String(e))
    app.quit()
  })
}
