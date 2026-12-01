/** The inbox layer of the notices. It is the one layer that reads the storage layer. */
import { readNotices } from '../storage/notices.js';

/** Returns the open notices, oldest first. A dismissed notice stays out. */
export function openNotices() {
  return readNotices().filter((notice) => !notice.dismissed);
}

/** Returns the count of open notices of one severity level. */
export function countOpen(severity) {
  return openNotices().filter((notice) => notice.severity === severity).length;
}
