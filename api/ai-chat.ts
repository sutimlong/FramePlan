import { handleAiChat, productionDeps } from '../src/server/aiHandler'

/** Vercel Function：AI 製片助手的轉發端點（POST /api/ai-chat）；逾時設定見 vercel.json */
export async function POST(request: Request): Promise<Response> {
  return handleAiChat(request, process.env, productionDeps(process.env))
}
