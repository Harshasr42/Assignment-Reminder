import { 
  collection, 
  doc, 
  getDoc, 
  getDocs, 
  getDocsFromCache,
  updateDoc, 
  deleteDoc, 
  query, 
  where, 
  Timestamp,
  WriteBatch,
  writeBatch
} from 'firebase/firestore';
import { db } from '../../firebase-config';
import type { Assignment, Stats } from '../types';

const ASSIGNMENTS_COLLECTION = 'assignments';
const REMINDERS_COLLECTION = 'reminders';

// Convert Firestore timestamp to ISO string
function toISOString(timestamp: any): string {
  if (timestamp?.toDate) {
    return timestamp.toDate().toISOString();
  }
  if (timestamp instanceof Timestamp) {
    return timestamp.toDate().toISOString();
  }
  return timestamp || new Date().toISOString();
}

// Convert assignment from Firestore format
function fromFirestore(doc: any): Assignment {
  const data = doc.data();
  return {
    id: doc.id,
    user_id: data.user_id,
    title: data.title,
    description: data.description || '',
    subject: data.subject || '',
    priority: data.priority || 'Medium',
    deadline: toISOString(data.deadline),
    status: data.status || 'Pending',
    created_at: toISOString(data.created_at),
    updated_at: toISOString(data.updated_at)
  };
}

const READ_TIMEOUT_MS = 15000;
const WRITE_TIMEOUT_MS = 5000;

// A read could not be confirmed by the server, so its result must not replace
// assignments that are already on screen.
export class UnconfirmedReadError extends Error {
  code = 'unavailable';
}

let onLateWriteError: (error: unknown) => void = () => {};

