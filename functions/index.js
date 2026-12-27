/**
 * Firebase Cloud Functions for Assignment Reminder App
 * 
 * This handles:
 * - Sending push notifications for reminders
 * - Smart nagging notifications
 * - Daily summaries
 */

const functions = require('firebase-functions');
const admin = require('firebase-admin');

admin.initializeApp();

// Send push notification to user's devices
async function sendPushNotification(userId, title, body, data = {}) {
  try {
    // Get all FCM tokens for this user
    const tokensSnapshot = await admin.firestore()
      .collection('user_tokens')
      .where('user_id', '==', userId)
      .get();

    if (tokensSnapshot.empty) {
      console.log(`No tokens found for user ${userId}`);
      return;
    }

    const tokens = tokensSnapshot.docs.map(doc => doc.data().token);
    
    const message = {
      notification: {
        title,
        body,
      },
      data: {
        ...data,
        click_action: 'FLUTTER_NOTIFICATION_CLICK',
      },
      tokens,
    };

    const response = await admin.messaging().sendEachForMulticast(message);
    console.log(`Successfully sent ${response.successCount} notifications`);
    
    // Remove invalid tokens
    if (response.failureCount > 0) {
      const failedTokens = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success) {
          failedTokens.push(tokens[idx]);
        }
      });
      
      // Delete invalid tokens
      const deletePromises = tokensSnapshot.docs
        .filter((doc, idx) => failedTokens.includes(tokens[idx]))
        .map(doc => doc.ref.delete());
      
      await Promise.all(deletePromises);
    }
  } catch (error) {
    console.error('Error sending push notification:', error);
  }
}

// Scheduled function to check and send reminders (runs every 5 minutes)
exports.checkReminders = functions.pubsub
  .schedule('*/5 * * * *')
  .timeZone('UTC')
  .onRun(async (context) => {
    const now = admin.firestore.Timestamp.now();
    
    // Find unsent reminders that are due
    const remindersSnapshot = await admin.firestore()
      .collection('reminders')
      .where('sent', '==', false)
      .where('reminder_time', '<=', now)
      .get();

    for (const reminderDoc of remindersSnapshot.docs) {
      const reminder = reminderDoc.data();
      
      // Get assignment
      const assignmentDoc = await admin.firestore()
        .collection('assignments')
        .doc(reminder.assignment_id)
        .get();

      if (!assignmentDoc.exists) {
        // Assignment deleted, remove reminder
        await reminderDoc.ref.delete();
        continue;
      }

      const assignment = assignmentDoc.data();
      
      // Only send if assignment is still pending
      if (assignment.status === 'Pending') {
        const deadline = assignment.deadline.toDate();
        const deadlineStr = deadline.toLocaleString();
        
        await sendPushNotification(
          assignment.user_id,
          `⏰ Reminder: ${assignment.title}`,
          `Due: ${deadlineStr}`,
          {
            type: 'reminder',
            assignmentId: assignmentDoc.id,
            deadline: deadline.toISOString()
          }
        );

        // Mark reminder as sent
        await reminderDoc.ref.update({ sent: true });
      } else {
        // Assignment completed/overdue, delete reminder
        await reminderDoc.ref.delete();
      }
    }

    // Smart nagging for overdue or due soon tasks
    const assignmentsSnapshot = await admin.firestore()
      .collection('assignments')
      .where('status', 'in', ['Pending', 'Overdue'])
      .get();

    for (const assignmentDoc of assignmentsSnapshot.docs) {
      const assignment = assignmentDoc.data();
      const deadline = assignment.deadline.toDate();
      const now = new Date();
      const diff = deadline.getTime() - now.getTime();
      const hoursUntilDeadline = diff / (1000 * 60 * 60);
      const lastNagged = assignment.last_nagged_at?.toDate() || new Date(0);
      const hoursSinceLastNag = (now.getTime() - lastNagged.getTime()) / (1000 * 60 * 60);

      let shouldNag = false;
      let nagTitle = '';
      let nagBody = '';

      if (assignment.status === 'Overdue' && hoursSinceLastNag >= 6) {
        shouldNag = true;
        nagTitle = `🚨 Overdue: ${assignment.title}`;
        nagBody = `This assignment is overdue! Please complete it soon.`;
      } else if (assignment.status === 'Pending' && diff > 0) {
        if (hoursUntilDeadline < 1 && hoursSinceLastNag >= 0.25) {
          // Every 15 mins in last hour
          shouldNag = true;
          nagTitle = `⚡ URGENT: ${assignment.title}`;
          nagBody = `Due in less than 1 hour!`;
        } else if (hoursUntilDeadline < 2 && hoursSinceLastNag >= 0.5) {
          // Every 30 mins in last 2 hours
          shouldNag = true;
          nagTitle = `⏰ Due Soon: ${assignment.title}`;
          nagBody = `Due in less than 2 hours!`;
        } else if (hoursUntilDeadline < 6 && hoursSinceLastNag >= 2) {
          // Every 2 hours in last 6 hours
          shouldNag = true;
          nagTitle = `📝 Reminder: ${assignment.title}`;
          nagBody = `Due in ${Math.round(hoursUntilDeadline)} hours`;
        }
      }

      if (shouldNag) {
        await sendPushNotification(
          assignment.user_id,
          nagTitle,
          nagBody,
          {
            type: 'nag',
            assignmentId: assignmentDoc.id,
            deadline: deadline.toISOString()
          }
        );

        // Update last_nagged_at
        await assignmentDoc.ref.update({
          last_nagged_at: admin.firestore.FieldValue.serverTimestamp()
        });
      }
    }

    // Mark overdue assignments
    const overdueSnapshot = await admin.firestore()
      .collection('assignments')
      .where('status', '==', 'Pending')
      .where('deadline', '<', admin.firestore.Timestamp.now())
      .get();

    const batch = admin.firestore().batch();
    overdueSnapshot.docs.forEach(doc => {
      batch.update(doc.ref, {
        status: 'Overdue',
        updated_at: admin.firestore.FieldValue.serverTimestamp()
      });
    });
    await batch.commit();

    return null;
  });

// Daily morning summary (runs at 8:00 AM UTC)
exports.dailySummary = functions.pubsub
  .schedule('0 8 * * *')
  .timeZone('UTC')
  .onRun(async (context) => {
    const usersSnapshot = await admin.firestore()
      .collection('users')
      .get();

    for (const userDoc of usersSnapshot.docs) {
      const userId = userDoc.id;
      
      const pendingAssignments = await admin.firestore()
        .collection('assignments')
        .where('user_id', '==', userId)
        .where('status', '!=', 'Completed')
        .get();

      if (pendingAssignments.size > 0) {
        await sendPushNotification(
          userId,
          '🌅 Good Morning!',
          `You have ${pendingAssignments.size} tasks to complete today. Let's crush them! ✨`,
          {
            type: 'daily_summary',
            count: pendingAssignments.size.toString()
          }
        );
      }
    }

    return null;
  });
