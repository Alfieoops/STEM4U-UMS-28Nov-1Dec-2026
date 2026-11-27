import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL as string,
  import.meta.env.VITE_SUPABASE_KEY as string,
  { auth: { persistSession: false } },
)

const PIN_KEY = 'stem4u_pin'
export const getPin = () => localStorage.getItem(PIN_KEY) ?? ''
export const setPin = (p: string) => localStorage.setItem(PIN_KEY, p)
export const clearPin = () => localStorage.removeItem(PIN_KEY)

/** Call a server function. Throws an Error with a readable message on failure. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

/** Call a PIN-protected server function using the saved PIN. */
export function pinRpc<T = unknown>(fn: string, args: Record<string, unknown> = {}) {
  return rpc<T>(fn, { p_pin: getPin(), ...args })
}
