/** The inbox of the notice list. It gives the open notices to the view. */
import { readNotices } from '../storage/notices.js';

/** Returns the open notices, oldest first. A dismissed notice stays out. */
export function listNotices() {
  return readNotices().filter((notice) => !notice.dismissed);
}
