import { Spinner } from '@/components/controls'

export default function Loading() {
  return (
    <div className="flex justify-center py-24 text-xl">
      <Spinner />
    </div>
  )
}
