import { contextBridge, ipcRenderer } from 'electron'
import type { Api } from '../shared/types'

const names = [
  'latexReady', 'list', 'create', 'open', 'save', 'rename', 'duplicate', 'trash', 'setAsBase', 'baseTex', 'versions',
  'readVersion', 'saveVersion', 'compile', 'locate', 'fit', 'cancelFit', 'download', 'exportTex', 'reveal',
  'match', 'readJobFile', 'cancelMatch', 'readMatch', 'saveMatch'
] as const satisfies readonly Exclude<keyof Api, 'onFlush'>[]

const api: Record<string, unknown> = Object.fromEntries(
  names.map((n) => [n, (...args: unknown[]) => ipcRenderer.invoke(n, ...args)])
)
api.onFlush = (cb: () => Promise<void>) => {
  ipcRenderer.removeAllListeners('flush')
  ipcRenderer.on('flush', () => void cb().finally(() => ipcRenderer.send('flushed')))
}
contextBridge.exposeInMainWorld('api', api)
