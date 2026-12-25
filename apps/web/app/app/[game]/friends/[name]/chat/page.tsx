import { Chat } from '@/components/chat'
import { gameFrom, read, userApi } from '@/lib/api'

export default async function ChatPage({ params }: PageProps<'/app/[game]/friends/[name]/chat'>) {
  const { slug } = await gameFrom(params)
  const name = decodeURIComponent((await params).name)
  const latest = await read((await userApi()).me.friends[':name'].messages.$get({ param: { name }, query: {} }))
  return (
    <>
      <title>{`Chat with ${name} · TCG Collection`}</title>
      <Chat key={name} slug={slug} name={name} latest={latest} />
    </>
  )
}
