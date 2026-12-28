import 'dotenv/config';
import { db } from '../src/config/db.js';


const TEST_EMAILS = [
    'student@example.com',
    'short@example.com',
    'duplicate@example.com',
    'unregistered@example.com',
    'instructor@example.com',
    'progress_student@example.com',
    'progress_instructor@example.com',
    'payment_student@example.com',
    'payment_instructor@example.com',
    'profile_student@example.com',
    'profile_instructor@example.com',
    'other_payment_student@example.com',
    'notif_student@example.com',
    'notif_other_student@example.com',
    'notif_instructor@example.com',
    'curr_student@example.com',
    'curr_instructor@example.com',
    'curr_other_instructor@example.com',
    'full_instructor@example.com',
    'full_other_instructor@example.com',
    'full_student1@example.com',
    'full_student2@example.com',
];

/**
 * Targeted Fixture Cleanup
 * Deletes only test accounts created during integration tests.
 */
export const cleanDatabase = async () => {
    try {
        // Delete independent child records concurrently (Certificate cascades from Enrollment)
        await Promise.all([
            db.enrollment.deleteMany({
                where: { student: { email: { in: TEST_EMAILS } } },
            }),
            db.payment.deleteMany({
                where: { student: { email: { in: TEST_EMAILS } } },
            }),
            db.withdrawal.deleteMany({
                where: { instructor: { email: { in: TEST_EMAILS } } },
            }),
        ]);

        // Delete test courses
        await db.course.deleteMany({
            where: {
                instructor: { email: { in: TEST_EMAILS } },
            },
        });

        // Delete test users
        await db.user.deleteMany({
            where: { email: { in: TEST_EMAILS } },
        });
    } catch (error) {
        console.error('Error during test cleanup:', error.message);
    }
};