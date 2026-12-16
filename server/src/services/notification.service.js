import { db } from '../config/db.js';
import AppError from '../utils/appError.js';


/**
 * Batch-inserts an in-app notification for every student enrolled in a course.
 */
export const notifyEnrolledStudents = async (courseId, title, message) => {
    const enrollments = await db.enrollment.findMany({
        where: { courseId: parseInt(courseId) },
        select: { studentId: true },
    });

    if (enrollments.length === 0) return;

    await db.notification.createMany({
        data: enrollments.map((e) => ({
            userId: e.studentId,
            courseId: parseInt(courseId),
            title,
            message,
        })),
    });
};

/**
 * Fetch recent notifications and unread count for authenticated user
 */
export const getUserNotifications = async (userId) => {
    const [notifications, unreadCount] = await Promise.all([
        db.notification.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            take: 20,
            select: {
                id: true,
                courseId: true,
                title: true,
                message: true,
                isRead: true,
                createdAt: true,
            },
        }),
        db.notification.count({
            where: { userId, isRead: false },
        }),
    ]);

    return { notifications, unreadCount };
};

/**
 * Mark a single notification as read (enforcing ownership check).
 */
export const markAsRead = async (notificationId, userId)=> {
    const parseId = parseInt(notificationId);
    if (isNaN(parseId)) {
        throw new AppError('Invalid notification ID.', 400);
    }

    const notification = await db.notification.findUnique({
        where: { id: parseId },
    });

    if (!notification) {
        throw new AppError('Notification not found.', 404);
    }

    if (notification.userId !== userId) {
        throw new AppError('Access denied. This notification does not belong to you.', 403);
    }

    return await db.notification.update({
        where: { id: parseId },
        data: { isRead: true },
    });
};

/**
 * Mark all unread notifications as read for authenticated user.
 */
export const markAllAsRead = async (userId) => {
    await db.notification.updateMany({
        where: { userId, isRead: false },
        data: { isRead: true },
    });

    return { message: 'All notifications marked as read.' };
};