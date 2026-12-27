import {
  collection,
  deleteDoc,
  deleteField,
  disableNetwork,
  doc,
  enableNetwork,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  waitForPendingWrites,
  where,
} from 'firebase/firestore';
import { db } from '../../firebase-config';
import { fromRecord, toRecord } from './convert';
import type { Backend } from './task-store';

const tasks = collection(db, 'assignments');

export const newTaskId = () => doc(tasks).id;

export const firestoreBackend: Backend = {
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
    if (op.set) return setDoc(ref, toRecord({ ...op.set, updated_at: op.at, last_nagged_at: null }, Timestamp.fromDate));
    return updateDoc(ref, toRecord({ ...op.patch, updated_at: op.at }, Timestamp.fromDate, deleteField));
  },

  settled: () => waitForPendingWrites(db),

  // Drops a connection that has stalled instead of waiting for it to time out
  async reconnect() {
    await disableNetwork(db);
    await enableNetwork(db);
  },
};