// Firestore applies a write on the device at once, but its promise waits for the
// server and never settles while offline. Stop waiting after a while and report
// the write as pending. A later refusal goes to onLateWriteError.
async function settleWrite(write: Promise<void>): Promise<'saved' | 'pending'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gaveUp = false;
  write.catch((error) => {
    if (gaveUp) onLateWriteError(error);
  });
  const timeout = new Promise<'pending'>((resolve) => {
    timer = setTimeout(() => {
      gaveUp = true;
      resolve('pending');
    }, WRITE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([write.then(() => 'saved' as const), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// Sorted here rather than with orderBy, which would need a composite index.
function assignmentsQuery(userId: string) {
  return query(collection(db, ASSIGNMENTS_COLLECTION), where('user_id', '==', userId));
}

function toAssignments(docs: any[]): Assignment[] {
  const now = Date.now();
  const priorityOrder = { High: 0, Medium: 1, Low: 2 };
  return docs
    .map(fromFirestore)
    .map((a): Assignment => ({
      ...a,
      status: a.status !== 'Completed' && new Date(a.deadline).getTime() < now ? 'Overdue' : a.status,
    }))
    .sort((a, b) =>
      priorityOrder[a.priority] - priorityOrder[b.priority] ||
      new Date(a.deadline).getTime() - new Date(b.deadline).getTime()
    );
}

export const firebaseService = {
  setLateWriteErrorHandler(handler: (error: unknown) => void): void {
    onLateWriteError = handler;
  },

  // Assignments already on this device. Empty does not mean the user has none.
  async getCachedAssignments(userId: string): Promise<Assignment[]> {
    return toAssignments((await getDocsFromCache(assignmentsQuery(userId))).docs);
  },

  // Get all assignments for current user. fromCache means the server was unreachable.
  async getAssignments(userId: string): Promise<{ assignments: Assignment[]; fromCache: boolean }> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new UnconfirmedReadError('Read timed out')), READ_TIMEOUT_MS);
    });
    try {
      const snapshot = await Promise.race([getDocs(assignmentsQuery(userId)), timeout]);
      if (snapshot.empty && snapshot.metadata.fromCache) {
        throw new UnconfirmedReadError('Offline with nothing cached');
      }
      return { assignments: toAssignments(snapshot.docs), fromCache: snapshot.metadata.fromCache };
    } finally {
      clearTimeout(timer);
    }
  },

  // Create new assignment
  async createAssignment(userId: string, assignmentData: {
    title: string;
    description?: string;
    subject?: string;
    priority: 'Low' | 'Medium' | 'High';
    deadline: string;
  }): Promise<{ id: string; pending: boolean }> {
    const now = Timestamp.now();
    const deadlineTimestamp = Timestamp.fromDate(new Date(assignmentData.deadline));

    const docRef = doc(collection(db, ASSIGNMENTS_COLLECTION));
    const batch = writeBatch(db);
    batch.set(docRef, {
      user_id: userId,
      title: assignmentData.title,
      description: assignmentData.description || '',
      subject: assignmentData.subject || '',
      priority: assignmentData.priority,
      deadline: deadlineTimestamp,
      status: 'Pending',
      created_at: now,
      updated_at: now,
      last_nagged_at: null
    });

    // One batch, so an assignment is never saved without its reminders
    this.addReminders(batch, docRef.id, assignmentData.deadline);

    return { id: docRef.id, pending: (await settleWrite(batch.commit())) === 'pending' };
  },

  // Update assignment
  async updateAssignment(
    userId: string,
    assignmentId: string,
    updates: Partial<Assignment>
  ): Promise<void> {
    const assignmentRef = doc(db, ASSIGNMENTS_COLLECTION, assignmentId);
    const assignmentDoc = await getDoc(assignmentRef);

    if (!assignmentDoc.exists()) {
      throw new Error('Assignment not found');
    }

    const data = assignmentDoc.data();
    if (data.user_id !== userId) {
      throw new Error('Unauthorized');
    }

    const updateData: any = {
      updated_at: Timestamp.now()
    };

    if (updates.title !== undefined) updateData.title = updates.title;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.subject !== undefined) updateData.subject = updates.subject;
    if (updates.priority !== undefined) updateData.priority = updates.priority;
    if (updates.status !== undefined) updateData.status = updates.status;
    if (updates.deadline !== undefined) {
      updateData.deadline = Timestamp.fromDate(new Date(updates.deadline));
      // Regenerate reminders if deadline changed
      await this.deleteReminders(assignmentId);
      const batch = writeBatch(db);
      this.addReminders(batch, assignmentId, updates.deadline);
      await settleWrite(batch.commit());
    }

    await settleWrite(updateDoc(assignmentRef, updateData));
  },

  // Delete assignment
  async deleteAssignment(userId: string, assignmentId: string): Promise<void> {
    const assignmentRef = doc(db, ASSIGNMENTS_COLLECTION, assignmentId);
    const assignmentDoc = await getDoc(assignmentRef);

    if (!assignmentDoc.exists()) {
      throw new Error('Assignment not found');
    }

    const data = assignmentDoc.data();
    if (data.user_id !== userId) {
      throw new Error('Unauthorized');
    }

    // Delete reminders first
    await this.deleteReminders(assignmentId);
    
    // Delete assignment
    await settleWrite(deleteDoc(assignmentRef));
  },

  // Mark assignment as complete
  async completeAssignment(userId: string, assignmentId: string): Promise<void> {
    await this.updateAssignment(userId, assignmentId, { status: 'Completed' });
  },

  // Get dashboard stats
  getStats(assignments: Assignment[]): Stats {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const weekFromNow = new Date(today.getTime() + 7 * 24 * 60 * 60 * 1000);

    const stats: Stats = {
      total: assignments.length,
      completed: assignments.filter(a => a.status === 'Completed').length,
      overdue: assignments.filter(a => a.status === 'Overdue').length,
      dueToday: assignments.filter(a => {
        const deadline = new Date(a.deadline);
        const deadlineDate = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
        return deadlineDate.getTime() === today.getTime() && a.status !== 'Completed';
      }).length,
      dueThisWeek: assignments.filter(a => {
        const deadline = new Date(a.deadline);
        return deadline >= today && deadline <= weekFromNow && a.status !== 'Completed';
      }).length,
      streak: this.calculateStreak(assignments)
    };

    return stats;
  },

  // Calculate completion streak
  calculateStreak(assignments: Assignment[]): number {
    const completed = assignments.filter(a => a.status === 'Completed');
    
    if (completed.length === 0) return 0;

    // Get unique completion dates
    const completionDates = new Set<string>();
    completed.forEach(a => {
      const date = new Date(a.updated_at);
      completionDates.add(date.toISOString().split('T')[0]);
    });

    const sortedDates = Array.from(completionDates).sort().reverse();
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    let streak = 0;
    let checkDate = new Date(today);

    // Check if there's a completion today or yesterday
    if (sortedDates[0] === today || sortedDates[0] === yesterday) {
      streak = 1;
      checkDate.setDate(checkDate.getDate() - 1);

      for (let i = 1; i < sortedDates.length; i++) {
        const expectedDate = checkDate.toISOString().split('T')[0];
        if (sortedDates[i] === expectedDate) {
          streak++;
          checkDate.setDate(checkDate.getDate() - 1);
        } else {
          break;
        }
      }
    }

    return streak;
  },

  // Add an assignment's reminders to a batch
  addReminders(batch: WriteBatch, assignmentId: string, deadline: string): void {
    const deadlineDate = new Date(deadline);
    const intervals = [
      { label: '3 days', ms: 3 * 24 * 60 * 60 * 1000 },
      { label: '1 day', ms: 24 * 60 * 60 * 1000 },
      { label: '6 hours', ms: 6 * 60 * 60 * 1000 },
      { label: '1 hour', ms: 60 * 60 * 1000 },
    ];

    const now = Date.now();
    for (const interval of intervals) {
      const reminderTime = new Date(deadlineDate.getTime() - interval.ms);
      if (reminderTime.getTime() > now) {
        batch.set(doc(collection(db, REMINDERS_COLLECTION)), {
          assignment_id: assignmentId,
          reminder_time: Timestamp.fromDate(reminderTime),
          sent: false,
          type: 'standard'
        });
      }
    }
  },

  // Delete reminders for an assignment
  async deleteReminders(assignmentId: string): Promise<void> {
    const q = query(
      collection(db, REMINDERS_COLLECTION),
      where('assignment_id', '==', assignmentId)
    );
    const snapshot = await getDocs(q);
    await Promise.all(snapshot.docs.map(doc => settleWrite(deleteDoc(doc.ref))));
  }
};
