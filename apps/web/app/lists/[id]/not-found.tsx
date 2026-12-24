import { ListMessage } from '@/components/open-list'
import { WithNav } from '@/components/with-nav'

export default function NoSuchList() {
  return (
    <WithNav>
      <ListMessage title="This list does not exist">Its owner may have deleted it.</ListMessage>
    </WithNav>
  )
}
