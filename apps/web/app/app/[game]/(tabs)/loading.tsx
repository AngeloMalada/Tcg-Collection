import { Spinner } from '@/components/controls'

export default function Loading() {
  return (
    // The delay keeps it away when the page is here at once.
    <div className="enter [animation-delay:150ms] flex justify-center py-24 text-xl">
      <Spinner />
    </div>
  )
}
