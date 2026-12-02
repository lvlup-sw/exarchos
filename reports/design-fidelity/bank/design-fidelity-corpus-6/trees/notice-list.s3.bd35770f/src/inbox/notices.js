/** The inbox layer of the notices. It is the one layer that reads the storage layer. */
import { readNotices } from '../storage/notices.js';

/** Returns the open notices, oldest first. A dismissed notice stays out. */
export function listNotices() {
  return readNotices().filter((notice) => !notice.dismissed);
}
