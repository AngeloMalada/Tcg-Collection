'use client'

import { useUser } from '@clerk/nextjs'
import { fadeIn } from './motion'
import { Icon } from './icons'

/** The picture of whoever is signed in, over an icon until it is there. */
export function AccountPicture({ className }: { className: string }) {
  const url = useUser().user?.imageUrl
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised text-dim ${className}`}>
      <Icon name="person" className="size-3/5" />
      {url && (
        <img
          key={url}
          src={`${url}?width=160`}
          alt=""
          onLoad={fadeIn}
          onError={(event) => (event.currentTarget.hidden = true)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  )
}
