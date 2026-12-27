import {
  collection,
  deleteDoc,
  deleteField,
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  waitForPendingWrites,
  where,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '../../firebase-config';
import { fromRecord, toRecord } from './convert';
import { errorCode, type Backend } from './task-store';
import type { UserBackend } from './user-data';

const tasks = collection(db, 'assignments');

// Another device may have created the same task and changed it since. Fails while offline.
async function createIfMissing(ref: DocumentReference, record: Record<string, unknown>): Promise<void> {
  try {
    if ((await getDocFromServer(ref)).exists()) return;
  } catch (error) {
    // The security rules can't check the owner of a record that doesn't exist
    if (errorCode(error) !== 'permission-denied') throw error;
  }
  await setDoc(ref, record);
}

export const firestoreBackend: Backend & UserBackend = {
  // No orderBy, which together with the filter would need a database index
  listen(uid, next, fail) {
    return onSnapshot(
      query(tasks, where('user_id', '==', uid)),
      { includeMetadataChanges: true },
      (snapshot) => next(snapshot.docs.map((d) => fromRecord(d.id, d.data())), snapshot.metadata.fromCache),
      fail
    );
  },

  write(op) {
    const ref = doc(tasks, op.taskId);
    if (op.kind === 'delete') return deleteDoc(ref);
    if (op.set) {
      const record = toRecord({ ...op.set, updated_at: op.at, last_nagged_at: null }, Timestamp.fromDate);
      return op.kind === 'next' ? createIfMissing(ref, record) : setDoc(ref, record);
    }
    return updateDoc(ref, toRecord({ ...op.patch, updated_at: op.at }, Timestamp.fromDate, deleteField));
  },

  settled: () => waitForPendingWrites(db),

  listenUser(uid, next, fail) {
    return onSnapshot(
      doc(db, 'user_data', uid),
      (snapshot) => {
        // Missing from the phone's copy doesn't mean missing from the database
        const { fromCache } = snapshot.metadata;
        if (snapshot.exists() || !fromCache) next(snapshot.data() ?? null);
      },
      fail
    );
  },

  writeUser: (uid, record) => setDoc(doc(db, 'user_data', uid), record),

  // Drops a connection that has stalled instead of waiting for it to time out
  async reconnect() {
    await disableNetwork(db);
    await enableNetwork(db);
  },
};
