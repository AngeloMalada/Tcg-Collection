import { auth, clerkClient } from '@clerk/nextjs/server'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { apiAs } from '@/lib/api'

/**
 * Deletes the account of whoever asks: first everything the API has of them, then the account at Clerk,
 * which only this server may do. Settings asks for it with cookies, the Android app with a session token.
 * If it gets stuck halfway, it can be repeated.
 */
export async function DELETE() {
  const { userId, getToken } = await auth()
  const token = userId && (await getToken())
  if (!token) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 })
  try {
    const res = await apiAs(token).me.$delete()
    if (!res.ok) throw new Error(`The API answered ${res.status}`)
    const clerk = await clerkClient()
    await clerk.users.deleteUser(userId).catch((err: { status?: number }) => {
      if (err.status !== 404) throw err // otherwise it is already gone
    })
  } catch (err) {
    console.error('Deleting an account:', err)
    return NextResponse.json({ error: 'Your account could not be deleted. Please try again.' }, { status: 502 })
  }
  // The session token in there would seem valid for another minute.
  const jar = await cookies()
  for (const { name } of jar.getAll()) if (/^__(session|client_uat)/.test(name)) jar.delete(name)
  return NextResponse.json({ ok: true })
}
