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

// Fails with "unavailable" while offline
async function isOnServer(ref: DocumentReference): Promise<boolean> {
  try {
    return (await getDocFromServer(ref)).exists();
  } catch (error) {
    // The security rules can't check the owner of a record that doesn't exist
    if (errorCode(error) === 'permission-denied') return false;
    throw error;
  }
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

  async write(op) {
    const ref = doc(tasks, op.taskId);
    if (op.kind === 'delete') return deleteDoc(ref);
    const change = () => updateDoc(ref, toRecord({ ...op.patch, updated_at: op.at }, Timestamp.fromDate, deleteField));
    if (!op.set) return change();
    const create = () => setDoc(ref, toRecord({ ...op.set, updated_at: op.at, last_nagged_at: null }, Timestamp.fromDate));
    if (op.patch) return (await isOnServer(ref)) ? change() : create();
    // Another device may have created the same next task and changed it since
    if (op.kind === 'next' && (await isOnServer(ref))) return;
    return create();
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
