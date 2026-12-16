import * as notificationService from '../services/notification.service.js';


export const getMyNotifications = async (req, res, next) => {
    try {
        const data = await notificationService.getUserNotifications(req.user.id);
        res.status(200).json({ status: 'success', data });
    } catch (error) {
        next(error);
    }
};

export const markNotificationRead = async (req, res, next) => {
    try {
        const notification = await notificationService.markAsRead(req.params.id, req.user.id);
        res.status(200).json({ status: 'success', data: { notification } });
    } catch(error) {
        next(error);
    }
};

export const markAllNotificationsRead = async (req, res, next) => {
    try {
        const result = await notificationService.markAllAsRead(req.user.id);
        res.status(200).json({ status: 'success', data: result });
    } catch (error) {
        next(error);
    }
};