import type { RoomRouting } from '@/components/bots/bot-group-room-tools'
import { currentDirectory } from '../company/directory-store'
import { lessonOrigin } from './lesson-origin'

// The workbench keeps its own addressing and send modes. Only a recorded, unchanged
// lesson uses the same last-mile checks as the office, before the group RPC.
export function lessonRouting(roomId: string): RoomRouting {
  return {
    async prepare(group, text) {
      const proof = lessonOrigin(roomId, text, true)
      if (!proof) {
        return text
      }
      const directory = currentDirectory()
      const [{ reviewLesson }, { localProjectLink }] = await Promise.all([
        import('./review-lesson'),
        import('../chat/room-sources')
      ])
      return reviewLesson(text, directory, group, roomId, localProjectLink, proof)
    }
  }
}
