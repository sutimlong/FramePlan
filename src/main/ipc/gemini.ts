import { ipcMain } from 'electron'
import { IPC } from '../../shared/ipc-channels'
import type { GeminiChatRequest, GeminiModelId } from '../../shared/gemini-types'
import {
  getGeminiAuthState,
  resetToBuiltinApiKey,
  saveGeminiApiKey,
  setGeminiModel,
} from './geminiAuth'
import { callGeminiChat } from './geminiClient'

export function registerGeminiIpc(): void {
  ipcMain.handle(IPC.geminiGetAuthState, () => getGeminiAuthState())
  ipcMain.handle(IPC.geminiSignOut, () => resetToBuiltinApiKey())
  ipcMain.handle(IPC.geminiSaveApiKey, (_e, apiKey: unknown) =>
    saveGeminiApiKey(typeof apiKey === 'string' ? apiKey : ''),
  )
  ipcMain.handle(IPC.geminiSetModel, (_e, model: unknown) =>
    setGeminiModel((typeof model === 'string' ? model : '') as GeminiModelId),
  )
  ipcMain.handle(IPC.geminiChat, (_e, req: GeminiChatRequest) => callGeminiChat(req))
}
