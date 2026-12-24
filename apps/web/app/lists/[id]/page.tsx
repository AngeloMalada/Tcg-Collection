import type { Metadata } from 'next'
import { ListMessage, OpenList } from '@/components/open-list'
import { WithNav } from '@/components/with-nav'
import { read, visitorApi } from '@/lib/api'
import { slugOf } from '@/lib/games'

export const metadata: Metadata = {
  description: 'Magic: The Gathering and Yu-Gi-Oh! cards someone put on a list.',
  robots: { index: false },
}

/** One list, for its owner and for whoever has the link. */
export default async function ListPage({ params }: PageProps<'/lists/[id]'>) {
  const { id } = await params
  const res = await (await visitorApi()).lists[':id'].$get({ param: { id } })
  if (res.status === 403) {
    const { signedIn } = await res.json()
    return (
      <WithNav>
        <ListMessage title="This is a private list" signIn={signedIn ? undefined : `/app/login?next=/lists/${id}`}>
          {signedIn
            ? 'Only people its owner chose can see it. Ask them to share it with you.'
            : 'Only people its owner chose can see it. Sign in if you are one of them.'}
        </ListMessage>
      </WithNav>
    )
  }
  const opened = await read(Promise.resolve(res))
  const slug = slugOf(opened.list.game)
  return (
    <WithNav slug={slug}>
      <title>{`${opened.list.name} · TCG Collection`}</title>
      <OpenList slug={slug} {...opened} />
    </WithNav>
  )
}
